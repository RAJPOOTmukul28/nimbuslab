const { DEFAULT_PLACEMENT_POLICY } = require('../config/systemConfig');

async function getPlacementPolicy(client) {
  const res = await client.query(
    `SELECT value FROM settings WHERE key = 'placement_policy'`
  );
  return res.rows[0]?.value || DEFAULT_PLACEMENT_POLICY;
}

/**
 * Returns every host enriched with live used & free vCPU / RAM computed
 * strictly from currently RUNNING VMs in PostgreSQL (stateless).
 */
async function getHostsWithUsage(client, options = {}) {
  const { includeVms = false } = options;

  const hostsRes = await client.query(`SELECT * FROM hosts ORDER BY id ASC`);
  const vmsRes = await client.query(
    `SELECT id, name, tenant_id, host_id, vcpu, ram_gb, os_image, status
     FROM vms
     WHERE status IN ('RUNNING', 'STOPPED')
     ORDER BY created_at ASC`
  );

  const runningByHost = new Map();
  const stoppedByHost = new Map();
  const vmListByHost = new Map();

  for (const vm of vmsRes.rows) {
    const list = vmListByHost.get(vm.host_id) || [];
    list.push({
      id: vm.id,
      name: vm.name,
      tenantId: vm.tenant_id,
      vcpu: Number(vm.vcpu),
      ramGb: Number(vm.ram_gb),
      osImage: vm.os_image,
      status: vm.status,
    });
    vmListByHost.set(vm.host_id, list);

    if (vm.status === 'RUNNING') {
      const acc = runningByHost.get(vm.host_id) || { vcpu: 0, ramGb: 0, count: 0 };
      acc.vcpu += Number(vm.vcpu);
      acc.ramGb += Number(vm.ram_gb);
      acc.count += 1;
      runningByHost.set(vm.host_id, acc);
    } else if (vm.status === 'STOPPED') {
      stoppedByHost.set(vm.host_id, (stoppedByHost.get(vm.host_id) || 0) + 1);
    }
  }

  return hostsRes.rows.map((h) => {
    const used = runningByHost.get(h.id) || { vcpu: 0, ramGb: 0, count: 0 };
    const virtualVcpu = Number(h.virtual_vcpu);
    const virtualRamGb = Number(h.virtual_ram_gb);
    const freeVcpu = Math.max(0, virtualVcpu - used.vcpu);
    const freeRamGb = Math.max(0, virtualRamGb - used.ramGb);
    const cpuUtilPct = virtualVcpu > 0 ? Number(((used.vcpu / virtualVcpu) * 100).toFixed(1)) : 0;
    const ramUtilPct = virtualRamGb > 0 ? Number(((used.ramGb / virtualRamGb) * 100).toFixed(1)) : 0;

    return {
      id: h.id,
      name: h.name,
      zone: h.zone,
      status: h.status,
      physicalCores: Number(h.physical_cores),
      physicalRamGb: Number(h.physical_ram_gb),
      virtualVcpu,
      virtualRamGb,
      usedVcpu: used.vcpu,
      usedRamGb: used.ramGb,
      freeVcpu,
      freeRamGb,
      cpuUtilPct,
      ramUtilPct,
      runningVmCount: used.count,
      stoppedVmCount: stoppedByHost.get(h.id) || 0,
      ...(includeVms ? { vms: vmListByHost.get(h.id) || [] } : {}),
    };
  });
}

function hostCanFit(host, vcpu, ramGb) {
  return host.freeVcpu >= vcpu && host.freeRamGb >= ramGb;
}

/**
 * Generates an exact, human-readable rejection reason explaining why no host fits.
 */
function buildRejectionReason(hosts, vcpu, ramGb) {
  if (hosts.length === 0) {
    return 'No physical hosts are registered in the cluster.';
  }

  const hostsWithEnoughRam = hosts.filter((h) => h.freeRamGb >= ramGb);
  const hostsWithEnoughCpu = hosts.filter((h) => h.freeVcpu >= vcpu);

  const maxFreeRamHost = hosts.reduce((best, h) =>
    h.freeRamGb > best.freeRamGb ? h : best
  );
  const maxFreeCpuHost = hosts.reduce((best, h) =>
    h.freeVcpu > best.freeVcpu ? h : best
  );

  if (hostsWithEnoughRam.length === 0 && hostsWithEnoughCpu.length === 0) {
    return `No host has ${vcpu} free vCPU and ${ramGb} GB free RAM (max available: ${maxFreeCpuHost.freeVcpu} vCPU on ${maxFreeCpuHost.name}, ${maxFreeRamHost.freeRamGb} GB RAM on ${maxFreeRamHost.name}).`;
  }
  if (hostsWithEnoughRam.length === 0) {
    return `No host has ${ramGb} GB free RAM (max available: ${maxFreeRamHost.freeRamGb} GB on ${maxFreeRamHost.name}).`;
  }
  if (hostsWithEnoughCpu.length === 0) {
    return `No host has ${vcpu} free vCPU (max available: ${maxFreeCpuHost.freeVcpu} vCPU on ${maxFreeCpuHost.name}).`;
  }
  return `No single host has both ${vcpu} free vCPU and ${ramGb} GB free RAM simultaneously.`;
}

/**
 * Selects the best target host according to the active placement policy.
 * Prefers already ACTIVE hosts first so consolidated/powered-off hosts stay off
 * until extra capacity is actually needed.
 */
function pickHost(hosts, vcpu, ramGb, policy, excludeHostId = null) {
  const candidates = hosts.filter((h) => h.id !== excludeHostId);
  const activeFitting = candidates.filter(
    (h) => h.status === 'ACTIVE' && hostCanFit(h, vcpu, ramGb)
  );
  const poweredOffFitting = candidates.filter(
    (h) => h.status === 'POWERED_OFF' && hostCanFit(h, vcpu, ramGb)
  );

  const pool = activeFitting.length > 0 ? activeFitting : poweredOffFitting;

  if (pool.length === 0) {
    return {
      host: null,
      wokeUpHost: false,
      reason: buildRejectionReason(candidates, vcpu, ramGb),
    };
  }

  let chosen;
  if (policy === 'first-fit') {
    // First-Fit: first host in order (Host-1 -> Host-4) that fits
    chosen = pool[0];
  } else {
    // Best-Fit: host leaving the smallest remaining RAM after placement,
    // tie-broken by smallest remaining vCPU (packs tightly, minimizes fragmentation)
    chosen = [...pool].sort((a, b) => {
      const remRamA = a.freeRamGb - ramGb;
      const remRamB = b.freeRamGb - ramGb;
      if (remRamA !== remRamB) return remRamA - remRamB;
      const remCpuA = a.freeVcpu - vcpu;
      const remCpuB = b.freeVcpu - vcpu;
      if (remCpuA !== remCpuB) return remCpuA - remCpuB;
      return a.id.localeCompare(b.id);
    })[0];
  }

  return {
    host: chosen,
    wokeUpHost: chosen.status === 'POWERED_OFF',
    reason: null,
  };
}

module.exports = {
  getPlacementPolicy,
  getHostsWithUsage,
  hostCanFit,
  buildRejectionReason,
  pickHost,
};

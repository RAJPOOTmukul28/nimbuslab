const { BILLING_RATES } = require('../config/systemConfig');

const START_EVENTS = new Set(['CREATED', 'STARTED']);
const STOP_EVENTS = new Set(['STOPPED', 'TERMINATED']);

/**
 * Pure event-log billing calculator.
 *
 * Computes Running periods strictly from chronological vm_events rows
 * (pairing CREATED/STARTED with STOPPED/TERMINATED, or `now` if still running).
 * NEVER computes cost from (now - created_at).
 */
function calculateVmBillingFromEvents(vm, events, nowMs = Date.now()) {
  const sorted = [...events].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  const periods = [];
  let activeStartMs = null;
  let activeVcpu = Number(vm.vcpu);
  let activeRamGb = Number(vm.ram_gb);

  for (const ev of sorted) {
    const evTimeMs = new Date(ev.created_at).getTime();
    if (Number.isNaN(evTimeMs)) continue;

    if (START_EVENTS.has(ev.event_type)) {
      if (activeStartMs === null) {
        activeStartMs = evTimeMs;
        activeVcpu = Number(ev.vcpu || vm.vcpu);
        activeRamGb = Number(ev.ram_gb || vm.ram_gb);
      }
    } else if (STOP_EVENTS.has(ev.event_type)) {
      if (activeStartMs !== null) {
        const endMs = Math.max(activeStartMs, evTimeMs);
        periods.push(buildPeriod(activeStartMs, endMs, activeVcpu, activeRamGb, false));
        activeStartMs = null;
      }
    }
  }

  // If VM is still in an open Running period, close it temporarily at `nowMs`
  if (activeStartMs !== null && vm.status === 'RUNNING') {
    const endMs = Math.max(activeStartMs, nowMs);
    periods.push(buildPeriod(activeStartMs, endMs, activeVcpu, activeRamGb, true));
  }

  const totalSeconds = periods.reduce((s, p) => s + p.durationSeconds, 0);
  const totalHours = totalSeconds / 3600;
  const cpuCostInr = periods.reduce((s, p) => s + p.cpuCostInr, 0);
  const ramCostInr = periods.reduce((s, p) => s + p.ramCostInr, 0);
  const totalCostInr = cpuCostInr + ramCostInr;

  return {
    vmId: vm.id,
    vmName: vm.name,
    tenantId: vm.tenant_id,
    status: vm.status,
    vcpu: Number(vm.vcpu),
    ramGb: Number(vm.ram_gb),
    osImage: vm.os_image,
    periodCount: periods.length,
    totalSeconds: Number(totalSeconds.toFixed(2)),
    totalHours: Number(totalHours.toFixed(4)),
    cpuCostInr: Number(cpuCostInr.toFixed(4)),
    ramCostInr: Number(ramCostInr.toFixed(4)),
    totalCostInr: Number(totalCostInr.toFixed(4)),
    periods,
  };
}

function buildPeriod(startMs, endMs, vcpu, ramGb, isOngoing) {
  const durationSeconds = Math.max(0, (endMs - startMs) / 1000);
  const durationHours = durationSeconds / 3600;
  const cpuCostInr = durationHours * vcpu * BILLING_RATES.vcpuPerHourInr;
  const ramCostInr = durationHours * ramGb * BILLING_RATES.ramGbPerHourInr;
  return {
    startedAt: new Date(startMs).toISOString(),
    stoppedAt: isOngoing ? null : new Date(endMs).toISOString(),
    ongoing: isOngoing,
    vcpu,
    ramGb,
    durationSeconds: Number(durationSeconds.toFixed(2)),
    durationHours: Number(durationHours.toFixed(4)),
    cpuCostInr: Number(cpuCostInr.toFixed(4)),
    ramCostInr: Number(ramCostInr.toFixed(4)),
    totalCostInr: Number((cpuCostInr + ramCostInr).toFixed(4)),
  };
}

/**
 * Fetches all VMs & their lifecycle events for a tenant from PostgreSQL and
 * returns the itemized bill calculated strictly from event logs.
 */
async function calculateTenantBill(client, tenantId, nowMs = Date.now()) {
  const tenantRes = await client.query(`SELECT * FROM tenants WHERE id = $1`, [tenantId]);
  if (tenantRes.rows.length === 0) {
    return null;
  }
  const tenant = tenantRes.rows[0];

  const vmsRes = await client.query(
    `SELECT * FROM vms WHERE tenant_id = $1 ORDER BY created_at DESC`,
    [tenantId]
  );

  const eventsRes = await client.query(
    `SELECT * FROM vm_events
     WHERE tenant_id = $1
       AND event_type IN ('CREATED', 'STARTED', 'STOPPED', 'TERMINATED')
     ORDER BY created_at ASC`,
    [tenantId]
  );

  const eventsByVm = new Map();
  for (const ev of eventsRes.rows) {
    if (!ev.vm_id) continue;
    const list = eventsByVm.get(ev.vm_id) || [];
    list.push(ev);
    eventsByVm.set(ev.vm_id, list);
  }

  const vmBills = vmsRes.rows.map((vm) =>
    calculateVmBillingFromEvents(vm, eventsByVm.get(vm.id) || [], nowMs)
  );

  const totalCpuCostInr = vmBills.reduce((s, b) => s + b.cpuCostInr, 0);
  const totalRamCostInr = vmBills.reduce((s, b) => s + b.ramCostInr, 0);
  const totalCostInr = totalCpuCostInr + totalRamCostInr;
  const totalHours = vmBills.reduce((s, b) => s + b.totalHours, 0);

  return {
    tenant: {
      id: tenant.id,
      name: tenant.name,
      department: tenant.department,
    },
    rates: BILLING_RATES,
    billingMethod: 'event-log',
    generatedAt: new Date(nowMs).toISOString(),
    summary: {
      vmCount: vmBills.length,
      runningVmCount: vmBills.filter((b) => b.status === 'RUNNING').length,
      totalRunningHours: Number(totalHours.toFixed(4)),
      cpuCostInr: Number(totalCpuCostInr.toFixed(2)),
      ramCostInr: Number(totalRamCostInr.toFixed(2)),
      totalCostInr: Number(totalCostInr.toFixed(2)),
    },
    vms: vmBills,
  };
}

module.exports = {
  calculateVmBillingFromEvents,
  calculateTenantBill,
};

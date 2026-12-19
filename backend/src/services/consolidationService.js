const { POWER_MODEL } = require('../config/systemConfig');
const { newId } = require('../db/initDb');
const { recordHostSnapshots } = require('./metricsService');

/**
 * Bonus Feature: VM Consolidation using First-Fit Decreasing (FFD).
 * Packs all RUNNING VMs onto the fewest possible physical hosts, logs every
 * migration event, marks empty hosts as POWERED_OFF, and estimates energy saved.
 */
async function consolidateHosts(client, actorEmail = 'admin@nimbuslab.edu') {
  const hostsRes = await client.query(`SELECT * FROM hosts ORDER BY id ASC`);
  const runningVmsRes = await client.query(
    `SELECT * FROM vms WHERE status = 'RUNNING' ORDER BY ram_gb DESC, vcpu DESC, created_at ASC`
  );

  // Virtual bins representing each physical host in canonical order
  const bins = hostsRes.rows.map((h) => ({
    id: h.id,
    name: h.name,
    prevStatus: h.status,
    capVcpu: Number(h.virtual_vcpu),
    capRamGb: Number(h.virtual_ram_gb),
    usedVcpu: 0,
    usedRamGb: 0,
    vms: [],
  }));

  const targetAssignments = [];
  const unplaced = [];

  for (const vm of runningVmsRes.rows) {
    const vcpu = Number(vm.vcpu);
    const ramGb = Number(vm.ram_gb);
    // First-Fit Decreasing: place into the earliest bin that fits
    const bin = bins.find(
      (b) => b.capVcpu - b.usedVcpu >= vcpu && b.capRamGb - b.usedRamGb >= ramGb
    );
    if (!bin) {
      unplaced.push(vm);
      continue;
    }
    bin.usedVcpu += vcpu;
    bin.usedRamGb += ramGb;
    bin.vms.push(vm);
    targetAssignments.push({ vm, targetBin: bin });
  }

  // Apply VM moves and log every migration
  const migrations = [];
  for (const { vm, targetBin } of targetAssignments) {
    if (vm.host_id !== targetBin.id) {
      const fromHostId = vm.host_id;
      await client.query(
        `UPDATE vms SET host_id = $1, updated_at = NOW() WHERE id = $2`,
        [targetBin.id, vm.id]
      );
      await client.query(
        `INSERT INTO vm_events
         (id, vm_id, tenant_id, event_type, from_host_id, to_host_id, vcpu, ram_gb, reason, actor_email)
         VALUES ($1, $2, $3, 'CONSOLIDATED_MIGRATION', $4, $5, $6, $7, $8, $9)`,
        [
          newId('evt'),
          vm.id,
          vm.tenant_id,
          fromHostId,
          targetBin.id,
          Number(vm.vcpu),
          Number(vm.ram_gb),
          `Packed onto ${targetBin.name} during cluster consolidation (FFD)`,
          actorEmail,
        ]
      );
      migrations.push({
        vmId: vm.id,
        vmName: vm.name,
        fromHostId,
        toHostId: targetBin.id,
      });
    }
  }

  // Update power state for every host based on running VM occupancy
  const hostsPoweredOff = [];
  const hostsPoweredOn = [];
  let activeHostCount = 0;

  for (const bin of bins) {
    const newStatus = bin.vms.length > 0 ? 'ACTIVE' : 'POWERED_OFF';
    if (newStatus === 'ACTIVE') activeHostCount += 1;

    if (bin.prevStatus !== newStatus) {
      await client.query(`UPDATE hosts SET status = $1 WHERE id = $2`, [
        newStatus,
        bin.id,
      ]);

      const eventType =
        newStatus === 'POWERED_OFF' ? 'HOST_POWERED_OFF' : 'HOST_POWERED_ON';
      await client.query(
        `INSERT INTO vm_events
         (id, vm_id, tenant_id, event_type, from_host_id, to_host_id, reason, actor_email)
         VALUES ($1, NULL, NULL, $2, $3, $4, $5, $6)`,
        [
          newId('evt'),
          eventType,
          newStatus === 'POWERED_OFF' ? bin.id : null,
          newStatus === 'ACTIVE' ? bin.id : null,
          newStatus === 'POWERED_OFF'
            ? `${bin.name} emptied by consolidation and powered off to save energy`
            : `${bin.name} powered on to host consolidated workloads`,
          actorEmail,
        ]
      );

      if (newStatus === 'POWERED_OFF') hostsPoweredOff.push(bin.id);
      else hostsPoweredOn.push(bin.id);
    }
  }

  // Record fresh post-consolidation utilisation snapshots
  await recordHostSnapshots(client, false);

  const totalPoweredOffCount = bins.filter((b) => b.vms.length === 0).length;
  const wattsSaved = totalPoweredOffCount * POWER_MODEL.idleWattsPerHost;
  const kwhPerMonthSaved = Number(
    ((wattsSaved / 1000) * POWER_MODEL.hoursPerMonth).toFixed(2)
  );
  const costSavedPerMonthInr = Number(
    (kwhPerMonthSaved * POWER_MODEL.electricityInrPerKwh).toFixed(2)
  );
  const co2KgPerMonthSaved = Number(
    (kwhPerMonthSaved * POWER_MODEL.co2KgPerKwh).toFixed(2)
  );

  return {
    migrationsCount: migrations.length,
    migrations,
    activeHostCount,
    poweredOffHostCount: totalPoweredOffCount,
    hostsPoweredOff,
    hostsPoweredOn,
    unplacedCount: unplaced.length,
    energySaved: {
      idleWattsPerHost: POWER_MODEL.idleWattsPerHost,
      wattsSaved,
      kwhPerDaySaved: Number(((wattsSaved / 1000) * 24).toFixed(2)),
      kwhPerMonthSaved,
      costSavedPerMonthInr,
      co2KgPerMonthSaved,
    },
  };
}

module.exports = { consolidateHosts };

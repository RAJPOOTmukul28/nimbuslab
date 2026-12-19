const express = require('express');
const { getPool, withTransaction } = require('../db/pool');
const { newId } = require('../db/initDb');
const { OS_IMAGES, VM_LIMITS } = require('../config/systemConfig');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { createHttpError } = require('../middleware/errorHandler');
const {
  getPlacementPolicy,
  getHostsWithUsage,
  hostCanFit,
  pickHost,
} = require('../services/placementService');
const { calculateVmBillingFromEvents } = require('../services/billingService');
const { recordHostSnapshots } = require('../services/metricsService');

const router = express.Router();
const VALID_OS_IDS = new Set(OS_IMAGES.map((i) => i.id));

function formatVmRow(row, liveBilling = null) {
  return {
    id: row.id,
    name: row.name,
    tenantId: row.tenant_id,
    tenantName: row.tenant_name || row.tenant_id,
    hostId: row.host_id,
    hostName: row.host_name || row.host_id,
    vcpu: Number(row.vcpu),
    ramGb: Number(row.ram_gb),
    osImage: row.os_image,
    status: row.status,
    autoscalingGroupId: row.autoscaling_group_id || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(liveBilling ? { billing: liveBilling } : {}),
  };
}

/**
 * Shared VM provisioning helper used by BOTH POST /api/vms and Auto-Scaling.
 */
async function provisionVm(client, params) {
  const {
    name,
    tenantId,
    vcpu,
    ramGb,
    osImage,
    actorEmail,
    actorUserId,
    autoscalingGroupId = null,
    eventType = 'CREATED',
    reasonPrefix = null,
  } = params;

  const cleanName = String(name || '').trim();
  if (!cleanName) {
    throw createHttpError(400, 'VM name is required.');
  }
  const numVcpu = Number(vcpu);
  const numRam = Number(ramGb);

  if (!Number.isInteger(numVcpu) || numVcpu < VM_LIMITS.minVcpu || numVcpu > VM_LIMITS.maxVcpu) {
    throw createHttpError(
      400,
      `vCPU must be a whole number between ${VM_LIMITS.minVcpu} and ${VM_LIMITS.maxVcpu}.`
    );
  }
  if (!Number.isInteger(numRam) || numRam < VM_LIMITS.minRamGb || numRam > VM_LIMITS.maxRamGb) {
    throw createHttpError(
      400,
      `RAM must be a whole number between ${VM_LIMITS.minRamGb} and ${VM_LIMITS.maxRamGb} GB.`
    );
  }
  if (!VALID_OS_IDS.has(osImage)) {
    throw createHttpError(
      400,
      `Invalid OS image "${osImage}". Valid images: ${Array.from(VALID_OS_IDS).join(', ')}.`
    );
  }

  const tenantRes = await client.query(`SELECT id, name FROM tenants WHERE id = $1`, [tenantId]);
  if (tenantRes.rows.length === 0) {
    throw createHttpError(400, `Tenant "${tenantId}" does not exist.`);
  }

  const policy = await getPlacementPolicy(client);
  const hosts = await getHostsWithUsage(client);
  const selection = pickHost(hosts, numVcpu, numRam, policy);

  if (!selection.host) {
    throw createHttpError(409, selection.reason, {
      requested: { vcpu: numVcpu, ramGb: numRam },
      policy,
    });
  }

  const targetHost = selection.host;

  // If a consolidated powered-off host is needed, wake it automatically and log the event
  if (selection.wokeUpHost) {
    await client.query(`UPDATE hosts SET status = 'ACTIVE' WHERE id = $1`, [targetHost.id]);
    await client.query(
      `INSERT INTO vm_events (id, vm_id, tenant_id, event_type, to_host_id, reason, actor_email)
       VALUES ($1, NULL, $2, 'HOST_POWERED_ON', $3, $4, $5)`,
      [
        newId('evt'),
        tenantId,
        targetHost.id,
        `${targetHost.name} powered on automatically to fit "${cleanName}" (${numVcpu} vCPU, ${numRam} GB RAM)`,
        actorEmail,
      ]
    );
  }

  const vmId = newId('vm');
  const inserted = await client.query(
    `INSERT INTO vms (id, name, tenant_id, host_id, vcpu, ram_gb, os_image, status, autoscaling_group_id, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'RUNNING', $8, $9)
     RETURNING *`,
    [vmId, cleanName, tenantId, targetHost.id, numVcpu, numRam, osImage, autoscalingGroupId, actorUserId || null]
  );

  const eventReason =
    reasonPrefix ||
    `Placed on ${targetHost.name} using ${policy} policy (${numVcpu} vCPU, ${numRam} GB RAM)`;

  // If launched by autoscaling, log BOTH AUTOSCALE_LAUNCH (audit) and CREATED (billing start)
  await client.query(
    `INSERT INTO vm_events (id, vm_id, tenant_id, event_type, to_host_id, vcpu, ram_gb, reason, actor_email)
     VALUES ($1, $2, $3, 'CREATED', $4, $5, $6, $7, $8)`,
    [newId('evt'), vmId, tenantId, targetHost.id, numVcpu, numRam, eventReason, actorEmail]
  );

  if (eventType === 'AUTOSCALE_LAUNCH') {
    await client.query(
      `INSERT INTO vm_events (id, vm_id, tenant_id, event_type, to_host_id, vcpu, ram_gb, reason, actor_email)
       VALUES ($1, $2, $3, 'AUTOSCALE_LAUNCH', $4, $5, $6, $7, $8)`,
      [newId('evt'), vmId, tenantId, targetHost.id, numVcpu, numRam, eventReason, actorEmail]
    );
  }

  await recordHostSnapshots(client, false);

  return {
    vm: formatVmRow({
      ...inserted.rows[0],
      tenant_name: tenantRes.rows[0].name,
      host_name: targetHost.name,
    }),
    placement: {
      policy,
      hostId: targetHost.id,
      hostName: targetHost.name,
      wokeUpHost: selection.wokeUpHost,
    },
  };
}

// GET /api/vms — Admin sees all; Tenant sees ONLY their own VMs
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const pool = getPool();
    const isAdmin = req.user.role === 'admin';
    const filterTenant = req.query.tenantId ? String(req.query.tenantId) : null;
    const filterStatus = req.query.status ? String(req.query.status).toUpperCase() : null;

    if (!isAdmin && filterTenant && filterTenant !== req.user.tenantId) {
      throw createHttpError(403, 'Access denied. You can only view your own tenant VMs.');
    }

    const conditions = [];
    const values = [];

    if (!isAdmin) {
      values.push(req.user.tenantId);
      conditions.push(`v.tenant_id = $${values.length}`);
    } else if (filterTenant) {
      values.push(filterTenant);
      conditions.push(`v.tenant_id = $${values.length}`);
    }

    if (filterStatus && ['RUNNING', 'STOPPED', 'TERMINATED'].includes(filterStatus)) {
      values.push(filterStatus);
      conditions.push(`v.status = $${values.length}`);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const vmsRes = await pool.query(
      `SELECT v.*, t.name AS tenant_name, h.name AS host_name
       FROM vms v
       LEFT JOIN tenants t ON t.id = v.tenant_id
       LEFT JOIN hosts h ON h.id = v.host_id
       ${whereSql}
       ORDER BY v.created_at DESC`,
      values
    );

    const eventsRes = await pool.query(
      isAdmin
        ? `SELECT * FROM vm_events WHERE event_type IN ('CREATED', 'STARTED', 'STOPPED', 'TERMINATED') ORDER BY created_at ASC`
        : `SELECT * FROM vm_events WHERE tenant_id = $1 AND event_type IN ('CREATED', 'STARTED', 'STOPPED', 'TERMINATED') ORDER BY created_at ASC`,
      isAdmin ? [] : [req.user.tenantId]
    );

    const eventsByVm = new Map();
    for (const ev of eventsRes.rows) {
      if (!ev.vm_id) continue;
      const list = eventsByVm.get(ev.vm_id) || [];
      list.push(ev);
      eventsByVm.set(ev.vm_id, list);
    }

    const nowMs = Date.now();
    const vms = vmsRes.rows.map((row) =>
      formatVmRow(
        row,
        calculateVmBillingFromEvents(row, eventsByVm.get(row.id) || [], nowMs)
      )
    );

    res.json({ vms });
  } catch (err) {
    next(err);
  }
});

// POST /api/vms — Required REST endpoint: create & place VM
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const requestedTenant = req.body?.tenantId || req.body?.tenant;
    const tenantId = isAdmin
      ? String(requestedTenant || '').trim()
      : req.user.tenantId;

    if (!isAdmin && requestedTenant && requestedTenant !== req.user.tenantId) {
      throw createHttpError(403, 'Tenants can only create VMs under their own account.');
    }
    if (!tenantId) {
      throw createHttpError(400, 'Please select a tenant for this VM.');
    }

    const result = await withTransaction(async (client) => {
      return provisionVm(client, {
        name: req.body?.name,
        tenantId,
        vcpu: req.body?.vcpu,
        ramGb: req.body?.ramGb ?? req.body?.ram_gb ?? req.body?.ram,
        osImage: req.body?.osImage ?? req.body?.os_image ?? req.body?.image,
        actorEmail: req.user.email,
        actorUserId: req.user.id,
      });
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// GET /api/vms/:id — VM detail + its full event log (tenant-isolated)
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const pool = getPool();
    const vmRes = await pool.query(
      `SELECT v.*, t.name AS tenant_name, h.name AS host_name
       FROM vms v
       LEFT JOIN tenants t ON t.id = v.tenant_id
       LEFT JOIN hosts h ON h.id = v.host_id
       WHERE v.id = $1`,
      [req.params.id]
    );

    if (vmRes.rows.length === 0) {
      throw createHttpError(404, 'VM not found.');
    }
    const row = vmRes.rows[0];
    if (req.user.role !== 'admin' && row.tenant_id !== req.user.tenantId) {
      throw createHttpError(403, 'Access denied. This VM belongs to another tenant.');
    }

    const eventsRes = await pool.query(
      `SELECT * FROM vm_events WHERE vm_id = $1 ORDER BY created_at DESC`,
      [row.id]
    );

    const billing = calculateVmBillingFromEvents(row, eventsRes.rows);
    res.json({
      vm: formatVmRow(row, billing),
      events: eventsRes.rows.map((e) => ({
        id: e.id,
        eventType: e.event_type,
        fromHostId: e.from_host_id,
        toHostId: e.to_host_id,
        vcpu: e.vcpu ? Number(e.vcpu) : null,
        ramGb: e.ram_gb ? Number(e.ram_gb) : null,
        reason: e.reason,
        actorEmail: e.actor_email,
        createdAt: e.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/vms/:id — Required REST endpoint: start, stop, terminate, migrate
router.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const action = String(req.body?.action || '').trim().toLowerCase();
    const validActions = ['start', 'stop', 'terminate', 'migrate'];
    if (!validActions.includes(action)) {
      throw createHttpError(
        400,
        `Invalid action "${action}". Allowed actions: ${validActions.join(', ')}.`
      );
    }

    const result = await withTransaction(async (client) => {
      const vmRes = await client.query(`SELECT * FROM vms WHERE id = $1`, [req.params.id]);
      if (vmRes.rows.length === 0) {
        throw createHttpError(404, 'VM not found.');
      }

      const vm = vmRes.rows[0];
      const isAdmin = req.user.role === 'admin';

      if (!isAdmin && vm.tenant_id !== req.user.tenantId) {
        throw createHttpError(403, 'Access denied. You cannot modify another tenant VM.');
      }

      const vcpu = Number(vm.vcpu);
      const ramGb = Number(vm.ram_gb);
      let message = '';
      let targetHostId = vm.host_id;
      let autoMigrated = false;

      if (action === 'stop') {
        if (vm.status !== 'RUNNING') {
          throw createHttpError(400, `Cannot stop a VM that is currently ${vm.status}.`);
        }
        await client.query(
          `UPDATE vms SET status = 'STOPPED', updated_at = NOW() WHERE id = $1`,
          [vm.id]
        );
        await client.query(
          `INSERT INTO vm_events (id, vm_id, tenant_id, event_type, from_host_id, vcpu, ram_gb, reason, actor_email)
           VALUES ($1, $2, $3, 'STOPPED', $4, $5, $6, $7, $8)`,
          [
            newId('evt'),
            vm.id,
            vm.tenant_id,
            vm.host_id,
            vcpu,
            ramGb,
            `VM stopped; freed ${vcpu} vCPU and ${ramGb} GB RAM while staying on ${vm.host_id}`,
            req.user.email,
          ]
        );
        message = `VM "${vm.name}" stopped. CPU and RAM freed on ${vm.host_id}.`;
      } else if (action === 'start') {
        if (vm.status === 'TERMINATED') {
          throw createHttpError(400, 'Terminated VMs cannot be restarted.');
        }
        if (vm.status === 'RUNNING') {
          throw createHttpError(400, 'VM is already running.');
        }

        const hosts = await getHostsWithUsage(client);
        const currentHost = hosts.find((h) => h.id === vm.host_id);

        if (currentHost && hostCanFit(currentHost, vcpu, ramGb)) {
          // Wake current host if consolidation powered it off earlier
          if (currentHost.status === 'POWERED_OFF') {
            await client.query(`UPDATE hosts SET status = 'ACTIVE' WHERE id = $1`, [currentHost.id]);
            await client.query(
              `INSERT INTO vm_events (id, vm_id, tenant_id, event_type, to_host_id, reason, actor_email)
               VALUES ($1, NULL, $2, 'HOST_POWERED_ON', $3, $4, $5)`,
              [
                newId('evt'),
                vm.tenant_id,
                currentHost.id,
                `${currentHost.name} powered on to restart "${vm.name}"`,
                req.user.email,
              ]
            );
          }
          message = `VM "${vm.name}" restarted on ${currentHost.name}.`;
        } else {
          // Current host is full -> automatically try migrating using active policy
          const policy = await getPlacementPolicy(client);
          const selection = pickHost(hosts, vcpu, ramGb, policy, vm.host_id);

          if (!selection.host) {
            throw createHttpError(
              409,
              `Cannot restart "${vm.name}": original host ${currentHost?.name || vm.host_id} is full and no other host has room (${selection.reason})`
            );
          }

          const newHost = selection.host;
          targetHostId = newHost.id;
          autoMigrated = true;

          if (selection.wokeUpHost) {
            await client.query(`UPDATE hosts SET status = 'ACTIVE' WHERE id = $1`, [newHost.id]);
            await client.query(
              `INSERT INTO vm_events (id, vm_id, tenant_id, event_type, to_host_id, reason, actor_email)
               VALUES ($1, NULL, $2, 'HOST_POWERED_ON', $3, $4, $5)`,
              [
                newId('evt'),
                vm.tenant_id,
                newHost.id,
                `${newHost.name} powered on automatically to restart "${vm.name}"`,
                req.user.email,
              ]
            );
          }

          await client.query(
            `INSERT INTO vm_events (id, vm_id, tenant_id, event_type, from_host_id, to_host_id, vcpu, ram_gb, reason, actor_email)
             VALUES ($1, $2, $3, 'AUTO_MIGRATED', $4, $5, $6, $7, $8, $9)`,
            [
              newId('evt'),
              vm.id,
              vm.tenant_id,
              vm.host_id,
              newHost.id,
              vcpu,
              ramGb,
              `Original host ${currentHost?.name || vm.host_id} lacked capacity at restart; auto-migrated to ${newHost.name} via ${policy}`,
              req.user.email,
            ]
          );
          message = `Original host ${currentHost?.name || vm.host_id} was full; "${vm.name}" auto-migrated to ${newHost.name} and started.`;
        }

        await client.query(
          `UPDATE vms SET status = 'RUNNING', host_id = $1, updated_at = NOW() WHERE id = $2`,
          [targetHostId, vm.id]
        );
        await client.query(
          `INSERT INTO vm_events (id, vm_id, tenant_id, event_type, to_host_id, vcpu, ram_gb, reason, actor_email)
           VALUES ($1, $2, $3, 'STARTED', $4, $5, $6, $7, $8)`,
          [
            newId('evt'),
            vm.id,
            vm.tenant_id,
            targetHostId,
            vcpu,
            ramGb,
            autoMigrated
              ? `Restarted on ${targetHostId} after automatic migration`
              : `Restarted on ${targetHostId}`,
            req.user.email,
          ]
        );
      } else if (action === 'terminate') {
        if (vm.status === 'TERMINATED') {
          throw createHttpError(400, 'VM is already terminated.');
        }
        await client.query(
          `UPDATE vms SET status = 'TERMINATED', updated_at = NOW() WHERE id = $1`,
          [vm.id]
        );
        await client.query(
          `INSERT INTO vm_events (id, vm_id, tenant_id, event_type, from_host_id, vcpu, ram_gb, reason, actor_email)
           VALUES ($1, $2, $3, 'TERMINATED', $4, $5, $6, $7, $8)`,
          [
            newId('evt'),
            vm.id,
            vm.tenant_id,
            vm.host_id,
            vcpu,
            ramGb,
            'VM terminated permanently; allocated resources released',
            req.user.email,
          ]
        );
        message = `VM "${vm.name}" terminated permanently.`;
      } else if (action === 'migrate') {
        if (!isAdmin) {
          throw createHttpError(403, 'Only admins can live-migrate VMs between hosts.');
        }
        if (vm.status !== 'RUNNING') {
          throw createHttpError(400, 'Only RUNNING VMs can be live-migrated.');
        }
        const desiredHostId = String(req.body?.targetHostId || req.body?.target_host_id || '').trim();
        if (!desiredHostId) {
          throw createHttpError(400, 'targetHostId is required for live migration.');
        }
        if (desiredHostId === vm.host_id) {
          throw createHttpError(400, `VM "${vm.name}" is already running on ${vm.host_id}.`);
        }

        const hosts = await getHostsWithUsage(client);
        const destHost = hosts.find((h) => h.id === desiredHostId);
        if (!destHost) {
          throw createHttpError(404, `Target host "${desiredHostId}" does not exist.`);
        }

        if (!hostCanFit(destHost, vcpu, ramGb)) {
          throw createHttpError(
            409,
            `Cannot migrate "${vm.name}" to ${destHost.name}: requires ${vcpu} vCPU and ${ramGb} GB RAM, but ${destHost.name} only has ${destHost.freeVcpu} free vCPU and ${destHost.freeRamGb} GB free RAM.`
          );
        }

        if (destHost.status === 'POWERED_OFF') {
          await client.query(`UPDATE hosts SET status = 'ACTIVE' WHERE id = $1`, [destHost.id]);
          await client.query(
            `INSERT INTO vm_events (id, vm_id, tenant_id, event_type, to_host_id, reason, actor_email)
             VALUES ($1, NULL, $2, 'HOST_POWERED_ON', $3, $4, $5)`,
            [
              newId('evt'),
              vm.tenant_id,
              destHost.id,
              `${destHost.name} powered on to accept live migration of "${vm.name}"`,
              req.user.email,
            ]
          );
        }

        targetHostId = destHost.id;
        await client.query(
          `UPDATE vms SET host_id = $1, updated_at = NOW() WHERE id = $2`,
          [targetHostId, vm.id]
        );
        await client.query(
          `INSERT INTO vm_events (id, vm_id, tenant_id, event_type, from_host_id, to_host_id, vcpu, ram_gb, reason, actor_email)
           VALUES ($1, $2, $3, 'MIGRATED', $4, $5, $6, $7, $8, $9)`,
          [
            newId('evt'),
            vm.id,
            vm.tenant_id,
            vm.host_id,
            targetHostId,
            vcpu,
            ramGb,
            `Live-migrated by admin from ${vm.host_id} to ${destHost.name}`,
            req.user.email,
          ]
        );
        message = `VM "${vm.name}" live-migrated from ${vm.host_id} to ${destHost.name}.`;
      }

      await recordHostSnapshots(client, false);

      const updatedRes = await client.query(
        `SELECT v.*, t.name AS tenant_name, h.name AS host_name
         FROM vms v
         LEFT JOIN tenants t ON t.id = v.tenant_id
         LEFT JOIN hosts h ON h.id = v.host_id
         WHERE v.id = $1`,
        [vm.id]
      );

      return {
        message,
        autoMigrated,
        vm: formatVmRow(updatedRes.rows[0]),
      };
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.provisionVm = provisionVm;

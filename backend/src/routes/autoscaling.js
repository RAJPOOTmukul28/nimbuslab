const express = require('express');
const { getPool, withTransaction } = require('../db/pool');
const { newId } = require('../db/initDb');
const { OS_IMAGES, VM_LIMITS } = require('../config/systemConfig');
const { requireAuth } = require('../middleware/auth');
const { createHttpError } = require('../middleware/errorHandler');
const { provisionVm } = require('./vms');

const router = express.Router();
const VALID_OS_IDS = new Set(OS_IMAGES.map((i) => i.id));

async function listGroupsWithCounts(client, tenantFilter = null) {
  const groupsRes = await client.query(
    tenantFilter
      ? `SELECT g.*, t.name AS tenant_name FROM autoscaling_groups g
         LEFT JOIN tenants t ON t.id = g.tenant_id
         WHERE g.tenant_id = $1
         ORDER BY g.created_at DESC`
      : `SELECT g.*, t.name AS tenant_name FROM autoscaling_groups g
         LEFT JOIN tenants t ON t.id = g.tenant_id
         ORDER BY g.created_at DESC`,
    tenantFilter ? [tenantFilter] : []
  );

  const vmsRes = await client.query(
    `SELECT autoscaling_group_id, COUNT(*)::int AS running_count
     FROM vms
     WHERE autoscaling_group_id IS NOT NULL AND status = 'RUNNING'
     GROUP BY autoscaling_group_id`
  );
  const countMap = new Map(
    vmsRes.rows.map((r) => [r.autoscaling_group_id, Number(r.running_count)])
  );

  return groupsRes.rows.map((g) => ({
    id: g.id,
    name: g.name,
    tenantId: g.tenant_id,
    tenantName: g.tenant_name || g.tenant_id,
    minVms: Number(g.min_vms),
    maxVms: Number(g.max_vms),
    cpuThreshold: Number(g.cpu_threshold),
    currentAvgCpu: Number(g.current_avg_cpu),
    templateVcpu: Number(g.template_vcpu),
    templateRamGb: Number(g.template_ram_gb),
    templateOsImage: g.template_os_image,
    runningVmCount: countMap.get(g.id) || 0,
    lastScaledAt: g.last_scaled_at,
    lastAction: g.last_action,
    createdAt: g.created_at,
  }));
}

// GET /api/autoscaling — List auto-scaling groups (tenant-isolated)
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const pool = getPool();
    const isAdmin = req.user.role === 'admin';
    const groups = await listGroupsWithCounts(pool, isAdmin ? null : req.user.tenantId);
    res.json({ groups });
  } catch (err) {
    next(err);
  }
});

// POST /api/autoscaling — Create a new auto-scaling group
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const name = String(req.body?.name || '').trim();
    const tenantId = isAdmin
      ? String(req.body?.tenantId || '').trim()
      : req.user.tenantId;
    const minVms = Math.max(0, Number(req.body?.minVms ?? 1));
    const maxVms = Math.max(1, Number(req.body?.maxVms ?? 4));
    const cpuThreshold = Math.min(100, Math.max(10, Number(req.body?.cpuThreshold ?? 75)));
    const templateVcpu = Number(req.body?.templateVcpu ?? 2);
    const templateRamGb = Number(req.body?.templateRamGb ?? 4);
    const templateOsImage = String(req.body?.templateOsImage || 'ubuntu-24.04');

    if (!name || !tenantId) {
      throw createHttpError(400, 'Group name and tenant are required.');
    }
    if (minVms > maxVms) {
      throw createHttpError(400, 'minVms cannot exceed maxVms.');
    }
    if (!VALID_OS_IDS.has(templateOsImage)) {
      throw createHttpError(400, `Invalid template OS image "${templateOsImage}".`);
    }
    if (
      templateVcpu < VM_LIMITS.minVcpu ||
      templateVcpu > VM_LIMITS.maxVcpu ||
      templateRamGb < VM_LIMITS.minRamGb ||
      templateRamGb > VM_LIMITS.maxRamGb
    ) {
      throw createHttpError(400, 'Template vCPU or RAM is outside host limits.');
    }

    const pool = getPool();
    const id = newId('asg');
    await pool.query(
      `INSERT INTO autoscaling_groups
       (id, name, tenant_id, min_vms, max_vms, cpu_threshold, current_avg_cpu, template_vcpu, template_ram_gb, template_os_image, last_action)
       VALUES ($1, $2, $3, $4, $5, $6, 30, $7, $8, $9, 'Created and monitoring CPU threshold')`,
      [id, name, tenantId, minVms, maxVms, cpuThreshold, templateVcpu, templateRamGb, templateOsImage]
    );

    const groups = await listGroupsWithCounts(pool, isAdmin ? null : req.user.tenantId);
    res.status(201).json({ group: groups.find((g) => g.id === id) });
  } catch (err) {
    next(err);
  }
});

// POST /api/autoscaling/:id/evaluate — Update simulated average CPU & auto-scale if above threshold
router.post('/:id/evaluate', requireAuth, async (req, res, next) => {
  try {
    const result = await withTransaction(async (client) => {
      const grpRes = await client.query(
        `SELECT * FROM autoscaling_groups WHERE id = $1`,
        [req.params.id]
      );
      if (grpRes.rows.length === 0) {
        throw createHttpError(404, 'Auto-scaling group not found.');
      }

      const grp = grpRes.rows[0];
      const isAdmin = req.user.role === 'admin';
      if (!isAdmin && grp.tenant_id !== req.user.tenantId) {
        throw createHttpError(403, 'Access denied for this auto-scaling group.');
      }

      const avgCpu =
        req.body?.currentAvgCpu !== undefined
          ? Math.min(100, Math.max(0, Math.round(Number(req.body.currentAvgCpu))))
          : Number(grp.current_avg_cpu);

      const runningCountRes = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM vms WHERE autoscaling_group_id = $1 AND status = 'RUNNING'`,
        [grp.id]
      );
      const runningCount = Number(runningCountRes.rows[0].cnt);
      const threshold = Number(grp.cpu_threshold);
      const maxVms = Number(grp.max_vms);

      let scaled = false;
      let launchedVm = null;
      let actionMessage = '';

      if (avgCpu > threshold) {
        if (runningCount >= maxVms) {
          actionMessage = `Avg CPU ${avgCpu}% > ${threshold}% threshold, but group is already at maxVms (${maxVms}).`;
        } else {
          const vmName = `${grp.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 16)}-asg-${runningCount + 1}`;
          try {
            const provisioned = await provisionVm(client, {
              name: vmName,
              tenantId: grp.tenant_id,
              vcpu: Number(grp.template_vcpu),
              ramGb: Number(grp.template_ram_gb),
              osImage: grp.template_os_image,
              actorEmail: req.user.email,
              actorUserId: req.user.id,
              autoscalingGroupId: grp.id,
              eventType: 'AUTOSCALE_LAUNCH',
              reasonPrefix: `Auto-scaled "${grp.name}": avg CPU ${avgCpu}% exceeded ${threshold}% threshold`,
            });
            scaled = true;
            launchedVm = provisioned.vm;
            actionMessage = `Scaled out! Avg CPU ${avgCpu}% > ${threshold}% → launched "${launchedVm.name}" on ${provisioned.placement.hostName}.`;
          } catch (scaleErr) {
            actionMessage = `Scale-out triggered (${avgCpu}% > ${threshold}%) but rejected: ${scaleErr.message}`;
          }
        }
      } else {
        actionMessage = `Healthy: avg CPU ${avgCpu}% is within ${threshold}% threshold.`;
      }

      await client.query(
        `UPDATE autoscaling_groups
         SET current_avg_cpu = $1,
             last_action = $2,
             last_scaled_at = CASE WHEN $3 THEN NOW() ELSE last_scaled_at END
         WHERE id = $4`,
        [avgCpu, actionMessage, scaled, grp.id]
      );

      const groups = await listGroupsWithCounts(client, isAdmin ? null : req.user.tenantId);
      return {
        scaled,
        message: actionMessage,
        launchedVm,
        group: groups.find((g) => g.id === grp.id),
      };
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;

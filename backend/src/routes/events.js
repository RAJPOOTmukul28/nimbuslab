const express = require('express');
const { getPool } = require('../db/pool');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// GET /api/events — Admin sees full audit log; Tenant sees only their own VM events
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const pool = getPool();
    const isAdmin = req.user.role === 'admin';
    const eventType = req.query.eventType ? String(req.query.eventType).toUpperCase() : null;
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));

    const conditions = [];
    const values = [];

    if (!isAdmin) {
      values.push(req.user.tenantId);
      conditions.push(`e.tenant_id = $${values.length}`);
    }
    if (eventType) {
      values.push(eventType);
      conditions.push(`e.event_type = $${values.length}`);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    values.push(limit);

    const result = await pool.query(
      `SELECT e.*, v.name AS vm_name, t.name AS tenant_name
       FROM vm_events e
       LEFT JOIN vms v ON v.id = e.vm_id
       LEFT JOIN tenants t ON t.id = e.tenant_id
       ${whereSql}
       ORDER BY e.created_at DESC
       LIMIT $${values.length}`,
      values
    );

    res.json({
      events: result.rows.map((e) => ({
        id: e.id,
        vmId: e.vm_id,
        vmName: e.vm_name || null,
        tenantId: e.tenant_id,
        tenantName: e.tenant_name || null,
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

module.exports = router;

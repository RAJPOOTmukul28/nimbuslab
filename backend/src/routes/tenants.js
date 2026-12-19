const express = require('express');
const { getPool } = require('../db/pool');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { createHttpError } = require('../middleware/errorHandler');
const { calculateTenantBill } = require('../services/billingService');

const router = express.Router();

// GET /api/tenants — Admin lists all tenants; Tenant receives only themselves
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const pool = getPool();
    const isAdmin = req.user.role === 'admin';

    const query = isAdmin
      ? `SELECT t.id, t.name, t.department, t.created_at,
                COUNT(v.id)::int AS vm_count
         FROM tenants t
         LEFT JOIN vms v ON v.tenant_id = t.id AND v.status != 'TERMINATED'
         GROUP BY t.id, t.name, t.department, t.created_at
         ORDER BY t.name ASC`
      : `SELECT t.id, t.name, t.department, t.created_at,
                COUNT(v.id)::int AS vm_count
         FROM tenants t
         LEFT JOIN vms v ON v.tenant_id = t.id AND v.status != 'TERMINATED'
         WHERE t.id = $1
         GROUP BY t.id, t.name, t.department, t.created_at`;

    const result = await pool.query(query, isAdmin ? [] : [req.user.tenantId]);
    res.json({
      tenants: result.rows.map((r) => ({
        id: r.id,
        name: r.name,
        department: r.department,
        vmCount: Number(r.vm_count),
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/tenants/:id/bill — Required REST endpoint: strict tenant isolation + event-log billing
router.get('/:id/bill', requireAuth, async (req, res, next) => {
  try {
    const requestedTenantId = req.params.id;
    const isAdmin = req.user.role === 'admin';

    if (!isAdmin && requestedTenantId !== req.user.tenantId) {
      throw createHttpError(
        403,
        'Access denied. You can only view your own tenant bill.'
      );
    }

    const pool = getPool();
    const bill = await calculateTenantBill(pool, requestedTenantId);
    if (!bill) {
      throw createHttpError(404, `Tenant "${requestedTenantId}" not found.`);
    }

    res.json(bill);
  } catch (err) {
    next(err);
  }
});

// GET /api/tenants/billing/summary — Admin overview of every tenant's bill
router.get('/billing/summary', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    const pool = getPool();
    const tenantsRes = await pool.query(`SELECT id FROM tenants ORDER BY name ASC`);
    const bills = [];
    for (const row of tenantsRes.rows) {
      const b = await calculateTenantBill(pool, row.id);
      if (b) bills.push(b);
    }
    const grandTotalInr = Number(
      bills.reduce((s, b) => s + b.summary.totalCostInr, 0).toFixed(2)
    );
    res.json({ grandTotalInr, tenants: bills });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

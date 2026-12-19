const express = require('express');
const bcrypt = require('bcryptjs');
const { getPool, withTransaction } = require('../db/pool');
const { newId } = require('../db/initDb');
const { signToken, requireAuth } = require('../middleware/auth');
const { createHttpError } = require('../middleware/errorHandler');

const router = express.Router();

// POST /api/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      throw createHttpError(400, 'Email and password are required.');
    }

    const pool = getPool();
    const userRes = await pool.query(
      `SELECT u.id, u.email, u.password_hash, u.full_name, u.role, u.tenant_id, t.name AS tenant_name
       FROM users u
       LEFT JOIN tenants t ON t.id = u.tenant_id
       WHERE LOWER(u.email) = $1`,
      [email]
    );

    if (userRes.rows.length === 0) {
      throw createHttpError(401, 'Invalid email or password.');
    }

    const user = userRes.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      throw createHttpError(401, 'Invalid email or password.');
    }

    const token = signToken(user);
    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        tenantId: user.tenant_id,
        tenantName: user.tenant_name || null,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/register — Self-service tenant signup
router.post('/register', async (req, res, next) => {
  try {
    const fullName = String(req.body?.fullName || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const tenantName = String(req.body?.tenantName || '').trim();
    const department = String(req.body?.department || 'CSE').trim();

    if (!fullName || !email || !password || !tenantName) {
      throw createHttpError(400, 'Full name, email, password, and tenant/team name are required.');
    }
    if (password.length < 6) {
      throw createHttpError(400, 'Password must be at least 6 characters.');
    }

    const tenantSlug = tenantName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    const tenantId = `${tenantSlug || 'team'}-${Math.floor(100 + Math.random() * 900)}`;

    const result = await withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT id FROM users WHERE LOWER(email) = $1`,
        [email]
      );
      if (existing.rows.length > 0) {
        throw createHttpError(409, 'An account with this email already exists.');
      }

      await client.query(
        `INSERT INTO tenants (id, name, department) VALUES ($1, $2, $3)`,
        [tenantId, tenantName, department]
      );

      const passwordHash = await bcrypt.hash(password, 10);
      const userId = newId('usr');
      await client.query(
        `INSERT INTO users (id, email, password_hash, full_name, role, tenant_id)
         VALUES ($1, $2, $3, $4, 'tenant', $5)`,
        [userId, email, passwordHash, fullName, tenantId]
      );

      return {
        id: userId,
        email,
        full_name: fullName,
        role: 'tenant',
        tenant_id: tenantId,
        tenant_name: tenantName,
      };
    });

    const token = signToken(result);
    res.status(201).json({
      token,
      user: {
        id: result.id,
        email: result.email,
        fullName: result.full_name,
        role: result.role,
        tenantId: result.tenant_id,
        tenantName: result.tenant_name,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const pool = getPool();
    const userRes = await pool.query(
      `SELECT u.id, u.email, u.full_name, u.role, u.tenant_id, t.name AS tenant_name
       FROM users u
       LEFT JOIN tenants t ON t.id = u.tenant_id
       WHERE u.id = $1`,
      [req.user.id]
    );
    if (userRes.rows.length === 0) {
      throw createHttpError(404, 'User not found.');
    }
    const u = userRes.rows[0];
    res.json({
      user: {
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        role: u.role,
        tenantId: u.tenant_id,
        tenantName: u.tenant_name || null,
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

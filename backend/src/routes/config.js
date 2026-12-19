const express = require('express');
const {
  PHYSICAL_HOSTS,
  CORES_PER_HOST,
  RAM_GB_PER_HOST,
  CPU_OVERCOMMIT_RATIO,
  VCPU_PER_HOST,
  DEFAULT_PLACEMENT_POLICY,
  ALLOWED_PLACEMENT_POLICIES,
  BILLING_RATES,
  POWER_MODEL,
  OS_IMAGES,
  VM_LIMITS,
  PROBLEM_METADATA,
} = require('../config/systemConfig');
const { getPool, withTransaction } = require('../db/pool');
const { newId } = require('../db/initDb');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { getPlacementPolicy } = require('../services/placementService');
const { createHttpError } = require('../middleware/errorHandler');

const router = express.Router();

// GET /api/config — returns Page 1 system parameters and active placement policy
router.get('/', requireAuth, async (_req, res, next) => {
  try {
    const pool = getPool();
    const activePlacementPolicy = await getPlacementPolicy(pool);

    res.json({
      configFile: 'backend/src/config/systemConfig.js',
      problem: PROBLEM_METADATA,
      parameters: {
        physicalHosts: PHYSICAL_HOSTS,
        coresPerHost: CORES_PER_HOST,
        ramGbPerHost: RAM_GB_PER_HOST,
        cpuOvercommitRatio: CPU_OVERCOMMIT_RATIO,
        vcpuPerHost: VCPU_PER_HOST,
        ramOvercommitted: false,
        defaultPlacementPolicy: DEFAULT_PLACEMENT_POLICY,
        activePlacementPolicy,
        allowedPlacementPolicies: ALLOWED_PLACEMENT_POLICIES,
        billingRates: BILLING_RATES,
      },
      powerModel: POWER_MODEL,
      vmLimits: VM_LIMITS,
      osImages: OS_IMAGES,
      aiConfigured: Boolean(process.env.HF_API_KEY),
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/config/placement — Admin switches Best-Fit <-> First-Fit
router.patch('/placement', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const policy = String(req.body?.policy || '').trim().toLowerCase();
    if (!ALLOWED_PLACEMENT_POLICIES.includes(policy)) {
      throw createHttpError(
        400,
        `Invalid placement policy "${policy}". Choose one of: ${ALLOWED_PLACEMENT_POLICIES.join(', ')}.`
      );
    }

    await withTransaction(async (client) => {
      const prev = await getPlacementPolicy(client);
      await client.query(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ('placement_policy', $1, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [policy]
      );
      if (prev !== policy) {
        await client.query(
          `INSERT INTO vm_events (id, vm_id, tenant_id, event_type, reason, actor_email)
           VALUES ($1, NULL, NULL, 'PLACEMENT_POLICY_CHANGED', $2, $3)`,
          [
            newId('evt'),
            `Placement policy changed from ${prev} to ${policy}`,
            req.user.email,
          ]
        );
      }
    });

    res.json({ activePlacementPolicy: policy });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

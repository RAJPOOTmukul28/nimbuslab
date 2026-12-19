const express = require('express');
const { getPool, withTransaction } = require('../db/pool');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const {
  getHostsWithUsage,
  getPlacementPolicy,
} = require('../services/placementService');
const { consolidateHosts } = require('../services/consolidationService');
const { POWER_MODEL } = require('../config/systemConfig');

const router = express.Router();

// GET /api/hosts — Required REST endpoint: host capacities, overcommit, live used & free
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const pool = getPool();
    const isAdmin = req.user.role === 'admin';
    const hosts = await getHostsWithUsage(pool, { includeVms: isAdmin });
    const placementPolicy = await getPlacementPolicy(pool);

    const totals = hosts.reduce(
      (acc, h) => {
        acc.physicalCores += h.physicalCores;
        acc.physicalRamGb += h.physicalRamGb;
        acc.virtualVcpu += h.virtualVcpu;
        acc.virtualRamGb += h.virtualRamGb;
        acc.usedVcpu += h.usedVcpu;
        acc.usedRamGb += h.usedRamGb;
        acc.freeVcpu += h.freeVcpu;
        acc.freeRamGb += h.freeRamGb;
        acc.activeHosts += h.status === 'ACTIVE' ? 1 : 0;
        acc.poweredOffHosts += h.status === 'POWERED_OFF' ? 1 : 0;
        acc.runningVms += h.runningVmCount;
        acc.stoppedVms += h.stoppedVmCount;
        return acc;
      },
      {
        physicalCores: 0,
        physicalRamGb: 0,
        virtualVcpu: 0,
        virtualRamGb: 0,
        usedVcpu: 0,
        usedRamGb: 0,
        freeVcpu: 0,
        freeRamGb: 0,
        activeHosts: 0,
        poweredOffHosts: 0,
        runningVms: 0,
        stoppedVms: 0,
      }
    );

    const wattsSaved = totals.poweredOffHosts * POWER_MODEL.idleWattsPerHost;
    res.json({
      placementPolicy,
      totals,
      energySavingCurrent: {
        wattsSaved,
        kwhPerMonthSaved: Number(
          ((wattsSaved / 1000) * POWER_MODEL.hoursPerMonth).toFixed(2)
        ),
        costSavedPerMonthInr: Number(
          (
            (wattsSaved / 1000) *
            POWER_MODEL.hoursPerMonth *
            POWER_MODEL.electricityInrPerKwh
          ).toFixed(2)
        ),
      },
      hosts,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/hosts/consolidate — Bonus: pack VMs onto fewest hosts & power off empty hosts
router.post('/consolidate', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const result = await withTransaction(async (client) => {
      return consolidateHosts(client, req.user.email);
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;

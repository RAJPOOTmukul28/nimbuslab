const express = require('express');
const { getPool } = require('../db/pool');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const {
  recordHostSnapshots,
  getHeatmapData,
} = require('../services/metricsService');

const router = express.Router();

// GET /api/metrics/heatmap — Bonus: host utilisation heatmap over time
router.get('/heatmap', requireAuth, async (req, res, next) => {
  try {
    const pool = getPool();
    const limit = Math.min(32, Math.max(4, Number(req.query.slots) || 14));
    const data = await getHeatmapData(pool, limit);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// POST /api/metrics/snapshot — Record a live utilisation sample right now
router.post('/snapshot', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    const pool = getPool();
    const recordedAt = await recordHostSnapshots(pool, false);
    const data = await getHeatmapData(pool, 14);
    res.status(201).json({ recordedAt, ...data });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

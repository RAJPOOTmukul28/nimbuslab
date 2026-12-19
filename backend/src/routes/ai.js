const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { createHttpError } = require('../middleware/errorHandler');
const { recommendVmConfig } = require('../services/aiService');

const router = express.Router();

// POST /api/ai/recommend — Optional AI bonus: natural-language VM sizing
router.post('/recommend', requireAuth, async (req, res, next) => {
  try {
    const prompt = String(req.body?.prompt || '').trim();
    if (!prompt) {
      throw createHttpError(
        400,
        'Enter a plain-English description, e.g. "a Linux machine for a Python lab of 40 students".'
      );
    }
    const recommendation = await recommendVmConfig(prompt);
    res.json(recommendation);
  } catch (err) {
    next(err);
  }
});

module.exports = router;

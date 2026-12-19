const express = require('express');
const { execSync } = require('child_process');
const { PROBLEM_METADATA } = require('../config/systemConfig');
const { getPool } = require('../db/pool');

const router = express.Router();

let cachedGitCommit = null;

function resolveCommitSha() {
  const fromEnv =
    process.env.GIT_COMMIT ||
    process.env.RENDER_GIT_COMMIT ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.COMMIT_SHA;

  if (fromEnv) {
    return fromEnv.trim().slice(0, 7);
  }

  if (cachedGitCommit) return cachedGitCommit;

  try {
    cachedGitCommit = execSync('git rev-parse --short HEAD', {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    return cachedGitCommit;
  } catch {
    return 'local-dev';
  }
}

router.get('/', async (_req, res) => {
  const rollNo = process.env.ROLL_NO || PROBLEM_METADATA.defaultRollNo;
  const commit = resolveCommitSha();
  let dbStatus = 'connected';

  try {
    const pool = getPool();
    await pool.query('SELECT 1');
  } catch (err) {
    dbStatus = `error: ${err.message}`;
  }

  // Matches the required evaluator format: { "roll_no": "...", "problem": 1, "commit": "..." }
  res.status(200).json({
    roll_no: rollNo,
    problem: PROBLEM_METADATA.problemNumber,
    commit,
    status: dbStatus === 'connected' ? 'ok' : 'degraded',
    db: dbStatus,
  });
});

module.exports = router;

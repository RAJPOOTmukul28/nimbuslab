const { Pool } = require('pg');
require('dotenv').config();

let activePool = null;

function createPool() {
  if (activePool) return activePool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL environment variable is required. Set it to your Neon/Supabase Postgres URL (see backend/.env.example).'
    );
  }

  const useSsl =
    process.env.DB_SSL === 'true' ||
    (process.env.DB_SSL !== 'false' &&
      (connectionString.includes('neon.tech') ||
        connectionString.includes('supabase.co') ||
        connectionString.includes('sslmode=require')));

  activePool = new Pool({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  activePool.on('error', (err) => {
    console.error('[DB] Unexpected idle client error:', err.message);
  });

  return activePool;
}

function getPool() {
  if (!activePool) {
    return createPool();
  }
  return activePool;
}

// Allows tests to inject a pg-mem Pool instance cleanly without touching prod behavior
function setPool(customPool) {
  activePool = customPool;
}

async function withTransaction(fn) {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { getPool, setPool, withTransaction };

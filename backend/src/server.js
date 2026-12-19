require('dotenv').config();
const { createApp } = require('./app');
const { initDb } = require('./db/initDb');

const PORT = Number(process.env.PORT || 4000);

async function start() {
  try {
    await initDb();
    console.log('[NimbusLab] Database schema ready and seed verified.');

    const app = createApp();
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`[NimbusLab] API listening on port ${PORT}`);
      console.log(`[NimbusLab] Health check available at http://localhost:${PORT}/health`);
    });
  } catch (err) {
    console.error('[NimbusLab] Fatal startup error:', err.message);
    process.exit(1);
  }
}

start();

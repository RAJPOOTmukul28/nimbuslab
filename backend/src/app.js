const express = require('express');
const cors = require('cors');
const { errorHandler } = require('./middleware/errorHandler');

const healthRoutes = require('./routes/health');
const authRoutes = require('./routes/auth');
const configRoutes = require('./routes/config');
const hostRoutes = require('./routes/hosts');
const vmRoutes = require('./routes/vms');
const tenantRoutes = require('./routes/tenants');
const eventRoutes = require('./routes/events');
const autoscalingRoutes = require('./routes/autoscaling');
const metricsRoutes = require('./routes/metrics');
const aiRoutes = require('./routes/ai');

function createApp() {
  const app = express();

  const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow server-to-server requests (curl, health checkers) and listed origins
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.get('/', (_req, res) => {
    res.json({
      service: 'NimbusLab API',
      problem: 1,
      health: '/health',
      docs: 'See README.md for all REST endpoints.',
    });
  });

  // Mandatory evaluation endpoint
  app.use('/health', healthRoutes);

  // Application REST API
  app.use('/api/auth', authRoutes);
  app.use('/api/config', configRoutes);
  app.use('/api/hosts', hostRoutes);
  app.use('/api/vms', vmRoutes);
  app.use('/api/tenants', tenantRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api/autoscaling', autoscalingRoutes);
  app.use('/api/metrics', metricsRoutes);
  app.use('/api/ai', aiRoutes);

  // 404 fallback
  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
  });

  // Centralized error handler
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };

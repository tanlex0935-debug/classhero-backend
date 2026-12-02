require('dotenv').config();
require('dotenv').config({ path: require('path').join(__dirname, '.env') });

const path = require('path');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const connectDB = require('./config/db');

// Connect to MongoDB
connectDB();

const app = express();

const ALLOWED_ORIGINS = new Set([
  'https://classhero-ten.vercel.app',
  ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL.trim().replace(/\/+$/, '')] : []),
  ...(process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean)
    : []),
]);

const isLocalDevOrigin = (origin = '') =>
  /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i.test(
    origin
  );

// Middleware
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow native mobile apps (Expo Go / React Native) and CLI health checks with no Origin header
      if (!origin) return callback(null, true);
      const normalized = origin.trim().replace(/\/+$/, '');
      if (ALLOWED_ORIGINS.has(normalized) || isLocalDevOrigin(normalized)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'bypass-tunnel-reminder'],
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Serve static uploaded files (e.g. profile photos)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Health Check — basic
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'ClassHero API is running',
    timestamp: new Date().toISOString(),
  });
});

// Health Check — DB connection status
app.get('/api/health/db', (req, res) => {
  const state = mongoose.connection.readyState;
  // 0=disconnected, 1=connected, 2=connecting, 3=disconnecting
  if (state === 1) {
    return res.json({
      success: true,
      db: 'connected',
      host: mongoose.connection.host,
    });
  }
  return res.status(503).json({ success: false, db: 'disconnected', state });
});

// Mount Routes
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/classes', require('./routes/classRoutes'));
app.use('/api/activities', require('./routes/activityRoutes'));
app.use('/api/completions', require('./routes/completionRoutes'));
app.use('/api/participation', require('./routes/participationRoutes'));
app.use('/api/games', require('./routes/gameRoutes'));
app.use('/api/support', require('./routes/supportRoutes'));
app.use('/api', require('./routes/studentRoutes'));

// 404 Handler
app.use((req, res, next) => {
  res.status(404).json({ message: `Route ${req.originalUrl} not found` });
});

// Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(err.status || 500).json({
    message: err.message || 'Internal Server Error',
    error: process.env.NODE_ENV === 'production' ? {} : err.stack,
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 ClassHero Backend running on http://localhost:${PORT}`);
});

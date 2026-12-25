import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import routes from './routes';
import prisma from './prisma';
import { config } from './config';
import { LocationService } from './services/locationService';
import { RbacService } from './services/rbacService';

dotenv.config();

const app = express();
const PORT = config.port;

// Trust first reverse-proxy hop (Render / Azure App Service / Nginx) so rate-limiting uses real client IP
app.set('trust proxy', 1);

// Ensure uploads directories exist
const uploadsDir = path.join(__dirname, '../uploads');
const reportsDir = path.join(uploadsDir, 'reports');
if (!fs.existsSync(reportsDir)) {
  fs.mkdirSync(reportsDir, { recursive: true });
}

// Security headers
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  referrerPolicy: { policy: 'no-referrer' }
}));

app.use(cors({
  origin: config.corsOrigins,
  credentials: true
}));

// Rate limiters: strict auth throttling + general API + PII search/upload throttling
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 15, // max 15 auth attempts per 15 min per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please try again after 15 minutes' }
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 400, // general API ceiling per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please slow down and try again shortly' }
});

const sensitiveSearchUploadLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 60, // protect employee PII search & bulk PDF upload from scraping/abuse
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded for sensitive search/upload operation' }
});

app.use('/api/auth/login', authLimiter);
app.use('/api/auth/reset-password', authLimiter);
app.use('/api/auth/switch-role', authLimiter);
app.use('/api/auth/change-password', authLimiter);
app.use('/api/employees/search', sensitiveSearchUploadLimiter);
app.use('/api/reports/bulk-upload', sensitiveSearchUploadLimiter);
app.use('/api/reports/bulk-download', sensitiveSearchUploadLimiter);
app.use('/api', apiLimiter);

// Limit standard JSON body size to 1MB (Multer handles multi-part PDF streams separately)
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    service: 'Expertise Medical Clearance Portal API',
    status: 'online',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    endpoints: {
      health: '/health',
      api: '/api'
    }
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'Expertise Medical Clearance Portal API', timestamp: new Date() });
});

// API Routes
app.use('/api', routes);

// Error handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled Server Error:', err);
  const errorMessage = config.isProduction ? 'Internal Server Error' : (err.message || 'Internal Server Error');
  res.status(err.status || 500).json({ error: errorMessage });
});

// Guard against idle connection drops from Neon serverless pooler
process.on('unhandledRejection', (reason: any) => {
  console.error('[FATAL] Unhandled Promise Rejection:', reason?.message || reason);
});

process.on('uncaughtException', (err: Error) => {
  console.error('[FATAL] Uncaught Exception:', err);
  if (config.isProduction) {
    process.exit(1);
  }
});

// Neon Serverless compute keep-alive heartbeat to prevent auto-suspend 57P01 termination
const HEARTBEAT_INTERVAL_MS = 120_000; // Every 2 minutes
const heartbeatTimer = setInterval(async () => {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (err: any) {
    console.warn('[DB Heartbeat] Reconnecting to Neon PostgreSQL:', err?.message || err);
    try {
      await prisma.$disconnect();
      await prisma.$connect();
    } catch (_) {}
  }
}, HEARTBEAT_INTERVAL_MS);
heartbeatTimer.unref();

// Hydrate PostgreSQL-backed dynamic configs (Locations & RBAC matrix) on startup
Promise.all([
  LocationService.hydrateFromDb(),
  RbacService.hydrateFromDb()
]).catch((err) => {
  console.warn('[Startup Config Hydration]', err?.message || err);
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`[ECC Health Portal API] running on port ${PORT}`);
  });
}

export default app;

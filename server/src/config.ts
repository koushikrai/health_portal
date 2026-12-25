import dotenv from 'dotenv';
dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';
const JWT_SECRET = process.env.JWT_SECRET;

if (isProduction && (!JWT_SECRET || JWT_SECRET.length < 32)) {
  throw new Error(
    'FATAL SECURITY ERROR: JWT_SECRET environment variable must be set and at least 32 characters in production.'
  );
}

const rawCorsOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean)
  : null;

if (isProduction && (!rawCorsOrigins || rawCorsOrigins.length === 0)) {
  console.warn(
    'SECURITY WARN: CORS_ORIGIN is not configured in production; cross-origin requests will be blocked by default.'
  );
}

export const config = {
  port: process.env.PORT || 5000,
  jwtSecret: JWT_SECRET || 'ecc-dev-only-jwt-secret-do-not-use-in-production-32ch',
  isProduction,
  enableRoleSwitcher: process.env.ENABLE_ROLE_SWITCHER !== 'false',
  // Never default to wildcard `true` with credentials enabled
  corsOrigins: rawCorsOrigins && rawCorsOrigins.length > 0
    ? rawCorsOrigins
    : isProduction
      ? false
      : ['http://localhost:5173', 'http://localhost:4173', 'http://127.0.0.1:5173']
};

export function safeErrorMessage(err: any): string {
  return config.isProduction ? 'Internal Server Error' : (err?.message || 'Internal Server Error');
}

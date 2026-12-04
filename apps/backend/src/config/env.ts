import dotenv from 'dotenv';
dotenv.config();

const requireSecret = (key: string, devFallback: string): string => {
  const val = process.env[key];
  if (val && val.trim().length > 0) return val;
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`Missing required production environment variable: ${key}`);
  }
  return devFallback;
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.BACKEND_PORT || 4000),
  databaseUrl: process.env.DATABASE_URL || 'postgresql://insurecore:insurecore_dev_pass@localhost:5432/insurecore_db?schema=public',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  jwtAccessSecret: requireSecret('JWT_ACCESS_SECRET', 'dev_insurecore_access_secret_minimum_32_chars'),
  jwtRefreshSecret: requireSecret('JWT_REFRESH_SECRET', 'dev_insurecore_refresh_secret_minimum_32_chars'),
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresInDays: Number(process.env.JWT_REFRESH_EXPIRES_IN_DAYS || 7),
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 10),
  analyticsServiceUrl: process.env.ANALYTICS_SERVICE_URL || 'http://localhost:8000',
  analyticsInternalApiKey: process.env.ANALYTICS_INTERNAL_API_KEY || 'dev_internal_key',
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:8080').split(','),
  paymentWebhookSecret: requireSecret('PAYMENT_WEBHOOK_SECRET', 'dev_sandbox_webhook_secret_key'),
  signedUrlSecret: requireSecret('SIGNED_URL_SECRET', 'dev_signed_url_hmac_secret_key'),
  signedUrlTtlSeconds: Number(process.env.SIGNED_URL_TTL_SECONDS || 300),
  localStoragePath:
    process.env.LOCAL_STORAGE_PATH || (process.env.VERCEL ? '/tmp/insurecore-uploads' : './storage/uploads'),
  maxUploadSizeBytes: Number(process.env.MAX_UPLOAD_SIZE_BYTES || 10 * 1024 * 1024),
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
  rateLimitMaxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS || 500),
};

import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { isRedisAvailable } from './config/redis';
import { errorHandler } from './middleware/errorHandler';
import { requestIdMiddleware } from './middleware/requestId';
import { apiV1Router } from './routes';
import { openApiSpec } from './swagger';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        const vercelOriginAllowed =
          Boolean(process.env.VERCEL) &&
          Boolean(origin) &&
          (origin!.includes(process.env.VERCEL_URL || '___') ||
            origin!.includes(process.env.VERCEL_PROJECT_PRODUCTION_URL || '___') ||
            origin!.endsWith('.vercel.app'));
        if (!origin || env.corsOrigins.includes(origin) || vercelOriginAllowed || env.nodeEnv === 'test') {
          callback(null, true);
        } else {
          callback(new Error(`Origin ${origin} not allowed by CORS`));
        }
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  if (env.nodeEnv !== 'test') {
    app.use(
      '/api/v1/auth',
      rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 100,
        standardHeaders: true,
        legacyHeaders: false,
      })
    );
    app.use(
      '/api/v1',
      rateLimit({
        windowMs: env.rateLimitWindowMs,
        max: env.rateLimitMaxRequests,
        standardHeaders: true,
        legacyHeaders: false,
      })
    );
  }

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'backend', env: env.nodeEnv });
  });

  app.get('/ready', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        status: 'ready',
        database: 'connected',
        redis: isRedisAvailable() ? 'connected' : 'optional-or-disconnected',
      });
    } catch {
      res.status(503).json({ status: 'not_ready', database: 'disconnected' });
    }
  });

  app.get('/api/openapi.json', (_req, res) => res.json(openApiSpec));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use('/api/v1', apiV1Router);

  app.use((req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'ROUTE_NOT_FOUND', message: `Route ${req.method} ${req.path} not found` },
      requestId: req.requestId || 'unknown',
    });
  });

  app.use(errorHandler);

  return app;
}

import { Router } from 'express';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { isRedisAvailable } from '../config/redis';
import { agentsRouter } from '../modules/agents/agents.routes';
import { auditRouter } from '../modules/audit/audit.routes';
import { authRouter } from '../modules/auth/auth.routes';
import { claimsRouter } from '../modules/claims/claims.routes';
import { customersRouter } from '../modules/customers/customers.routes';
import { evidenceRouter } from '../modules/evidence/evidence.routes';
import { integrationsRouter } from '../modules/integrations/integrations.routes';
import { notificationsRouter } from '../modules/notifications/notifications.routes';
import { paymentsRouter } from '../modules/payments/payments.routes';
import { policiesRouter } from '../modules/policies/policies.routes';
import { coveragesRouter, productsRouter } from '../modules/products/products.routes';
import { quotesRouter } from '../modules/quotes/quotes.routes';
import { analyticsRouter } from '../modules/reports/analytics.routes';
import { settlementsRouter } from '../modules/settlements/settlements.routes';
import { underwritingRouter } from '../modules/underwriting/underwriting.routes';
import { usersRouter } from '../modules/users/users.routes';

export const apiV1Router = Router();

apiV1Router.get('/health', (_req, res) => {
  res.json({ success: true, data: { status: 'ok', service: 'backend', env: env.nodeEnv } });
});

apiV1Router.get('/ready', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      success: true,
      data: {
        status: 'ready',
        database: 'connected',
        redis: isRedisAvailable() ? 'connected' : 'optional-or-disconnected',
      },
    });
  } catch {
    res.status(503).json({ success: false, error: { code: 'NOT_READY', message: 'Database disconnected' } });
  }
});

apiV1Router.use('/auth', authRouter);
apiV1Router.use('/users', usersRouter);
apiV1Router.use('/customers', customersRouter);
apiV1Router.use('/agents', agentsRouter);
apiV1Router.use('/products', productsRouter);
apiV1Router.use('/coverages', coveragesRouter);
apiV1Router.use('/quotes', quotesRouter);
apiV1Router.use('/underwriting', underwritingRouter);
apiV1Router.use('/policies', policiesRouter);
apiV1Router.use('/claims', claimsRouter);
apiV1Router.use('/evidence', evidenceRouter);
apiV1Router.use('/settlements', settlementsRouter);
apiV1Router.use('/payments', paymentsRouter);
apiV1Router.use('/integrations', integrationsRouter);
apiV1Router.use('/analytics', analyticsRouter);
apiV1Router.use('/notifications', notificationsRouter);
apiV1Router.use('/audit-logs', auditRouter);

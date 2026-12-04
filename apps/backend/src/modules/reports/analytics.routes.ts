import { Router } from 'express';
import { RoleName } from '@insurecore/shared-types';
import { prisma } from '../../config/prisma';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { sendSuccess } from '../../utils/response';
import { analyticsClient } from '../integrations/analytics.client';

export const analyticsRouter = Router();

const STAFF_ROLES = [
  RoleName.ADMIN,
  RoleName.UNDERWRITER,
  RoleName.CLAIMS_OFFICER,
  RoleName.FINANCE_OFFICER,
  RoleName.AGENT,
];

function buildQuery(query: Record<string, unknown>): string {
  const params = new URLSearchParams();
  if (typeof query.start_date === 'string') params.set('start_date', query.start_date);
  if (typeof query.end_date === 'string') params.set('end_date', query.end_date);
  if (typeof query.product_code === 'string') params.set('product_code', query.product_code);
  const str = params.toString();
  return str ? `?${str}` : '';
}

analyticsRouter.get('/claims', authenticate, authorizeRoles(...STAFF_ROLES), async (req, res, next) => {
  try {
    const data = await analyticsClient.getClaimsSummary(buildQuery(req.query));
    return sendSuccess(req, res, data);
  } catch (err) {
    return next(err);
  }
});

analyticsRouter.get('/processing-time', authenticate, authorizeRoles(...STAFF_ROLES), async (req, res, next) => {
  try {
    const data = await analyticsClient.getProcessingTime(buildQuery(req.query));
    return sendSuccess(req, res, data);
  } catch (err) {
    return next(err);
  }
});

analyticsRouter.get('/anomalies', authenticate, authorizeRoles(...STAFF_ROLES), async (req, res, next) => {
  try {
    const data = await analyticsClient.getAnomalies(buildQuery(req.query));
    return sendSuccess(req, res, data);
  } catch (err) {
    return next(err);
  }
});

analyticsRouter.get('/reports', authenticate, authorizeRoles(RoleName.ADMIN, RoleName.FINANCE_OFFICER), async (req, res, next) => {
  try {
    const [analyticsReport, usersCount, customersCount, policiesCount, settlementsAgg] = await Promise.all([
      analyticsClient.getReports(buildQuery(req.query)).catch(() => ({ advisory_only: true, unavailable: true })),
      prisma.user.count(),
      prisma.customer.count(),
      prisma.policy.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.settlement.groupBy({ by: ['status'], _count: { _all: true }, _sum: { settlementAmount: true } }),
    ]);

    return sendSuccess(req, res, {
      analytics: analyticsReport,
      platformTotals: {
        usersCount,
        customersCount,
        policiesByStatus: policiesCount,
        settlementsByStatus: settlementsAgg,
      },
    });
  } catch (err) {
    return next(err);
  }
});

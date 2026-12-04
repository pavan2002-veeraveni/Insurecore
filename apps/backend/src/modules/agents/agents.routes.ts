import { Router } from 'express';
import { RoleName } from '@insurecore/shared-types';
import { prisma } from '../../config/prisma';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { sendSuccess } from '../../utils/response';

export const agentsRouter = Router();

agentsRouter.get(
  '/assignments',
  authenticate,
  authorizeRoles(RoleName.AGENT, RoleName.ADMIN),
  async (req, res, next) => {
    try {
      const where =
        req.user!.roles.includes(RoleName.ADMIN) || !req.user!.agentId
          ? { isActive: true }
          : { agentId: req.user!.agentId, isActive: true };

      const assignments = await prisma.agentCustomerAssignment.findMany({
        where,
        include: {
          agent: { include: { user: { select: { firstName: true, lastName: true, email: true } } } },
          customer: {
            include: {
              user: { select: { firstName: true, lastName: true, email: true } },
              policies: { select: { id: true, policyNumber: true, status: true, expirationDate: true } },
            },
          },
        },
        orderBy: { assignedAt: 'desc' },
      });
      return sendSuccess(req, res, assignments);
    } catch (err) {
      return next(err);
    }
  }
);

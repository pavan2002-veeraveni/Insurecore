import { Router } from 'express';
import { z } from 'zod';
import { RoleName } from '@insurecore/shared-types';
import { prisma } from '../../config/prisma';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { Errors } from '../../utils/errors';
import { buildPaginationMeta, param, sendSuccess } from '../../utils/response';
import { auditService } from '../audit/audit.service';

export const usersRouter = Router();

usersRouter.get('/', authenticate, authorizeRoles(RoleName.ADMIN), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const [items, total] = await Promise.all([
      prisma.user.findMany({
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          userRoles: { include: { role: { select: { name: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.user.count(),
    ]);

    const formatted = items.map((u) => ({
      ...u,
      roles: u.userRoles.map((ur) => ur.role.name),
    }));

    return sendSuccess(req, res, formatted, 200, buildPaginationMeta(page, limit, total));
  } catch (err) {
    return next(err);
  }
});

const updateRolesSchema = z.object({
  roles: z.array(z.enum(['POLICYHOLDER', 'AGENT', 'UNDERWRITER', 'CLAIMS_OFFICER', 'FINANCE_OFFICER', 'ADMIN'])).min(1),
  isActive: z.boolean().optional(),
});

usersRouter.patch(
  '/:id/roles',
  authenticate,
  authorizeRoles(RoleName.ADMIN),
  validateBody(updateRolesSchema),
  async (req, res, next) => {
    try {
      const targetUser = await prisma.user.findUnique({
        where: { id: param(req, 'id') },
        include: { userRoles: { include: { role: true } } },
      });
      if (!targetUser) throw Errors.notFound('User not found');

      const previousRoles = targetUser.userRoles.map((r) => r.role.name);
      const roleRows = await prisma.role.findMany({ where: { name: { in: req.body.roles } } });

      await prisma.$transaction(async (tx) => {
        await tx.userRole.deleteMany({ where: { userId: targetUser.id } });
        for (const r of roleRows) {
          await tx.userRole.create({ data: { userId: targetUser.id, roleId: r.id } });
        }
        if (typeof req.body.isActive === 'boolean') {
          await tx.user.update({ where: { id: targetUser.id }, data: { isActive: req.body.isActive } });
        }
        await auditService.record(
          {
            actorId: req.user!.id,
            actorRole: RoleName.ADMIN,
            action: 'USER_ROLES_UPDATED',
            entityType: 'USER',
            entityId: targetUser.id,
            previousState: { roles: previousRoles, isActive: targetUser.isActive },
            newState: { roles: req.body.roles, isActive: req.body.isActive ?? targetUser.isActive },
            requestId: req.requestId,
            ipAddress: req.ip,
          },
          tx
        );
      });

      return sendSuccess(req, res, { userId: targetUser.id, roles: req.body.roles });
    } catch (err) {
      return next(err);
    }
  }
);

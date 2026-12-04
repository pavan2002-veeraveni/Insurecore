import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { RoleName } from '@insurecore/shared-types';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { Errors } from '../../utils/errors';
import { buildPaginationMeta, hasAnyRole, param, sendSuccess } from '../../utils/response';
import { auditService } from '../audit/audit.service';
import { identityVerificationMock } from '../integrations/sandbox.adapters';

export const customersRouter = Router();

async function ensureCustomerAccess(reqUser: NonNullable<Express.Request['user']>, customerId: string) {
  const isStaff = hasAnyRole(reqUser.roles, [
    RoleName.ADMIN,
    RoleName.UNDERWRITER,
    RoleName.CLAIMS_OFFICER,
    RoleName.FINANCE_OFFICER,
  ]);
  if (isStaff) return;

  if (reqUser.roles.includes(RoleName.POLICYHOLDER) && reqUser.customerId === customerId) {
    return;
  }

  if (reqUser.roles.includes(RoleName.AGENT) && reqUser.agentId) {
    const assignment = await prisma.agentCustomerAssignment.findUnique({
      where: { agentId_customerId: { agentId: reqUser.agentId, customerId } },
    });
    if (assignment?.isActive) return;
  }

  throw Errors.forbidden('You are not authorized to access this customer record');
}

customersRouter.get(
  '/',
  authenticate,
  authorizeRoles(RoleName.AGENT, RoleName.UNDERWRITER, RoleName.CLAIMS_OFFICER, RoleName.ADMIN),
  async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));

      const where =
        req.user!.roles.includes(RoleName.AGENT) && !req.user!.roles.includes(RoleName.ADMIN) && req.user!.agentId
          ? { agentAssignments: { some: { agentId: req.user!.agentId, isActive: true } } }
          : {};

      const [items, total] = await Promise.all([
        prisma.customer.findMany({
          where,
          include: {
            user: { select: { id: true, email: true, firstName: true, lastName: true } },
            addresses: true,
          },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
        prisma.customer.count({ where }),
      ]);

      return sendSuccess(req, res, items, 200, buildPaginationMeta(page, limit, total));
    } catch (err) {
      return next(err);
    }
  }
);

const createCustomerSchema = z.object({
  email: z.string().email(),
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  phone: z.string().min(5).max(30).optional(),
  riskSegment: z.enum(['LOW', 'STANDARD', 'ELEVATED', 'HIGH']).default('STANDARD'),
  address: z
    .object({
      line1: z.string().min(2),
      city: z.string().min(2),
      state: z.string().min(2),
      postalCode: z.string().min(3),
      country: z.string().default('US'),
    })
    .optional(),
});

customersRouter.post(
  '/',
  authenticate,
  authorizeRoles(RoleName.AGENT, RoleName.ADMIN),
  validateBody(createCustomerSchema),
  async (req, res, next) => {
    try {
      const existing = await prisma.user.findUnique({ where: { email: req.body.email.toLowerCase() } });
      if (existing) throw Errors.conflict('Customer email already registered');

      const role = await prisma.role.findUnique({ where: { name: RoleName.POLICYHOLDER } });
      if (!role) throw Errors.serviceUnavailable('Roles not initialized');

      const tempHash = await bcrypt.hash(`TempPass!${Date.now()}`, env.bcryptRounds);
      const customerNumber = `CUST-${Math.floor(100000 + Math.random() * 900000)}`;

      const created = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: req.body.email.toLowerCase(),
            passwordHash: tempHash,
            firstName: req.body.firstName,
            lastName: req.body.lastName,
            userRoles: { create: { roleId: role.id } },
            customerProfile: {
              create: {
                customerNumber,
                phone: req.body.phone,
                riskSegment: req.body.riskSegment,
                ...(req.body.address ? { addresses: { create: req.body.address } } : {}),
              },
            },
          },
          include: { customerProfile: { include: { addresses: true } } },
        });

        if (req.user!.agentId && user.customerProfile) {
          await tx.agentCustomerAssignment.create({
            data: { agentId: req.user!.agentId, customerId: user.customerProfile.id },
          });
        }

        await auditService.record(
          {
            actorId: req.user!.id,
            actorRole: req.user!.roles[0],
            action: 'CUSTOMER_CREATED',
            entityType: 'CUSTOMER',
            entityId: user.customerProfile!.id,
            newState: { customerNumber, email: user.email },
            requestId: req.requestId,
            ipAddress: req.ip,
          },
          tx
        );

        return user.customerProfile!;
      });

      return sendSuccess(req, res, created, 201);
    } catch (err) {
      return next(err);
    }
  }
);

customersRouter.get('/:id', authenticate, async (req, res, next) => {
  try {
    const customerId = param(req, 'id');
    await ensureCustomerAccess(req.user!, customerId);
    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
      include: {
        user: { select: { id: true, email: true, firstName: true, lastName: true } },
        addresses: true,
        contacts: true,
      },
    });
    if (!customer) throw Errors.notFound('Customer not found');
    return sendSuccess(req, res, customer);
  } catch (err) {
    return next(err);
  }
});

const updateCustomerSchema = z.object({
  phone: z.string().min(5).max(30).optional(),
  riskSegment: z.enum(['LOW', 'STANDARD', 'ELEVATED', 'HIGH']).optional(),
  address: z
    .object({
      line1: z.string().min(2),
      city: z.string().min(2),
      state: z.string().min(2),
      postalCode: z.string().min(3),
    })
    .optional(),
});

customersRouter.patch('/:id', authenticate, validateBody(updateCustomerSchema), async (req, res, next) => {
  try {
    const customerId = param(req, 'id');
    await ensureCustomerAccess(req.user!, customerId);
    const updated = await prisma.customer.update({
      where: { id: customerId },
      data: {
        ...(req.body.phone !== undefined ? { phone: req.body.phone } : {}),
        ...(req.body.riskSegment && req.user!.roles.includes(RoleName.ADMIN)
          ? { riskSegment: req.body.riskSegment }
          : {}),
        ...(req.body.address ? { addresses: { create: req.body.address } } : {}),
      },
      include: { addresses: true, contacts: true },
    });
    return sendSuccess(req, res, updated);
  } catch (err) {
    return next(err);
  }
});

customersRouter.post(
  '/:id/verify-identity',
  authenticate,
  authorizeRoles(RoleName.AGENT, RoleName.UNDERWRITER, RoleName.ADMIN),
  async (req, res, next) => {
    try {
      const customer = await prisma.customer.findUnique({
        where: { id: param(req, 'id') },
        include: { user: { select: { firstName: true, lastName: true } } },
      });
      if (!customer) throw Errors.notFound('Customer not found');

      const mockResult = await identityVerificationMock.verifyCustomer(
        customer.id,
        `${customer.user.firstName} ${customer.user.lastName}`
      );

      await prisma.customer.update({
        where: { id: customer.id },
        data: { identityStatus: 'VERIFIED_MOCK', identityReference: mockResult.reference },
      });

      return sendSuccess(req, res, mockResult);
    } catch (err) {
      return next(err);
    }
  }
);

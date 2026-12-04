import { Router } from 'express';
import { z } from 'zod';
import { RoleName } from '@insurecore/shared-types';
import { prisma } from '../../config/prisma';
import { authenticate, authorizeRoles } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { Errors } from '../../utils/errors';
import { param, sendSuccess } from '../../utils/response';
import { auditService } from '../audit/audit.service';

export const productsRouter = Router();
export const coveragesRouter = Router();

productsRouter.get('/', async (req, res, next) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const includeInactive = req.query.includeInactive === 'true';

    const products = await prisma.insuranceProduct.findMany({
      where: {
        ...(category ? { category: category.toUpperCase() } : {}),
        ...(includeInactive ? {} : { isActive: true }),
      },
      include: {
        productCoverages: { include: { coverage: true } },
        exclusions: true,
        versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
      },
      orderBy: { name: 'asc' },
    });

    return sendSuccess(req, res, products);
  } catch (err) {
    return next(err);
  }
});

productsRouter.get('/:id', async (req, res, next) => {
  try {
    const product = await prisma.insuranceProduct.findUnique({
      where: { id: param(req, 'id') },
      include: {
        productCoverages: { include: { coverage: true } },
        exclusions: true,
        eligibilityRules: true,
        premiumRules: { include: { versions: true } },
        versions: { orderBy: { versionNumber: 'desc' } },
      },
    });
    if (!product) throw Errors.notFound('Insurance product not found');
    return sendSuccess(req, res, product);
  } catch (err) {
    return next(err);
  }
});

const createProductSchema = z.object({
  code: z.string().min(2).max(64),
  name: z.string().min(2).max(160),
  category: z.string().min(2).max(64),
  description: z.string().min(5).max(2000),
  basePremium: z.number().positive(),
  minDeductible: z.number().nonnegative(),
  maxDeductible: z.number().positive(),
  coverages: z
    .array(
      z.object({
        coverageId: z.string().uuid(),
        limitAmount: z.number().positive(),
        isRequired: z.boolean().default(false),
      })
    )
    .optional(),
  exclusions: z
    .array(
      z.object({
        code: z.string().min(2),
        title: z.string().min(2),
        description: z.string().min(5),
      })
    )
    .optional(),
});

productsRouter.post(
  '/',
  authenticate,
  authorizeRoles(RoleName.ADMIN),
  validateBody(createProductSchema),
  async (req, res, next) => {
    try {
      const created = await prisma.$transaction(async (tx) => {
        const product = await tx.insuranceProduct.create({
          data: {
            code: req.body.code.toUpperCase(),
            name: req.body.name,
            category: req.body.category.toUpperCase(),
            description: req.body.description,
            basePremium: req.body.basePremium.toFixed(2),
            minDeductible: req.body.minDeductible.toFixed(2),
            maxDeductible: req.body.maxDeductible.toFixed(2),
            versions: {
              create: {
                versionNumber: 1,
                effectiveFrom: new Date(),
                termsSummary: `${req.body.name} v1 terms`,
              },
            },
            ...(req.body.coverages
              ? {
                  productCoverages: {
                    create: req.body.coverages.map((c: { coverageId: string; limitAmount: number; isRequired: boolean }) => ({
                      coverageId: c.coverageId,
                      limitAmount: c.limitAmount.toFixed(2),
                      isRequired: c.isRequired,
                    })),
                  },
                }
              : {}),
            ...(req.body.exclusions ? { exclusions: { create: req.body.exclusions } } : {}),
          },
          include: { productCoverages: { include: { coverage: true } }, exclusions: true },
        });

        await auditService.record(
          {
            actorId: req.user!.id,
            actorRole: RoleName.ADMIN,
            action: 'PRODUCT_CREATED',
            entityType: 'INSURANCE_PRODUCT',
            entityId: product.id,
            newState: { code: product.code, basePremium: product.basePremium },
            requestId: req.requestId,
            ipAddress: req.ip,
          },
          tx
        );

        return product;
      });
      return sendSuccess(req, res, created, 201);
    } catch (err) {
      return next(err);
    }
  }
);

const updateProductSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  description: z.string().min(5).max(2000).optional(),
  basePremium: z.number().positive().optional(),
  isActive: z.boolean().optional(),
});

productsRouter.patch(
  '/:id',
  authenticate,
  authorizeRoles(RoleName.ADMIN),
  validateBody(updateProductSchema),
  async (req, res, next) => {
    try {
      const existing = await prisma.insuranceProduct.findUnique({ where: { id: param(req, 'id') } });
      if (!existing) throw Errors.notFound('Product not found');

      const updated = await prisma.$transaction(async (tx) => {
        const product = await tx.insuranceProduct.update({
          where: { id: existing.id },
          data: {
            ...(req.body.name ? { name: req.body.name } : {}),
            ...(req.body.description ? { description: req.body.description } : {}),
            ...(req.body.basePremium ? { basePremium: req.body.basePremium.toFixed(2) } : {}),
            ...(typeof req.body.isActive === 'boolean' ? { isActive: req.body.isActive } : {}),
          },
        });

        await auditService.record(
          {
            actorId: req.user!.id,
            actorRole: RoleName.ADMIN,
            action: 'PRODUCT_UPDATED',
            entityType: 'INSURANCE_PRODUCT',
            entityId: product.id,
            previousState: { basePremium: existing.basePremium, isActive: existing.isActive },
            newState: { basePremium: product.basePremium, isActive: product.isActive },
            requestId: req.requestId,
            ipAddress: req.ip,
          },
          tx
        );
        return product;
      });
      return sendSuccess(req, res, updated);
    } catch (err) {
      return next(err);
    }
  }
);

coveragesRouter.get('/', async (_req, res, next) => {
  try {
    const items = await prisma.coverage.findMany({ orderBy: { name: 'asc' } });
    return sendSuccess(_req, res, items);
  } catch (err) {
    return next(err);
  }
});

const createCoverageSchema = z.object({
  code: z.string().min(2).max(64),
  name: z.string().min(2).max(160),
  description: z.string().min(5).max(1000),
  defaultLimit: z.number().positive(),
  baseRate: z.number().positive(),
  isOptional: z.boolean().default(true),
});

coveragesRouter.post(
  '/',
  authenticate,
  authorizeRoles(RoleName.ADMIN),
  validateBody(createCoverageSchema),
  async (req, res, next) => {
    try {
      const cov = await prisma.coverage.create({
        data: {
          code: req.body.code.toUpperCase(),
          name: req.body.name,
          description: req.body.description,
          defaultLimit: req.body.defaultLimit.toFixed(2),
          baseRate: req.body.baseRate.toFixed(2),
          isOptional: req.body.isOptional,
        },
      });
      return sendSuccess(req, res, cov, 201);
    } catch (err) {
      return next(err);
    }
  }
);

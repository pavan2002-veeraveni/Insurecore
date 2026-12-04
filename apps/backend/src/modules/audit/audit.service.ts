import { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '../../config/prisma';

export interface AuditInput {
  actorId?: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  previousState?: unknown;
  newState?: unknown;
  requestId?: string;
  ipAddress?: string;
  reason?: string;
}

type DbClient = PrismaClient | Prisma.TransactionClient;

export const auditService = {
  async record(input: AuditInput, tx?: DbClient) {
    const client = tx ?? prisma;
    return client.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        actorRole: input.actorRole,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        previousState: input.previousState === undefined ? undefined : (input.previousState as Prisma.InputJsonValue),
        newState: input.newState === undefined ? undefined : (input.newState as Prisma.InputJsonValue),
        requestId: input.requestId || 'system',
        ipAddress: input.ipAddress ?? null,
        reason: input.reason ?? null,
      },
    });
  },

  async list(filters: {
    page: number;
    limit: number;
    entityType?: string;
    action?: string;
    actorId?: string;
  }) {
    const where: Prisma.AuditLogWhereInput = {
      ...(filters.entityType ? { entityType: filters.entityType } : {}),
      ...(filters.action ? { action: { contains: filters.action, mode: 'insensitive' } } : {}),
      ...(filters.actorId ? { actorId: filters.actorId } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: {
          actor: { select: { id: true, email: true, firstName: true, lastName: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
      }),
      prisma.auditLog.count({ where }),
    ]);

    return { items, total };
  },
};

import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { RoleName } from '@insurecore/shared-types';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { Errors } from '../utils/errors';

export interface AuthContext {
  id: string;
  email: string;
  roles: RoleName[];
  sessionId: string;
  customerId?: string | null;
  agentId?: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthContext;
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.header('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(Errors.unauthorized('Missing or invalid Authorization header'));
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const decoded = jwt.verify(token, env.jwtAccessSecret) as {
      sub: string;
      email: string;
      roles: RoleName[];
      sessionId: string;
    };

    const session = await prisma.loginSession.findUnique({
      where: { id: decoded.sessionId },
      select: { id: true, revokedAt: true, expiresAt: true },
    });

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      return next(Errors.unauthorized('Session expired or revoked'));
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: {
        id: true,
        email: true,
        isActive: true,
        deletedAt: true,
        customerProfile: { select: { id: true } },
        agentProfile: { select: { id: true } },
        userRoles: { include: { role: { select: { name: true } } } },
      },
    });

    if (!user || !user.isActive || user.deletedAt) {
      return next(Errors.unauthorized('User account is inactive'));
    }

    req.user = {
      id: user.id,
      email: user.email,
      roles: user.userRoles.map((ur) => ur.role.name as RoleName),
      sessionId: decoded.sessionId,
      customerId: user.customerProfile?.id ?? null,
      agentId: user.agentProfile?.id ?? null,
    };

    return next();
  } catch (_err) {
    return next(Errors.unauthorized('Invalid or expired access token'));
  }
}

export function authorizeRoles(...allowedRoles: RoleName[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(Errors.unauthorized());
    }
    const hasRole = req.user.roles.some((r) => allowedRoles.includes(r));
    if (!hasRole) {
      return next(Errors.forbidden('Insufficient role permissions for this operation'));
    }
    return next();
  };
}

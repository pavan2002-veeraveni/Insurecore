import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { RoleName } from '@insurecore/shared-types';
import { RegisterInput } from '@insurecore/validation';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { Errors } from '../../utils/errors';
import { auditService } from '../audit/audit.service';

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function signAccessToken(payload: { sub: string; email: string; roles: RoleName[]; sessionId: string }) {
  return jwt.sign(payload, env.jwtAccessSecret, {
    expiresIn: env.jwtAccessExpiresIn as jwt.SignOptions['expiresIn'],
    jwtid: uuidv4(),
  });
}

export const authService = {
  async register(input: RegisterInput, requestId?: string, ipAddress?: string) {
    const existing = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (existing) {
      throw Errors.conflict('An account with this email already exists', 'EMAIL_ALREADY_EXISTS');
    }

    const policyholderRole = await prisma.role.findUnique({ where: { name: RoleName.POLICYHOLDER } });
    if (!policyholderRole) {
      throw Errors.serviceUnavailable('System roles not initialized');
    }

    const passwordHash = await bcrypt.hash(input.password, env.bcryptRounds);
    const customerNumber = `CUST-${Math.floor(100000 + Math.random() * 900000)}`;

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: input.email.toLowerCase(),
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
          emailVerified: true,
          userRoles: { create: { roleId: policyholderRole.id } },
          customerProfile: {
            create: {
              customerNumber,
              phone: input.phone ?? null,
              dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : null,
            },
          },
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          customerProfile: { select: { id: true, customerNumber: true } },
        },
      });

      await auditService.record(
        {
          actorId: created.id,
          actorRole: RoleName.POLICYHOLDER,
          action: 'USER_REGISTERED',
          entityType: 'USER',
          entityId: created.id,
          newState: { email: created.email, customerNumber },
          requestId,
          ipAddress,
        },
        tx
      );

      return created;
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        roles: [RoleName.POLICYHOLDER],
        customerId: user.customerProfile?.id ?? null,
      },
    };
  },

  async login(email: string, password: string, requestId?: string, ipAddress?: string, userAgent?: string) {
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: {
        userRoles: { include: { role: true } },
        customerProfile: { select: { id: true } },
        agentProfile: { select: { id: true } },
      },
    });

    if (!user || !user.isActive || user.deletedAt) {
      throw Errors.unauthorized('Invalid email or password');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      await auditService.record({
        actorId: user.id,
        actorRole: 'ANONYMOUS',
        action: 'LOGIN_FAILED',
        entityType: 'USER',
        entityId: user.id,
        requestId,
        ipAddress,
        reason: 'Invalid password',
      });
      throw Errors.unauthorized('Invalid email or password');
    }

    const roles = user.userRoles.map((ur) => ur.role.name as RoleName);
    const refreshRaw = `${uuidv4()}.${crypto.randomBytes(32).toString('hex')}`;
    const refreshExpires = new Date(Date.now() + env.jwtRefreshExpiresInDays * 24 * 60 * 60 * 1000);
    const familyId = uuidv4();

    const session = await prisma.$transaction(async (tx) => {
      const createdSession = await tx.loginSession.create({
        data: {
          userId: user.id,
          ipAddress: ipAddress ?? null,
          userAgent: userAgent ?? null,
          expiresAt: refreshExpires,
        },
      });

      await tx.refreshToken.create({
        data: {
          userId: user.id,
          sessionId: createdSession.id,
          familyId,
          tokenHash: hashToken(refreshRaw),
          expiresAt: refreshExpires,
        },
      });

      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });

      await auditService.record(
        {
          actorId: user.id,
          actorRole: roles[0] || 'USER',
          action: 'LOGIN_SUCCESS',
          entityType: 'LOGIN_SESSION',
          entityId: createdSession.id,
          requestId,
          ipAddress,
        },
        tx
      );

      return createdSession;
    });

    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      roles,
      sessionId: session.id,
    });

    return {
      accessToken,
      refreshToken: refreshRaw,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        roles,
        customerId: user.customerProfile?.id ?? null,
        agentId: user.agentProfile?.id ?? null,
      },
    };
  },

  async refresh(refreshTokenRaw: string, requestId?: string, ipAddress?: string) {
    const tokenHash = hashToken(refreshTokenRaw);
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            userRoles: { include: { role: true } },
            customerProfile: { select: { id: true } },
            agentProfile: { select: { id: true } },
          },
        },
        session: true,
      },
    });

    if (!stored) {
      throw Errors.unauthorized('Invalid refresh token');
    }

    // Reuse detection: if a previously rotated/revoked token is replayed, revoke entire family!
    if (stored.revokedAt) {
      await prisma.$transaction(async (tx) => {
        await tx.refreshToken.updateMany({
          where: { familyId: stored.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.loginSession.update({
          where: { id: stored.sessionId },
          data: { revokedAt: new Date() },
        });
        await auditService.record(
          {
            actorId: stored.userId,
            actorRole: 'SECURITY_SYSTEM',
            action: 'SECURITY_TOKEN_REUSE_DETECTED',
            entityType: 'REFRESH_TOKEN',
            entityId: stored.id,
            requestId,
            ipAddress,
            reason: 'Revoked refresh token replayed; entire token family terminated',
          },
          tx
        );
      });
      throw Errors.unauthorized('Refresh token reuse detected. Session revoked.');
    }

    if (stored.expiresAt < new Date() || stored.session.revokedAt) {
      throw Errors.unauthorized('Refresh token expired or session revoked');
    }

    const newRefreshRaw = `${uuidv4()}.${crypto.randomBytes(32).toString('hex')}`;
    const newExpires = new Date(Date.now() + env.jwtRefreshExpiresInDays * 24 * 60 * 60 * 1000);
    const roles = stored.user.userRoles.map((ur) => ur.role.name as RoleName);

    await prisma.$transaction(async (tx) => {
      const replacement = await tx.refreshToken.create({
        data: {
          userId: stored.userId,
          sessionId: stored.sessionId,
          familyId: stored.familyId,
          tokenHash: hashToken(newRefreshRaw),
          expiresAt: newExpires,
        },
      });

      await tx.refreshToken.update({
        where: { id: stored.id },
        data: {
          revokedAt: new Date(),
          replacedById: replacement.id,
        },
      });
    });

    const accessToken = signAccessToken({
      sub: stored.user.id,
      email: stored.user.email,
      roles,
      sessionId: stored.sessionId,
    });

    return {
      accessToken,
      refreshToken: newRefreshRaw,
    };
  },

  async logout(userId: string, sessionId: string, requestId?: string, ipAddress?: string) {
    await prisma.$transaction(async (tx) => {
      await tx.loginSession.updateMany({
        where: { id: sessionId, userId },
        data: { revokedAt: new Date() },
      });
      await tx.refreshToken.updateMany({
        where: { sessionId, userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await auditService.record(
        {
          actorId: userId,
          actorRole: 'USER',
          action: 'LOGOUT',
          entityType: 'LOGIN_SESSION',
          entityId: sessionId,
          requestId,
          ipAddress,
        },
        tx
      );
    });
    return { loggedOut: true };
  },

  async forgotPassword(email: string, requestId?: string) {
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user) {
      // Do not reveal whether email exists
      return { message: 'If the account exists, a synthetic password reset token has been generated.' };
    }

    const rawResetToken = crypto.randomBytes(24).toString('hex');
    const resetTokenHash = hashToken(rawResetToken);
    const expires = new Date(Date.now() + 30 * 60 * 1000);

    await prisma.user.update({
      where: { id: user.id },
      data: { resetTokenHash, resetTokenExpiresAt: expires },
    });

    await auditService.record({
      actorId: user.id,
      actorRole: 'USER',
      action: 'PASSWORD_RESET_REQUESTED',
      entityType: 'USER',
      entityId: user.id,
      requestId,
    });

    return {
      message: 'Synthetic password reset token generated (sandbox mode).',
      ...(env.nodeEnv !== 'production' ? { sandboxResetToken: rawResetToken } : {}),
    };
  },

  async resetPassword(token: string, newPassword: string, requestId?: string) {
    const tokenHash = hashToken(token);
    const user = await prisma.user.findFirst({
      where: {
        resetTokenHash: tokenHash,
        resetTokenExpiresAt: { gt: new Date() },
      },
    });
    if (!user) {
      throw Errors.badRequest('Invalid or expired password reset token');
    }

    const passwordHash = await bcrypt.hash(newPassword, env.bcryptRounds);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          resetTokenHash: null,
          resetTokenExpiresAt: null,
        },
      });
      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.loginSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await auditService.record(
        {
          actorId: user.id,
          actorRole: 'USER',
          action: 'PASSWORD_RESET_COMPLETED',
          entityType: 'USER',
          entityId: user.id,
          requestId,
        },
        tx
      );
    });

    return { reset: true };
  },

  async getMe(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: { include: { role: { select: { name: true } } } },
        customerProfile: {
          include: { addresses: true, contacts: true },
        },
        agentProfile: true,
      },
    });
    if (!user) throw Errors.notFound('User not found');

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.userRoles.map((r) => r.role.name),
      customerId: user.customerProfile?.id ?? null,
      agentId: user.agentProfile?.id ?? null,
      customerProfile: user.customerProfile,
      agentProfile: user.agentProfile,
    };
  },
};

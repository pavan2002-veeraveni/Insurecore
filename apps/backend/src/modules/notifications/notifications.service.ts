import { prisma } from '../../config/prisma';
import { notificationSandboxAdapter } from '../integrations/sandbox.adapters';

export const notificationsService = {
  async createAndDispatch(params: {
    userId: string;
    title: string;
    message: string;
    email?: string;
    metadata?: Record<string, unknown>;
  }) {
    const notification = await prisma.notification.create({
      data: {
        userId: params.userId,
        channel: 'IN_APP',
        title: params.title,
        message: params.message,
        status: 'SENT',
        metadata: params.metadata ? (params.metadata as object) : undefined,
      },
    });

    if (params.email) {
      await notificationSandboxAdapter.sendEmail(params.email, params.title, params.message).catch(() => undefined);
    }

    return notification;
  },

  async listForUser(userId: string) {
    return prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  },

  async markRead(notificationId: string, userId: string) {
    return prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { readAt: new Date() },
    });
  },
};

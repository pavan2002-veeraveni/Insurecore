import { Worker } from 'bullmq';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { closeRedis, getRedisConnection } from '../config/redis';
import { notificationSandboxAdapter } from '../modules/integrations/sandbox.adapters';

const QUEUE_NAME = 'insurecore-jobs';

async function startWorker() {
  const connection = getRedisConnection();
  if (!connection) {
    console.log('Redis connection disabled; worker exiting.');
    return;
  }

  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      await prisma.backgroundJobRecord.updateMany({
        where: { jobId: job.id || '' },
        data: { status: 'PROCESSING', attempts: job.attemptsMade + 1 },
      });

      if (job.name === 'SEND_NOTIFICATION_EMAIL') {
        const { to, subject, body } = job.data as { to: string; subject: string; body: string };
        await notificationSandboxAdapter.sendEmail(to, subject, body);
      } else if (job.name === 'RENEWAL_REMINDER') {
        const { userId, policyNumber } = job.data as { userId: string; policyNumber: string };
        await prisma.notification.create({
          data: {
            userId,
            channel: 'IN_APP',
            title: `Renewal Reminder: ${policyNumber}`,
            message: `Your policy ${policyNumber} is approaching renewal.`,
          },
        });
      }

      await prisma.backgroundJobRecord.updateMany({
        where: { jobId: job.id || '' },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
    },
    { connection, concurrency: 5 }
  );

  worker.on('failed', async (job, err) => {
    if (job?.id) {
      await prisma.backgroundJobRecord.updateMany({
        where: { jobId: job.id },
        data: { status: 'FAILED', errorText: err.message, attempts: job.attemptsMade },
      });
    }
  });

  const shutdown = async () => {
    console.log(`Shutting down InsureCore worker (${env.nodeEnv})...`);
    await worker.close();
    await closeRedis();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  console.log(`InsureCore BullMQ worker listening on ${QUEUE_NAME}`);
}

if (require.main === module) {
  startWorker().catch((err) => {
    console.error('Worker startup failure:', err);
    process.exit(1);
  });
}

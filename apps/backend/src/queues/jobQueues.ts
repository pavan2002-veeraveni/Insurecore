import { Queue } from 'bullmq';
import { getRedisConnection } from '../config/redis';
import { prisma } from '../config/prisma';

const QUEUE_NAME = 'insurecore-jobs';
let queueInstance: Queue | null = null;

function getQueue(): Queue | null {
  const conn = getRedisConnection();
  if (!conn) return null;
  if (!queueInstance) {
    queueInstance = new Queue(QUEUE_NAME, {
      connection: conn,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });
  }
  return queueInstance;
}

export async function enqueueBackgroundJob(jobName: string, payload: Record<string, unknown>) {
  const queue = getQueue();
  let jobId = `inline_${Date.now()}`;
  let status = 'QUEUED';

  if (queue) {
    try {
      const job = await queue.add(jobName, payload);
      jobId = job.id || jobId;
    } catch {
      status = 'FALLBACK_LOCAL';
    }
  } else {
    status = 'RECORDED_NO_REDIS';
  }

  await prisma.backgroundJobRecord
    .create({
      data: {
        queueName: QUEUE_NAME,
        jobId,
        jobName,
        status,
        payload: payload as object,
      },
    })
    .catch(() => undefined);

  return { jobId, status };
}

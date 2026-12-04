import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { closeRedis, getRedisConnection } from './config/redis';

const app = createApp();

async function start() {
  const redis = getRedisConnection();
  if (redis) {
    await redis.connect().catch(() => {
      console.warn('Redis unavailable at startup; continuing with degraded queue mode.');
    });
  }

  const server = app.listen(env.port, () => {
    console.log(`InsureCore Backend listening on http://localhost:${env.port}`);
    console.log(`Swagger Docs: http://localhost:${env.port}/api/docs`);
  });

  const shutdown = async () => {
    console.log('Shutting down Express backend...');
    server.close(async () => {
      await closeRedis();
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (!process.env.VERCEL && require.main === module) {
  start().catch((err) => {
    console.error('Failed to start backend server:', err);
    process.exit(1);
  });
}

export default app;

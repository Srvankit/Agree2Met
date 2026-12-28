import './env.js';
import { PrismaClient } from '@prisma/client';
import { logger, sanitizeErrorForLog } from '../utils/logger.js';

declare global {
  // eslint-disable-next-line no-var
  var __prismaClient: PrismaClient | undefined;
}

export function getPooledDatabaseUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', '25');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', '15');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function createPrismaClient(): PrismaClient {
  const pooledUrl = getPooledDatabaseUrl(process.env.DATABASE_URL);
  const datasourceFields = pooledUrl ? { datasources: { db: { url: pooledUrl } } } : undefined;

  if (process.env.NODE_ENV === 'production') {
    return new PrismaClient(datasourceFields);
  }
  if (!global.__prismaClient) {
    global.__prismaClient = new PrismaClient({
      ...datasourceFields,
      log:
        process.env.NODE_ENV === 'test' && process.env.PRISMA_LOG_QUERIES !== 'false'
          ? [{ emit: 'event', level: 'query' }, 'error', 'warn']
          : ['error', 'warn'],
    });
  }
  return global.__prismaClient;
}

export const prisma = createPrismaClient();

export async function checkDatabaseHealth(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (error) {
    logger.error({ err: sanitizeErrorForLog(error) }, 'Database health check query failed');
    return false;
  }
}

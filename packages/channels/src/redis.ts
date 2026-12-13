import { Redis } from 'ioredis';

const url = () => process.env.REDIS_URL ?? 'redis://localhost:6379';
let shared: Redis | undefined;

/** Shared connection for commands/publish. Subscribers must use `newRedis()` (subscribe mode blocks commands). */
export function getRedis(): Redis {
  return (shared ??= new Redis(url(), { lazyConnect: true, maxRetriesPerRequest: 3 }));
}
export function newRedis(): Redis {
  return new Redis(url(), { lazyConnect: true });
}

import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  transpilePackages: ['@engage/db', '@engage/channels', '@engage/ai', '@engage/ui'],
  serverExternalPackages: ['postgres', 'ioredis', 'bullmq'],
};
export default config;

import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@engage/db', '@engage/channels', '@engage/ai', '@engage/ui'],
  serverExternalPackages: ['postgres', 'ioredis', 'bullmq'],
  outputFileTracingRoot: new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
};
export default config;

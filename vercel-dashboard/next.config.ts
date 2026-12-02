import type { NextConfig } from 'next';
import path from 'node:path';

const config: NextConfig = {
  devIndicators: false,
  experimental: { cpus: 2 },
  outputFileTracingRoot: path.resolve(__dirname),
  turbopack: { root: path.resolve(__dirname) },
  poweredByHeader: false,
  async headers() {
    return [{ source: '/auth/:path*', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] }];
  },
};

export default config;

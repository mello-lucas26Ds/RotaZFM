import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        ],
      },
    ];
  },
  outputFileTracingRoot: path.join(dirname, '../..'),
  outputFileTracingIncludes: {
    '/api/v1/viabilidade': ['../../data/**/*', '../../packages/**/*', '../api/**/*'],
    '/api/v1/fontes': ['../../data/**/*', '../../packages/**/*', '../api/**/*'],
    '/api/v1/noticias': ['../../data/**/*', '../../packages/**/*', '../api/**/*'],
  },
  serverExternalPackages: ['@rotazfm/api', '@rotazfm/contracts', '@rotazfm/domain', '@rotazfm/ingestion'],
  webpack(config) {
    config.resolve.alias['@'] = path.join(dirname, 'src');
    return config;
  },
};

export default nextConfig;

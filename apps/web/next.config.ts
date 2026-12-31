import type { NextConfig } from 'next';

const apiProxyTarget = (
  process.env.API_PROXY_TARGET ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://localhost:4000'
).replace(/\/$/, '');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@agentsphere/contracts'],
  poweredByHeader: false,
  async rewrites() {
    return [
      { source: '/v1/:path*', destination: `${apiProxyTarget}/v1/:path*` },
      { source: '/healthz', destination: `${apiProxyTarget}/healthz` },
      { source: '/readyz', destination: `${apiProxyTarget}/readyz` },
      { source: '/metrics', destination: `${apiProxyTarget}/metrics` },
      { source: '/openapi.json', destination: `${apiProxyTarget}/openapi.json` },
      { source: '/api-docs', destination: `${apiProxyTarget}/api-docs` },
      { source: '/api-docs/:path*', destination: `${apiProxyTarget}/api-docs/:path*` },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;

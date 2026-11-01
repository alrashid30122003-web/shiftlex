import type { NextConfig } from 'next';
// Every page depends on the login cookie, so pages are rendered per request (no static caching).
const nextConfig: NextConfig = {
  cacheComponents: false,
  turbopack: { rules: { '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' } } },
};
export default nextConfig;

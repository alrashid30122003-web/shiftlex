import type { NextConfig } from 'next';
// Every page depends on the login cookie, so pages are rendered per request (no static caching).
const nextConfig: NextConfig = {
  cacheComponents: false,
  turbopack: { rules: { '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' } } },
  // The month-end PDFs read two font files at run time (src/lib/documents.ts): make sure they travel with the server when deployed.
  outputFileTracingIncludes: {
    '/month': ['./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf', './node_modules/dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'],
  },
};
export default nextConfig;

import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

// Every page depends on the login cookie, so pages are rendered per request (no static caching).
const nextConfig: NextConfig = {
  cacheComponents: false,
  turbopack: { rules: { '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' } } },
  // The month-end PDFs read two font files at run time (src/lib/documents.ts): make sure they travel with the server when deployed.
  outputFileTracingIncludes: {
    '/month': ['./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf', './node_modules/dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'],
  },
};

// Local development only: Turbopack normally keeps the database driver (pg) outside the bundle and reaches it through a
// folder link in .next, and Windows on this PC refuses that link ("Access is denied"). Bundling pg needs no link.
// The deployed build (Netlify, Linux) is unchanged.
export default function config(phase: string): NextConfig {
  return phase === PHASE_DEVELOPMENT_SERVER ? { ...nextConfig, transpilePackages: ['pg'] } : nextConfig;
}

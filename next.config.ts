import type { NextConfig } from 'next';

// Every page depends on the login cookie, so pages are rendered per request (no static caching).
// Tailwind CSS goes through PostCSS (postcss.config.mjs), the same with both bundlers.
//
// `npm run dev` uses webpack (next dev --webpack), not Turbopack. On this PC Turbopack keeps some packages outside the
// bundle (pg, and rimraf, which the Excel export needs) and reaches them through folder links in .next/dev/node_modules;
// Windows refuses such a link in the OneDrive folder now and then ("failed to create junction point … Access is denied",
// 15 Nov and 27 Nov 2026) and every page then shows "An unexpected Turbopack error occurred". Webpack makes no such links.
// `npm run build` (and Netlify, on Linux) still uses Turbopack.
const nextConfig: NextConfig = {
  cacheComponents: false,
  // The month-end PDFs read two font files at run time (src/lib/documents.ts): make sure they travel with the server when deployed.
  outputFileTracingIncludes: {
    '/month': ['./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf', './node_modules/dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'],
  },
};

export default nextConfig;

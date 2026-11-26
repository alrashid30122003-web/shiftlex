// Tailwind CSS (src/app/globals.css: @import "tailwindcss") is built by its PostCSS plugin. Next.js runs PostCSS with
// both bundlers, so the styles are the same with webpack (npm run dev) and Turbopack (npm run build).
const config = {
  plugins: {
    '@tailwindcss/postcss': {},
  },
};

export default config;

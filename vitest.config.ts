import { defineConfig } from 'vitest/config';

// Plain Node test runner (does not load the Astro/Cloudflare Vite plugins).
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});

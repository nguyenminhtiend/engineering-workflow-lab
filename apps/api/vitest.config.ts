import { defineConfig } from 'vitest/config';

// Kept apart from vite.config.ts so tests do not load the Cloudflare plugin.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});

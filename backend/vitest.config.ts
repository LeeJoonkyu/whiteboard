import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    testTimeout: 10000,
  },
  resolve: {
    alias: {
      '@protocol': fileURLToPath(new URL('../shared/protocol', import.meta.url)),
    },
  },
});

/**
 * @fileoverview Runs the built Worker in workerd using Miniflare on real Node.
 * @module vitest.worker.config
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/workers/**/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});

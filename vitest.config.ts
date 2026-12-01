import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'src/**/*.test.ts', 'tests/core/p3-release-guards.test.ts'],
    environment: 'node',
  },
});

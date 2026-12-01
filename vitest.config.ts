import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'src/**/*.test.ts', 'tests/core/p3-release-guards.test.ts', 'tests/core/p6-100k-throughput.test.ts'],
    environment: 'node',
  },
});

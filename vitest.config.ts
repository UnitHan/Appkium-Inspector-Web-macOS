import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['packages/**/*.test.ts', 'packages/**/*.spec.ts', 'packages/**/*.contract.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['packages/core/src/**', 'packages/capture/src/**'],
      // 05/08 문서: 순수 모듈 라인 80%+ 권장
      thresholds: {
        lines: 80,
        branches: 80,
      },
      reporter: ['text', 'html'],
    },
  },
});

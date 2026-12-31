import { defineConfig } from 'vitest/config';

// Unit tests live next to the code and in tests/. Playwright runs e2e/.
export default defineConfig({
  test: { include: ['src/**/*.test.ts', 'packages/**/*.test.ts', 'tests/**/*.test.ts'] },
});

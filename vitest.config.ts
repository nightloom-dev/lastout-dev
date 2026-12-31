import { defineConfig } from 'vitest/config';

// Unit tests sit next to the code. Playwright runs e2e/.
export default defineConfig({
  test: { include: ['apps/**/*.test.{ts,tsx}', 'packages/**/*.test.ts', 'scripts/**/*.test.ts'], exclude: ['**/node_modules/**', '**/.next/**'] },
});

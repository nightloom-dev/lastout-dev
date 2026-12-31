import path from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // Workspace packages are consumed as TypeScript sources.
  transpilePackages: ['@lastout/core', '@lastout/vibed'],
  turbopack: { root: path.join(import.meta.dirname, '../..') },
};

export default config;

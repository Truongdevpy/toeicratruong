import { defineConfig } from 'vitest/config';

import { publicPhotoData } from './publicPhotoData.ts';

export default defineConfig({
  plugins: [publicPhotoData()],
  test: {
    testTimeout: 15000,
    pool: 'threads',
    maxWorkers: 2,
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    exclude: ['e2e/**', 'node_modules/**'],
  },
});

import { readFileSync } from 'node:fs';
import path from 'path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const appVersion = JSON.parse(readFileSync(path.join(__dirname, 'package.json'), 'utf-8')).version as string;

export default defineConfig({
  // @ts-ignore - типизация плагинов в vitest/config
  plugins: [react()],
  define: {
    __TODOLNIK_APP_VERSION__: JSON.stringify(appVersion),
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
});


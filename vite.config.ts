import { readFileSync } from 'node:fs';
import path from 'path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import serviceWorkerVersionPlugin from './vite-plugin-service-worker-version';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appVersion = JSON.parse(readFileSync(path.join(__dirname, 'package.json'), 'utf-8')).version as string;

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        port: 3000,
      },
      plugins: [
        react(),
        serviceWorkerVersionPlugin(),
      ],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        __TODOLNIK_APP_VERSION__: JSON.stringify(appVersion),
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      },
      build: {
        // Отключаем source maps для продакшена (уменьшает размер)
        sourcemap: false,
        // Минификация и оптимизация
        minify: 'esbuild',
        // Оптимизация размера чанков
        chunkSizeWarningLimit: 1000,
        // Оптимизация rollup
        rollupOptions: {
          output: {
            // Оптимизация имен файлов
            manualChunks: undefined,
            // Компактные имена файлов
            entryFileNames: 'assets/[name]-[hash].js',
            chunkFileNames: 'assets/[name]-[hash].js',
            assetFileNames: 'assets/[name]-[hash].[ext]'
          }
        }
      }
    };
});

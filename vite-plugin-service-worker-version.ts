import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import type { Plugin } from 'vite';

/**
 * Vite плагин для автоматического обновления версии в файлах
 * из package.json во время сборки
 */
export default function serviceWorkerVersionPlugin(): Plugin {
  return {
    name: 'auto-version-updater',
    buildStart() {
      try {
        // Читаем версию из package.json
        const packageJson = JSON.parse(
          readFileSync(join(process.cwd(), 'package.json'), 'utf-8')
        );
        const version = packageJson.version || '0.0.0';

        // Обновляем service-worker.js
        const swPath = join(process.cwd(), 'public', 'service-worker.js');
        let swContent = readFileSync(swPath, 'utf-8');

        // Заменяем версию в CACHE_NAME (todolnik-cache-vXX -> todolnik-cache-v{version})
        // Формат: 0.1.21 -> v0-1-21 (точки заменяем на дефисы)
        const cacheVersion = version.replace(/\./g, '-');
        swContent = swContent.replace(
          /(const CACHE_NAME = ['"]todolnik-cache-v)[^'"]*(['"])/,
          `$1${cacheVersion}$2`
        );

        // Заменяем версию в console.log (Version: vXX -> Version: v{version})
        swContent = swContent.replace(
          /(Version: v)[^'\n)]+/g,
          `$1${version}`
        );

        // Сохраняем обновлённый service-worker.js
        writeFileSync(swPath, swContent, 'utf-8');
        console.log(`✅ Service Worker version updated to v${version}`);

        // Обновляем ProfileScreen.tsx
        const profileScreenPath = join(process.cwd(), 'screens', 'ProfileScreen.tsx');
        let profileScreenContent = readFileSync(profileScreenPath, 'utf-8');

        // Заменяем версию в строке типа: todolnik v0.1.21
        profileScreenContent = profileScreenContent.replace(
          /(todolnik v)[\d.]+/,
          `$1${version}`
        );

        // Сохраняем обновлённый ProfileScreen.tsx
        writeFileSync(profileScreenPath, profileScreenContent, 'utf-8');
        console.log(`✅ ProfileScreen version updated to v${version}`);
      } catch (error) {
        console.warn('⚠️ Could not update version in files:', error);
      }
    },
  };
}


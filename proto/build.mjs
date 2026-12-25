/** Builds the clickable mock-up into one HTML file: the app's own screens over made-up tasks. Run: node proto/build.mjs <file> */
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const at = file => path.join(root, 'proto', file);
const swaps = [[/context\/AppContext$/, at('store.ts')], [/supabaseClient$/, at('supabase.ts')]];
const result = await build({
  root, configFile: false, logLevel: 'warn', publicDir: false,
  define: { __TODOLNIK_APP_VERSION__: '"mock-up"', 'process.env.NODE_ENV': '"production"' },
  plugins: [react(), {
    name: 'demo', enforce: 'pre',
    resolveId(id) { return swaps.find(([test]) => test.test(id))?.[1]; },
    transform(code, id) {
      if (id.includes('node_modules') || id.includes('/proto/') || !/\.tsx?$/.test(id)) return;
      const next = code.replace(/\bwindow\.location\b/g, 'demoLocation').replace(/\bwindow\.history\b/g, 'demoHistory').replace(/(?<![\w.])(window\.)?(localStorage|sessionStorage)\b(?!['":])/g, 'demoStorage');
      return next === code ? undefined : `import { demoLocation, demoHistory, demoStorage } from ${JSON.stringify(at('env.ts'))};\n${next}`;
    },
  }],
  build: { write: false, cssCodeSplit: false, rollupOptions: { input: at('main.tsx'), output: { format: 'iife', inlineDynamicImports: true } } },
});
const { output } = Array.isArray(result) ? result[0] : result;
const js = output.filter(item => item.type === 'chunk').map(item => item.code).join('\n').replace(/<\/script/gi, '<\\/script');
const css = output.filter(item => item.fileName.endsWith('.css')).map(item => item.source).join('\n');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const base = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n');
fs.writeFileSync(process.argv[2], `<!DOCTYPE html>
<html lang="ru" data-look="color" data-density="cozy">
<head>
<meta charset="utf-8">
<title>Todolnik: подсказка для одинаковых задач</title>
<meta name="claude:search" content="A clickable mock-up of a to-do app. While a new task or subtask is typed, finished ones with a similar name are offered to bring back. Buttons on top play four examples: the quick field, the full form, subtasks and a task that is not done yet.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto+Flex:wdth,wght@112..118,650..700&family=Roboto:wght@400;500;600;700&display=swap">
<style>${base}</style>
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script>document.documentElement.append(Object.assign(document.createElement('div'), { id: 'strip' }));</script>
<script>${js}</script>
</body>
</html>
`);

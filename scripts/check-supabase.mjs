#!/usr/bin/env node
/**
 * Check Supabase connection: URL reachable and anon key accepted.
 * Reads VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY from .env or .env.local.
 */
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

function loadEnv() {
  for (const name of ['.env.local', '.env']) {
    const path = resolve(root, name);
    if (!existsSync(path)) continue;
    const content = readFileSync(path, 'utf8');
    const env = {};
    for (const line of content.split('\n')) {
      const m = line.match(/^VITE_SUPABASE_(URL|ANON_KEY)=(.*)$/);
      if (m) env[m[1] === 'URL' ? 'url' : 'anonKey'] = m[2].replace(/^["']|["']$/g, '').trim();
    }
    if (env.url && env.anonKey) return env;
  }
  return null;
}

const env = loadEnv();
if (!env) {
  console.error('❌ Не найдены VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY в .env или .env.local');
  process.exit(1);
}

const url = env.url.replace(/\/$/, '');
const anonKey = env.anonKey;

console.log('Проверка доступа к Supabase...');
console.log('URL:', url);

try {
  const res = await fetch(`${url}/rest/v1/`, {
    method: 'HEAD',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
    },
  });
  if (res.ok || res.status === 404) {
    console.log('✅ Доступ к Supabase OK (REST API отвечает)');
    process.exit(0);
  }
  console.error('❌ Ошибка:', res.status, res.statusText);
  const text = await res.text();
  if (text) console.error(text.slice(0, 300));
  process.exit(1);
} catch (err) {
  console.error('❌ Ошибка сети:', err.message);
  process.exit(1);
}

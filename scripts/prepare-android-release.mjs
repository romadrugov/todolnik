import { readFileSync, writeFileSync } from 'node:fs';
const path = 'capacitor.config.json';
const config = JSON.parse(readFileSync(path, 'utf8'));
config.appId = 'com.todolnik.app';
config.appName = 'Todolnik';
writeFileSync(path, JSON.stringify(config, null, 2) + '\n');

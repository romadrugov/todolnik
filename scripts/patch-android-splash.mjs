// Adds the splash to the generated Android project. Runs after patch-android-system-bars.mjs, whose plugin tells
// the splash that the page is ready.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const java = 'android/app/src/main/java/com/todolnik/app';
copyFileSync('native/android/splash/TodolnikSplash.kt', `${java}/TodolnikSplash.kt`);

const file = `${java}/MainActivity.java`;
const source = readFileSync(file, 'utf8');
const marker = 'super.onCreate(savedInstanceState);';
if (!source.includes('TodolnikSplash.install(this);')) {
  if (!source.includes(marker)) throw new Error('Unexpected generated Android source: ' + file);
  writeFileSync(file, source.replace(marker, `TodolnikSplash.install(this);\n        ${marker}`));
}
console.log('Splash installed');

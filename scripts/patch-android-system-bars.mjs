// Adds the system bars plugin to the generated Android project. Runs after patch-android-health-connect.mjs,
// which sets Kotlin up and writes the onCreate that registers plugins.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const java = 'android/app/src/main/java/com/todolnik/app';
const name = 'TodolnikSystemBarsPlugin';
copyFileSync(`native/android/system-bars/${name}.kt`, `${java}/${name}.kt`);

const file = `${java}/MainActivity.java`;
const source = readFileSync(file, 'utf8');
const marker = 'super.onCreate(savedInstanceState);';
if (!source.includes(`registerPlugin(${name}.class)`)) {
  if (!source.includes(marker)) throw new Error('Unexpected generated Android source: ' + file);
  writeFileSync(file, source.replace(marker, `registerPlugin(${name}.class);\n        ${marker}`));
}
console.log('System bars plugin registered');

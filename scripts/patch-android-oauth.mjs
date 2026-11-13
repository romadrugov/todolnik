/**
 * Idempotent Android manifest patch for the GitHub Actions bootstrap build.
 * Only applies to generated android/ sources; no web UI files are modified.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const file = 'android/app/src/main/AndroidManifest.xml';
const source = readFileSync(file, 'utf8');
const marker = '</activity>';
const scheme = 'todolnik-dev';
if (!source.includes(marker)) {
  throw new Error('Cannot find an Android Activity to register OAuth callback');
}
if (source.includes('android:scheme="' + scheme + '"')) {
  console.log('Android OAuth intent filter already configured');
  process.exit(0);
}

const intentFilter = [
  '            <!-- Supabase Google OAuth PKCE callback for dev build -->',
  '            <intent-filter>',
  '                <action android:name="android.intent.action.VIEW" />',
  '                <category android:name="android.intent.category.DEFAULT" />',
  '                <category android:name="android.intent.category.BROWSABLE" />',
  '                <data android:scheme="todolnik-dev" android:host="auth" android:pathPrefix="/callback" />',
  '            </intent-filter>',
  '        ',
].join('\n');

const patched = source.replace(marker, intentFilter + marker);
writeFileSync(file, patched);
console.log('Added todolnik-dev://auth/callback intent filter');

/**
 * Idempotent Android manifest patch for the GitHub Actions bootstrap build.
 * Only applies to generated android/ sources; no web UI files are modified.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const file = 'android/app/src/main/AndroidManifest.xml';
const source = readFileSync(file, 'utf8');
const marker = '</activity>';
const scheme = process.env.VITE_ANDROID_OAUTH_SCHEME || 'todolnik-dev';
if (!['todolnik-dev', 'todolnik'].includes(scheme)) throw new Error('Unexpected OAuth scheme');
if (!source.includes(marker)) {
  throw new Error('Cannot find an Android Activity to register OAuth callback');
}
if (source.includes('android:scheme="' + scheme + '"')) {
  console.log('Android OAuth intent filter already configured');
  process.exit(0);
}

const intentFilter = [
  '            <!-- Supabase Google OAuth PKCE callback -->',
  '            <intent-filter>',
  '                <action android:name="android.intent.action.VIEW" />',
  '                <category android:name="android.intent.category.DEFAULT" />',
  '                <category android:name="android.intent.category.BROWSABLE" />',
  `                <data android:scheme="${scheme}" android:host="auth" android:path="/callback" />`,
  '            </intent-filter>',
  '        ',
].join('\n');

const patched = source.replace(marker, intentFilter + marker);
writeFileSync(file, patched);
console.log(`Added ${scheme}://auth/callback intent filter`);

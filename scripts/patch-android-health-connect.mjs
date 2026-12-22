// Applies the tracked native bridge to Capacitor's generated Android project.
// No generated android/ files, signing credentials, or health data are committed.
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';

const root = 'android';
const app = path.join(root, 'app');
const java = path.join(app, 'src/main/java/com/todolnik/app');
const sourceDir = 'native/android/health-connect';
mkdirSync(java, { recursive: true });
for (const name of readdirSync(sourceDir).filter(n => n.endsWith('.kt'))) {
  copyFileSync(path.join(sourceDir, name), path.join(java, name));
}

function patch(file, marker, match, replacement) {
  const source = readFileSync(file, 'utf8');
  if (source.includes(marker)) return;
  if (!match.test(source)) throw new Error('Unexpected generated Android source: ' + file);
  writeFileSync(file, source.replace(match, replacement));
}
// Health Connect SDK requires minSdk 26; Android 8 itself will show unavailable.
const variables = path.join(root, 'variables.gradle');
const versions = readFileSync(variables, 'utf8');
if (!/minSdkVersion\s*=\s*\d+/.test(versions)) throw new Error('Missing minSdkVersion');
writeFileSync(variables, versions.replace(/minSdkVersion\s*=\s*(\d+)/, (_, value) => 'minSdkVersion = ' + Math.max(26, Number(value))));
patch(path.join(root, 'build.gradle'), 'org.jetbrains.kotlin:kotlin-gradle-plugin', /classpath ['"]com\.android\.tools\.build:gradle:[^'"]+['"]/, '$&\n        classpath "org.jetbrains.kotlin:kotlin-gradle-plugin:2.2.21"');
patch(path.join(app, 'build.gradle'), 'org.jetbrains.kotlin.android', /apply plugin: ['"]com\.android\.application['"]/, '$&\napply plugin: "org.jetbrains.kotlin.android"\n\nkotlin { jvmToolchain(21) }');
patch(path.join(app, 'build.gradle'), 'androidx.health.connect:connect-client', /dependencies\s*\{/, '$&\n    implementation "androidx.health.connect:connect-client:1.1.0"\n    implementation "org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2"');
patch(path.join(java, 'MainActivity.java'), 'registerPlugin(TodolnikHealthConnectPlugin.class)', /public class MainActivity extends BridgeActivity\s*\{\s*\}/,
  'public class MainActivity extends BridgeActivity {\n    @Override public void onCreate(android.os.Bundle savedInstanceState) {\n        registerPlugin(TodolnikHealthConnectPlugin.class);\n        super.onCreate(savedInstanceState);\n    }\n}');
const manifest = path.join(app, 'src/main/AndroidManifest.xml');
patch(manifest, 'android.permission.health.READ_STEPS', /<application\b/,
  '<uses-permission android:name="android.permission.health.READ_STEPS" />\n    <queries>\n        <package android:name="com.google.android.apps.healthdata" />\n    </queries>\n    <application');
patch(manifest, 'android.permission.health.READ_DISTANCE', /<uses-permission android:name="android.permission.health.READ_STEPS" \/>/,
  '$&\n    <uses-permission android:name="android.permission.health.READ_DISTANCE" />');
patch(manifest, 'android.permission.health.WRITE_HYDRATION', /<uses-permission android:name="android.permission.health.READ_STEPS" \/>/,
  '$&\n    <uses-permission android:name="android.permission.health.WRITE_HYDRATION" />');
patch(manifest, 'HealthConnectRationaleActivity', /<\/application>/, `    <activity android:name=".HealthConnectPermissionActivity" android:exported="false" />
        <activity android:name=".HealthConnectRationaleActivity" android:exported="true">
            <intent-filter>
                <action android:name="androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" />
            </intent-filter>
        </activity>
        <activity-alias android:name=".ViewPermissionUsageActivity" android:exported="true"
            android:targetActivity=".HealthConnectRationaleActivity"
            android:permission="android.permission.START_VIEW_PERMISSION_USAGE">
            <intent-filter>
                <action android:name="android.intent.action.VIEW_PERMISSION_USAGE" />
                <category android:name="android.intent.category.HEALTH_PERMISSIONS" />
            </intent-filter>
        </activity-alias>
    </application>`);
console.log('Health Connect bridge registered (steps, distance, hydration)');

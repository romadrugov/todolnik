// Adds the reminders to the generated Android project. Runs after patch-android-splash.mjs.
import { copyFileSync, cpSync, readFileSync, writeFileSync } from 'node:fs';

const main = 'android/app/src/main';
const java = `${main}/java/com/todolnik/app`;
copyFileSync('native/android/reminders/TodolnikReminders.kt', `${java}/TodolnikReminders.kt`);
cpSync('native/android/reminders/res', `${main}/res`, { recursive: true });

function patch(file, done, marker, addition) {
  const source = readFileSync(file, 'utf8');
  if (source.includes(done)) return;
  if (!source.includes(marker)) throw new Error('Unexpected generated Android source: ' + file);
  writeFileSync(file, source.replace(marker, addition));
}
patch(`${java}/MainActivity.java`, 'TodolnikRemindersPlugin', 'super.onCreate(savedInstanceState);',
  'registerPlugin(TodolnikRemindersPlugin.class);\n        super.onCreate(savedInstanceState);');

const manifest = `${main}/AndroidManifest.xml`;
// To the minute: a reminder a quarter of an hour late is of no use. Google Play wants a declaration for USE_EXACT_ALARM.
patch(manifest, 'POST_NOTIFICATIONS', '<application', `<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />
    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" android:maxSdkVersion="32" />
    <uses-permission android:name="android.permission.USE_EXACT_ALARM" />
    <application`);
patch(manifest, 'TodolnikRemindersReceiver', '</application>', `    <receiver android:name=".TodolnikRemindersReceiver" android:exported="false">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
            </intent-filter>
        </receiver>
    </application>`);
console.log('Reminders registered');

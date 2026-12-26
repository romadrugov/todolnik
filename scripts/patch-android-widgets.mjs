// Adds the home screen widgets to the generated Android project. Runs after patch-android-reminders.mjs and patch-android-health-connect.mjs.
import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const from = 'native/android/widgets';
const main = 'android/app/src/main';
const java = `${main}/java/com/todolnik/app`;
readdirSync(from).filter(name => name.endsWith('.kt')).forEach(name => copyFileSync(`${from}/${name}`, `${java}/${name}`));
cpSync(`${from}/res`, `${main}/res`, { recursive: true });

// The colors and the way of a challenge are those of the page.
const css = readFileSync('components/feed/generated.css', 'utf8');
const ROLES = ['card', 'item', 'on', 'muted', 'accent', 'on-accent', 'track'];
const tones = {};
for (const [, dark, name, body] of css.matchAll(/^(\.dark )?\.tone-(\w+)\{([^}]*)\}/gm)) {
  const colors = ROLES.map(role => body.match(new RegExp(`--tone-${role}:(#[0-9a-f]{6})`))?.[1]);
  if (colors.includes(undefined)) throw new Error('Unexpected tone: ' + name);
  (tones[name] ??= {})[dark ? 'dark' : 'light'] = colors;
}
if (Object.keys(tones).length < 10 || Object.values(tones).some(tone => !tone.light || !tone.dark)) throw new Error('Tones are missing in generated.css');
const { source: _source, seeds, ...accents } = JSON.parse(readFileSync('theme/accents.json', 'utf8'));
if (!Object.keys(seeds).every(name => accents[name]?.light && accents[name].dark)) throw new Error('Unexpected theme/accents.json');
const way = readFileSync('components/feed/HabitParts.tsx', 'utf8').match(/const PATH = '([ML\d. ]+)'/)?.[1];
if (!way) throw new Error('The way of a challenge is missing in HabitParts.tsx');
mkdirSync(`${main}/assets`, { recursive: true });
writeFileSync(`${main}/assets/widgets.json`, JSON.stringify({ tones, accents, way }));

function patch(file, done, marker, addition) {
  const source = readFileSync(file, 'utf8');
  if (source.includes(done)) return;
  if (!source.includes(marker)) throw new Error('Unexpected generated Android source: ' + file);
  writeFileSync(file, source.replace(marker, addition));
}
patch(`${java}/MainActivity.java`, 'TodolnikWidgetsPlugin', 'super.onCreate(savedInstanceState);',
  'registerPlugin(TodolnikWidgetsPlugin.class);\n        super.onCreate(savedInstanceState);');

// For the steps in a widget while the app is closed. Asked for only when somebody puts that widget on the home screen.
patch(`${main}/AndroidManifest.xml`, 'READ_HEALTH_DATA_IN_BACKGROUND', '<application',
  '<uses-permission android:name="android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND" />\n    <application');
const provider = name => `    <receiver android:name=".Widget${name}Provider" android:exported="false" android:label="@string/widget_${name.toLowerCase()}">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_${name.toLowerCase()}" />
        </receiver>
    `;
patch(`${main}/AndroidManifest.xml`, 'TodolnikWidgetsReceiver', '</application>', `${['Day', 'Time', 'Habit', 'Snake', 'Walk'].map(provider).join('')}    <receiver android:name=".TodolnikWidgetsReceiver" android:exported="false">
            <intent-filter>
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
            </intent-filter>
        </receiver>
        <service android:name=".WidgetListService" android:exported="false" android:permission="android.permission.BIND_REMOTEVIEWS" />
        <activity android:name=".WidgetTapActivity" android:exported="false" android:theme="@android:style/Theme.NoDisplay"
            android:taskAffinity="" android:excludeFromRecents="true" android:noHistory="true" />
        <activity android:name=".WidgetHabitActivity" android:exported="true" android:theme="@android:style/Theme.Material.Light.NoActionBar"
            android:taskAffinity="" android:excludeFromRecents="true">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_CONFIGURE" />
            </intent-filter>
        </activity>
    </application>`);
console.log('Widgets registered');

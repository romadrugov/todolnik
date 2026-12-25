// Gives the generated Android project the Todolnik icon and splash. The pictures come from generate-android-brand.mjs.
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const res = 'android/app/src/main/res';
// The pictures of the Capacitor template. Bitmaps of the icon are for Android 7 and older, which the app does not support.
for (const dir of readdirSync(res)) {
  if (/^mipmap-/.test(dir)) rmSync(path.join(res, dir), { recursive: true });
  else if (/^drawable/.test(dir)) for (const file of readdirSync(path.join(res, dir))) {
    if (/^(splash\.png|ic_launcher_\w+\.xml)$/.test(file)) rmSync(path.join(res, dir, file));
  }
}
rmSync(path.join(res, 'values/ic_launcher_background.xml'), { force: true });
cpSync('native/android/branding/res', res, { recursive: true });

const styles = path.join(res, 'values/styles.xml');
const source = readFileSync(styles, 'utf8');
const launch = /(<style name="AppTheme\.NoActionBarLaunch" parent="Theme\.SplashScreen">)[\s\S]*?(<\/style>)/;
if (!launch.test(source)) throw new Error('Missing launch theme in the generated Capacitor project');
writeFileSync(styles, source.replace(launch, `$1
        <item name="windowSplashScreenBackground">@color/splash_background</item>
        <item name="windowSplashScreenAnimatedIcon">@drawable/splash_logo</item>
        <item name="windowSplashScreenAnimationDuration">1000</item>
        <item name="android:windowSplashScreenBehavior">icon_preferred</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
    $2`));
console.log('Launcher icon and splash are in place');

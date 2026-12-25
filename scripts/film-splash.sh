#!/usr/bin/env bash
set -x
mkdir -p shots
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
APP=com.todolnik.app
start() { adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n $APP/.MainActivity; }
start; sleep 15; adb shell am force-stop $APP; sleep 2
for mode in no yes; do
  adb shell cmd uimode night $mode; sleep 4
  adb shell input keyevent HOME; sleep 2
  adb shell screenrecord --time-limit 14 /sdcard/$mode.mp4 & sleep 2
  start > shots/start-$mode.txt; wait; sleep 1
  adb pull /sdcard/$mode.mp4 shots/$mode.mp4
  ffmpeg -v error -y -i shots/$mode.mp4 -vf "fps=10,scale=216:-1,tile=20x7" -frames:v 1 shots/$mode.png
  adb exec-out screencap -p > shots/end-$mode.png
  adb shell am force-stop $APP
done
adb shell cmd uimode night no
adb shell input keyevent HOME; sleep 2; adb shell input swipe 500 1900 500 300 300; sleep 3
adb exec-out screencap -p > shots/drawer.png
adb logcat -d | grep -iE "todolnik|AndroidRuntime|VectorDrawable|SplashScreen" | tail -200 > shots/log.txt
true

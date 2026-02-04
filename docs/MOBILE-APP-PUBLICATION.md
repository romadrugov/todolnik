# План публикации Todolnik в Google Play и App Store

## 📱 Текущее состояние приложения

### ✅ Что уже готово:
- **PWA настройки**: manifest.json, service worker
- **Мобильная оптимизация**: touch events, viewport, safe area insets
- **Офлайн функциональность**: IndexedDB, кэширование
- **Уведомления**: Service Worker с поддержкой Web Alarms API
- **Адаптивный дизайн**: Material You 3, поддержка темной темы
- **Аутентификация**: Supabase OAuth (Google)

### ⚠️ Что нужно добавить для нативных приложений:
- Обертка PWA в нативное приложение (Capacitor)
- Нативные плагины для уведомлений
- Нативные плагины для файловой системы
- Иконки и splash screens для обеих платформ
- Настройка подписей приложений
- Подготовка метаданных для сторов

---

## 🎯 Выбор технологии: Capacitor

**Рекомендация: Использовать Capacitor 6.x**

### Почему Capacitor:
- ✅ Минимальные изменения в коде (просто обертка PWA)
- ✅ Поддержка нативных плагинов (уведомления, файлы, камера)
- ✅ Единая кодовая база для iOS и Android
- ✅ Активная поддержка и обновления
- ✅ Простая интеграция с существующим Vite проектом

### Альтернативы (не рекомендуются):
- **Cordova**: Устаревшая технология
- **React Native**: Требует полной переписи
- **NativeScript**: Меньше поддержки

---

## 📋 Пошаговый план публикации

### Этап 1: Подготовка проекта (1-2 дня)

#### 1.1 Установка Capacitor

```bash
# Установка Capacitor CLI
npm install -g @capacitor/cli

# Установка Capacitor в проект
npm install @capacitor/core @capacitor/cli
npm install @capacitor/ios @capacitor/android

# Инициализация Capacitor
npx cap init
# Package ID: com.todolnik.app (или ваш домен)
# App Name: todolnik
# Web Dir: dist
```

#### 1.2 Настройка конфигурации

**`capacitor.config.ts`** (создать в корне проекта):

```typescript
import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.todolnik.app',
  appName: 'todolnik',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
    // Для разработки можно использовать:
    // url: 'http://localhost:3000',
    // cleartext: true
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      launchAutoHide: true,
      backgroundColor: '#FFFBFE',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      iosSpinnerStyle: 'small',
      spinnerColor: '#6750A4',
      splashFullScreen: true,
      splashImmersive: true,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
```

#### 1.3 Обновление package.json

Добавить скрипты:

```json
{
  "scripts": {
    "build": "vite build",
    "cap:add:ios": "npx cap add ios",
    "cap:add:android": "npx cap add android",
    "cap:sync": "npx cap sync",
    "cap:open:ios": "npx cap open ios",
    "cap:open:android": "npx cap open android",
    "cap:copy": "npx cap copy",
    "build:ios": "npm run build && npx cap sync ios",
    "build:android": "npm run build && npx cap sync android"
  }
}
```

#### 1.4 Обновление vite.config.ts

Добавить базовый путь для Capacitor:

```typescript
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    base: './', // Важно для Capacitor
    // ... остальная конфигурация
  };
});
```

---

### Этап 2: Настройка Android (2-3 дня)

#### 2.1 Добавление Android платформы

```bash
npm run build
npx cap add android
npx cap sync android
```

#### 2.2 Создание иконок и splash screens

**Требуемые размеры иконок:**
- `mipmap-mdpi`: 48x48
- `mipmap-hdpi`: 72x72
- `mipmap-xhdpi`: 96x96
- `mipmap-xxhdpi`: 144x144
- `mipmap-xxxhdpi`: 192x192

**Требуемые размеры splash screens:**
- `drawable-mdpi`: 320x480
- `drawable-hdpi`: 480x800
- `drawable-xhdpi`: 720x1280
- `drawable-xxhdpi`: 1080x1920
- `drawable-xxxhdpi`: 1440x2560

**Инструменты для генерации:**
- [Capacitor Assets](https://github.com/ionic-team/capacitor-assets)
- [App Icon Generator](https://www.appicon.co/)
- [Splash Screen Generator](https://www.favicon-generator.org/)

```bash
# Установка Capacitor Assets
npm install -g @capacitor/assets

# Генерация иконок и splash screens
npx @capacitor/assets generate --iconBackgroundColor '#6750A4' --iconBackgroundColorDark '#1C1B1F' --splashBackgroundColor '#FFFBFE' --splashBackgroundColorDark '#1C1B1F'
```

#### 2.3 Настройка AndroidManifest.xml

**`android/app/src/main/AndroidManifest.xml`**:

```xml
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.VIBRATE" />
    <uses-permission android:name="android.permission.USE_FULL_SCREEN_INTENT" />
    
    <application
        android:usesCleartextTraffic="false"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:label="@string/app_name"
        android:allowBackup="true"
        android:supportsRtl="true">
        
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTask"
            android:theme="@style/AppTheme"
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|colorMode"
            android:windowSoftInputMode="adjustResize">
            
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            
            <!-- Deep linking -->
            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="todolnik.app" />
            </intent-filter>
        </activity>
    </application>
</manifest>
```

#### 2.4 Настройка build.gradle

**`android/app/build.gradle`**:

```gradle
android {
    compileSdkVersion 34
    
    defaultConfig {
        applicationId "com.todolnik.app"
        minSdkVersion 23 // Android 6.0+
        targetSdkVersion 34
        versionCode 1
        versionName "0.3.35"
    }
    
    buildTypes {
        release {
            minifyEnabled true
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
            signingConfig signingConfigs.release
        }
    }
}

dependencies {
    implementation project(':capacitor-android')
    // Другие зависимости
}
```

#### 2.5 Настройка подписи приложения

**Создание keystore:**

```bash
keytool -genkey -v -keystore todolnik-release-key.jks -keyalg RSA -keysize 2048 -validity 10000 -alias todolnik
```

**Создание `android/keystore.properties`:**

```properties
storePassword=your-store-password
keyPassword=your-key-password
keyAlias=todolnik
storeFile=../todolnik-release-key.jks
```

**Обновление `android/app/build.gradle`:**

```gradle
def keystorePropertiesFile = rootProject.file("keystore.properties")
def keystoreProperties = new Properties()
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
}

android {
    signingConfigs {
        release {
            if (keystorePropertiesFile.exists()) {
                keyAlias keystoreProperties['keyAlias']
                keyPassword keystoreProperties['keyPassword']
                storeFile file(keystoreProperties['storeFile'])
                storePassword keystoreProperties['storePassword']
            }
        }
    }
}
```

#### 2.6 Установка необходимых плагинов

```bash
npm install @capacitor/push-notifications
npm install @capacitor/filesystem
npm install @capacitor/app
npm install @capacitor/status-bar
npm install @capacitor/splash-screen
npm install @capacitor/keyboard
npm install @capacitor/haptics

npx cap sync android
```

#### 2.7 Тестирование на устройстве

```bash
# Открыть Android Studio
npx cap open android

# Или собрать APK для тестирования
cd android
./gradlew assembleDebug
```

---

### Этап 3: Настройка iOS (2-3 дня)

#### 3.1 Добавление iOS платформы

**Требования:**
- macOS с установленным Xcode
- Apple Developer Account ($99/год)

```bash
npm run build
npx cap add ios
npx cap sync ios
```

#### 3.2 Создание иконок и splash screens

**Требуемые размеры иконок:**
- 20x20, 29x29, 40x40, 60x60, 76x76, 83.5x83.5, 1024x1024

**Использовать Capacitor Assets:**

```bash
npx @capacitor/assets generate --iconBackgroundColor '#6750A4' --iconBackgroundColorDark '#1C1B1F' --splashBackgroundColor '#FFFBFE' --splashBackgroundColorDark '#1C1B1F'
```

#### 3.3 Настройка Info.plist

**`ios/App/App/Info.plist`**:

```xml
<key>CFBundleDisplayName</key>
<string>todolnik</string>
<key>CFBundleIdentifier</key>
<string>com.todolnik.app</string>
<key>CFBundleVersion</key>
<string>1</string>
<key>CFBundleShortVersionString</key>
<string>0.3.35</string>

<!-- Permissions -->
<key>NSPhotoLibraryUsageDescription</key>
<string>We need access to your photo library to attach images to tasks.</string>
<key>NSCameraUsageDescription</key>
<string>We need access to your camera to take photos for tasks.</string>
<key>NSUserNotificationsUsageDescription</key>
<string>We need permission to send you task reminders.</string>

<!-- URL Schemes -->
<key>CFBundleURLTypes</key>
<array>
    <dict>
        <key>CFBundleURLSchemes</key>
        <array>
            <string>todolnik</string>
        </array>
    </dict>
</array>

<!-- Deep Linking -->
<key>CFBundleURLTypes</key>
<array>
    <dict>
        <key>CFBundleURLSchemes</key>
        <array>
            <string>https</string>
        </array>
        <key>CFBundleURLName</key>
        <string>com.todolnik.app</string>
    </dict>
</array>
```

#### 3.4 Настройка AppDelegate.swift

**`ios/App/App/AppDelegate.swift`**:

```swift
import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        return true
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }
}
```

#### 3.5 Настройка подписи в Xcode

1. Открыть проект в Xcode: `npx cap open ios`
2. Выбрать проект в навигаторе
3. Перейти в "Signing & Capabilities"
4. Выбрать Team (Apple Developer Account)
5. Убедиться, что Bundle Identifier: `com.todolnik.app`

#### 3.6 Установка плагинов

```bash
npm install @capacitor/push-notifications
npm install @capacitor/filesystem
npm install @capacitor/app
npm install @capacitor/status-bar
npm install @capacitor/splash-screen
npm install @capacitor/keyboard
npm install @capacitor/haptics

npx cap sync ios
```

#### 3.7 Тестирование на симуляторе/устройстве

```bash
# Открыть Xcode
npx cap open ios

# Или собрать через CLI
xcodebuild -workspace App.xcworkspace -scheme App -configuration Debug -destination 'platform=iOS Simulator,name=iPhone 15'
```

---

### Этап 4: Адаптация кода для нативных приложений (3-5 дней)

#### 4.1 Обновление уведомлений

**Создать `utils/nativeNotifications.ts`:**

```typescript
import { PushNotifications } from '@capacitor/push-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';

export const isNative = () => {
  return !!(window as any).Capacitor?.isNativePlatform();
};

export const requestNotificationPermission = async () => {
  if (!isNative()) {
    // Web API
    if ('Notification' in window) {
      return await Notification.requestPermission();
    }
    return 'denied';
  }

  // Native API
  const result = await PushNotifications.requestPermissions();
  return result.receive;
};

export const scheduleNotification = async (data: {
  taskId: string;
  taskTitle: string;
  dueDate: string;
  scheduledFor: string;
  listName?: string;
}) => {
  if (!isNative()) {
    // Использовать существующий Service Worker код
    return;
  }

  const scheduledTime = new Date(data.scheduledFor).getTime();
  const now = Date.now();
  const delay = scheduledTime - now;

  if (delay > 0) {
    await LocalNotifications.schedule({
      notifications: [
        {
          title: data.taskTitle,
          body: data.listName 
            ? `Don't forget to complete this task from «${data.listName}»`
            : "Don't forget to complete this task",
          id: parseInt(data.taskId.replace(/\D/g, '').slice(-9)) || Math.floor(Math.random() * 1000000),
          schedule: { at: new Date(scheduledTime) },
          sound: 'default',
          attachments: undefined,
          actionTypeId: '',
          extra: {
            taskId: data.taskId,
            dueDate: data.dueDate,
            type: 'task-reminder',
          },
        },
      ],
    });
  }
};
```

#### 4.2 Обновление AppContext для нативных уведомлений

**В `context/AppContext.tsx`:**

```typescript
import { isNative, requestNotificationPermission, scheduleNotification } from '../utils/nativeNotifications';

// В функции setupData или при создании задачи:
if (isNative()) {
  // Использовать нативные уведомления
  await scheduleNotification({
    taskId: task.id,
    taskTitle: task.title,
    dueDate: task.dueDate,
    scheduledFor: reminderTime,
    listName: list?.name,
  });
} else {
  // Использовать Service Worker уведомления
  // Существующий код
}
```

#### 4.3 Обработка deep links

**Создать `utils/deepLinks.ts`:**

```typescript
import { App } from '@capacitor/app';

export const setupDeepLinks = (navigateTo: (view: string) => void) => {
  if (!isNative()) {
    return;
  }

  App.addListener('appUrlOpen', (data: { url: string }) => {
    const url = new URL(data.url);
    
    // Обработка OAuth callback
    if (url.hash.includes('access_token')) {
      // Supabase обработает автоматически
      return;
    }
    
    // Обработка других deep links
    if (url.pathname === '/tasks') {
      navigateTo('tasks');
    } else if (url.pathname === '/habits') {
      navigateTo('habits');
    }
  });
};
```

#### 4.4 Обновление OAuth для нативных приложений

**В `supabaseClient.ts` или `context/hooks/useAuth.ts`:**

```typescript
import { Browser } from '@capacitor/browser';

export const signInWithGoogle = async () => {
  if (isNative()) {
    // Использовать Capacitor Browser для OAuth
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: 'com.todolnik.app://oauth-callback',
      },
    });
    
    if (data?.url) {
      await Browser.open({ url: data.url });
    }
  } else {
    // Существующий код для веб
  }
};
```

#### 4.5 Обновление работы с файлами

**Создать `utils/fileSystem.ts`:**

```typescript
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';

export const saveFile = async (filename: string, data: string) => {
  if (!isNative()) {
    // Web API
    const blob = new Blob([data], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  // Native API
  await Filesystem.writeFile({
    path: filename,
    data: data,
    directory: Directory.Documents,
    encoding: Encoding.UTF8,
  });
};
```

---

### Этап 5: Подготовка к публикации в Google Play (2-3 дня)

#### 5.1 Создание Google Play Console аккаунта

1. Перейти на [Google Play Console](https://play.google.com/console)
2. Зарегистрироваться ($25 единоразовый платеж)
3. Создать приложение

#### 5.2 Подготовка метаданных

**Название приложения:** todolnik

**Краткое описание (80 символов):**
```
Modern to-do list app with habits tracking, offline support, and beautiful design.
```

**Полное описание (4000 символов):**
```
Todolnik is a modern, intuitive to-do list application designed to help you organize your tasks and build better habits.

✨ Key Features:
• Smart Task Management: Create tasks with due dates, priorities, subtasks, and image attachments
• Habit Tracking: Build good habits and break bad ones with daily tracking, streaks, and challenges
• Offline First: Works perfectly without internet. Your data is stored locally and syncs when online
• Beautiful Design: Material You 3 design with dark mode support
• Rich Notifications: Get reminders for your tasks with smart notifications
• Privacy First: Your data is stored locally with end-to-end encryption principles

🎯 Perfect for:
• Daily task management
• Building and breaking habits
• Personal productivity
• Goal tracking

📱 Install as PWA or download from Google Play Store
```

**Графические материалы:**
- **Иконка приложения:** 512x512 PNG
- **Feature Graphic:** 1024x500 PNG
- **Скриншоты:** Минимум 2, максимум 8
  - Телефон: 16:9 или 9:16, минимум 320px, максимум 3840px
  - Планшет: 16:9 или 9:16
- **Промо видео (опционально):** YouTube ссылка

#### 5.3 Категории и теги

- **Категория:** Productivity
- **Теги:** todo, tasks, habits, productivity, organizer, planner

#### 5.4 Контентный рейтинг

Заполнить анкету:
- Нет насилия
- Нет сексуального контента
- Нет наркотиков
- Нет азартных игр
- Возрастной рейтинг: Everyone

#### 5.5 Privacy Policy

**Создать `docs/PRIVACY-POLICY.md`:**

```markdown
# Privacy Policy for Todolnik

Last updated: [Date]

## Data Collection
Todolnik stores your data locally on your device. We use Supabase for authentication and cloud sync (optional).

## Data We Collect
- Task data (stored locally)
- Habit data (stored locally)
- Authentication tokens (via Supabase)

## How We Use Your Data
- To provide app functionality
- To sync data across your devices (if enabled)

## Data Sharing
We do not share your data with third parties.

## Contact
[Your email]
```

Опубликовать на сайте и указать URL в Google Play Console.

#### 5.6 Сборка релизной версии

```bash
# Собрать приложение
npm run build
npx cap sync android

# Открыть Android Studio
npx cap open android

# В Android Studio:
# 1. Build > Generate Signed Bundle / APK
# 2. Выбрать Android App Bundle (.aab)
# 3. Выбрать keystore
# 4. Собрать релиз
```

#### 5.7 Загрузка в Google Play Console

1. Создать релиз в разделе "Production" или "Internal testing"
2. Загрузить .aab файл
3. Заполнить Release notes
4. Отправить на проверку

**Время проверки:** 1-7 дней

---

### Этап 6: Подготовка к публикации в App Store (3-5 дней)

#### 6.1 Создание Apple Developer аккаунта

1. Перейти на [Apple Developer](https://developer.apple.com)
2. Зарегистрироваться ($99/год)
3. Подтвердить email и оплатить

#### 6.2 Создание App ID и сертификатов

1. В [Apple Developer Portal](https://developer.apple.com/account)
2. Certificates, Identifiers & Profiles
3. Создать App ID: `com.todolnik.app`
4. Создать Distribution Certificate
5. Создать Provisioning Profile

#### 6.3 Подготовка метаданных

**Название приложения:** todolnik (30 символов)

**Подзаголовок (30 символов):**
```
Tasks & Habits Tracker
```

**Описание (4000 символов):**
```
Todolnik is a modern, intuitive to-do list application designed to help you organize your tasks and build better habits.

✨ Key Features:
• Smart Task Management: Create tasks with due dates, priorities, subtasks, and image attachments
• Habit Tracking: Build good habits and break bad ones with daily tracking, streaks, and challenges
• Offline First: Works perfectly without internet. Your data is stored locally and syncs when online
• Beautiful Design: Material You 3 design with dark mode support
• Rich Notifications: Get reminders for your tasks with smart notifications
• Privacy First: Your data is stored locally with end-to-end encryption principles

🎯 Perfect for:
• Daily task management
• Building and breaking habits
• Personal productivity
• Goal tracking

📱 Install as PWA or download from App Store
```

**Ключевые слова (100 символов):**
```
todo,tasks,habits,productivity,organizer,planner,tracker,goals,reminders
```

**Категории:**
- Primary: Productivity
- Secondary: Lifestyle

**Графические материалы:**
- **Иконка приложения:** 1024x1024 PNG
- **Скриншоты:**
  - iPhone 6.7": 1290x2796 (минимум 1, максимум 10)
  - iPhone 6.5": 1242x2688
  - iPhone 5.5": 1242x2208
  - iPad Pro 12.9": 2048x2732
- **Промо изображение (опционально):** 1242x2208

#### 6.4 Privacy Policy

Та же Privacy Policy, что и для Google Play. Опубликовать на сайте.

#### 6.5 App Privacy Details

В App Store Connect заполнить:
- Какие данные собираются
- Как используются данные
- С кем делятся данные

#### 6.6 Сборка и загрузка

```bash
# Собрать приложение
npm run build
npx cap sync ios

# Открыть Xcode
npx cap open ios

# В Xcode:
# 1. Product > Archive
# 2. Distribute App
# 3. App Store Connect
# 4. Upload
```

**Альтернатива через CLI:**

```bash
# Установить fastlane (опционально)
gem install fastlane

# Или использовать Xcode напрямую
```

#### 6.7 Загрузка в App Store Connect

1. Создать приложение в [App Store Connect](https://appstoreconnect.apple.com)
2. Заполнить всю информацию
3. Загрузить билд через Xcode или Transporter
4. Выбрать билд для Review
5. Отправить на проверку

**Время проверки:** 1-7 дней (обычно 24-48 часов)

---

## 🔧 Дополнительные настройки

### Настройка Status Bar

**В `App.tsx`:**

```typescript
import { StatusBar, Style } from '@capacitor/status-bar';
import { useEffect } from 'react';

useEffect(() => {
  if (isNative()) {
    StatusBar.setStyle({ style: Style.Dark });
    StatusBar.setBackgroundColor({ color: '#FFFBFE' });
  }
}, []);
```

### Настройка Keyboard

**В `App.tsx`:**

```typescript
import { Keyboard } from '@capacitor/keyboard';

useEffect(() => {
  if (isNative()) {
    Keyboard.setAccessoryBarVisible({ isVisible: true });
    Keyboard.setScroll({ isDisabled: false });
  }
}, []);
```

### Настройка Haptics

**В `components/TaskItem.tsx`:**

```typescript
import { Haptics, ImpactStyle } from '@capacitor/haptics';

const handleComplete = async () => {
  if (isNative()) {
    await Haptics.impact({ style: ImpactStyle.Medium });
  }
  // ... остальной код
};
```

---

## 📊 Чеклист перед публикацией

### Общий чеклист:
- [ ] Приложение протестировано на реальных устройствах
- [ ] Все функции работают офлайн
- [ ] Уведомления работают корректно
- [ ] OAuth авторизация работает
- [ ] Нет критических багов
- [ ] Privacy Policy опубликована
- [ ] Иконки и splash screens созданы
- [ ] Метаданные подготовлены

### Android чеклист:
- [ ] Keystore создан и сохранен безопасно
- [ ] APK/AAB подписан
- [ ] Минимальная версия SDK: 23 (Android 6.0)
- [ ] Target SDK: 34 (Android 14)
- [ ] Permissions правильно настроены
- [ ] Deep links настроены
- [ ] Скриншоты подготовлены

### iOS чеклист:
- [ ] Apple Developer аккаунт активен
- [ ] App ID создан
- [ ] Certificates и Provisioning Profiles созданы
- [ ] Bundle ID: com.todolnik.app
- [ ] Version и Build Number установлены
- [ ] Info.plist настроен
- [ ] Скриншоты для всех размеров устройств
- [ ] App Store Connect заполнен

---

## 🚀 После публикации

### Мониторинг:
- Отслеживать отзывы пользователей
- Мониторить краши через Firebase Crashlytics или Sentry
- Аналитика через Google Analytics или Firebase Analytics

### Обновления:
- Использовать semantic versioning
- Обновлять versionCode (Android) и Build Number (iOS)
- Писать понятные release notes

### Поддержка:
- Настроить email для поддержки
- Отвечать на отзывы в сторах
- Создать FAQ на сайте

---

## 💰 Стоимость публикации

- **Google Play:** $25 единоразово
- **App Store:** $99/год
- **Итого:** $124 в первый год, $99/год далее

---

## ⏱️ Оценка времени

- **Подготовка проекта:** 1-2 дня
- **Настройка Android:** 2-3 дня
- **Настройка iOS:** 2-3 дня
- **Адаптация кода:** 3-5 дней
- **Подготовка к Google Play:** 2-3 дня
- **Подготовка к App Store:** 3-5 дней
- **Итого:** 13-21 день (2-3 недели)

---

## 📚 Полезные ресурсы

- [Capacitor Documentation](https://capacitorjs.com/docs)
- [Google Play Console Help](https://support.google.com/googleplay/android-developer)
- [App Store Connect Help](https://help.apple.com/app-store-connect/)
- [Capacitor Assets Generator](https://github.com/ionic-team/capacitor-assets)
- [App Icon Generator](https://www.appicon.co/)

---

## 🆘 Возможные проблемы и решения

### Проблема: OAuth не работает в нативном приложении
**Решение:** Использовать Capacitor Browser plugin для OAuth flow

### Проблема: Уведомления не приходят
**Решение:** Проверить permissions и использовать нативные плагины вместо Service Worker

### Проблема: Приложение крашится при запуске
**Решение:** Проверить console logs, убедиться что все плагины установлены

### Проблема: Белый экран при запуске
**Решение:** Проверить base path в vite.config.ts, убедиться что dist папка правильно настроена

---

**Удачи с публикацией! 🎉**

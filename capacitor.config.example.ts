import { CapacitorConfig } from '@capacitor/cli';

/**
 * Пример конфигурации Capacitor для Todolnik
 * 
 * Инструкция:
 * 1. Скопируйте этот файл как capacitor.config.ts
 * 2. Замените appId на ваш уникальный идентификатор
 * 3. Настройте плагины по необходимости
 */

const config: CapacitorConfig = {
  appId: 'com.todolnik.app', // Замените на ваш уникальный ID
  appName: 'todolnik',
  webDir: 'dist',
  
  // Настройки сервера
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
    // Для разработки можно использовать:
    // url: 'http://localhost:3000',
    // cleartext: true
  },
  
  // Настройки плагинов
  plugins: {
    // Splash Screen
    SplashScreen: {
      launchShowDuration: 2000,
      launchAutoHide: true,
      backgroundColor: '#FFFBFE', // Light theme background
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      iosSpinnerStyle: 'small',
      spinnerColor: '#6750A4', // Primary color
      splashFullScreen: true,
      splashImmersive: true,
    },
    
    // Push Notifications
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    
    // Status Bar
    StatusBar: {
      style: 'dark',
      backgroundColor: '#FFFBFE',
    },
    
    // Keyboard
    Keyboard: {
      resize: 'body',
      style: 'dark',
      resizeOnFullScreen: true,
    },
    
    // App
    App: {
      // Deep link handling
    },
  },
  
  // Дополнительные настройки
  android: {
    buildOptions: {
      keystorePath: undefined, // Укажите путь к keystore для релиза
      keystoreAlias: undefined, // Укажите alias для релиза
    },
  },
  
  ios: {
    // Настройки для iOS
    scheme: 'todolnik',
  },
};

export default config;

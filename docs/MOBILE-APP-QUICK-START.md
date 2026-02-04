# Быстрый старт: Публикация Todolnik в сторы

## 🎯 Краткий обзор

Ваше приложение уже готово как PWA. Для публикации в Google Play и App Store нужно обернуть его в нативное приложение с помощью **Capacitor**.

## ⚡ Быстрая установка (5 минут)

```bash
# 1. Установить Capacitor
npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android

# 2. Инициализировать Capacitor
npx cap init

# 3. Добавить платформы
npm run build
npx cap add ios
npx cap add android
npx cap sync

# 4. Открыть в IDE
npx cap open ios      # Для iOS (требуется macOS)
npx cap open android  # Для Android
```

## 📱 Что нужно сделать

### Минимум для запуска:
1. ✅ Установить Capacitor (см. выше)
2. ✅ Создать иконки (1024x1024 для iOS, несколько размеров для Android)
3. ✅ Настроить подписи приложений
4. ✅ Собрать релизную версию
5. ✅ Загрузить в сторы

### Полный список задач:
- [ ] Установить Capacitor и плагины
- [ ] Создать иконки и splash screens
- [ ] Настроить Android (keystore, permissions)
- [ ] Настроить iOS (certificates, provisioning)
- [ ] Адаптировать уведомления для нативных платформ
- [ ] Протестировать на реальных устройствах
- [ ] Подготовить метаданные для сторов
- [ ] Создать Privacy Policy
- [ ] Загрузить в Google Play
- [ ] Загрузить в App Store

## 🎨 Создание иконок

```bash
# Установить Capacitor Assets
npm install -g @capacitor/assets

# Сгенерировать все иконки автоматически
npx @capacitor/assets generate \
  --iconBackgroundColor '#6750A4' \
  --iconBackgroundColorDark '#1C1B1F' \
  --splashBackgroundColor '#FFFBFE' \
  --splashBackgroundColorDark '#1C1B1F'
```

**Требования:**
- Исходная иконка: `public/icon-512.png` или `public/icon.svg`
- Размер: минимум 1024x1024 для качественной генерации

## 🔐 Настройка подписей

### Android:
```bash
# Создать keystore
keytool -genkey -v -keystore todolnik-release-key.jks \
  -keyalg RSA -keysize 2048 -validity 10000 -alias todolnik
```

### iOS:
- Требуется Apple Developer Account ($99/год)
- Настроить в Xcode: Signing & Capabilities

## 📦 Сборка релиза

### Android:
```bash
npm run build
npx cap sync android
npx cap open android
# В Android Studio: Build > Generate Signed Bundle / APK
```

### iOS:
```bash
npm run build
npx cap sync ios
npx cap open ios
# В Xcode: Product > Archive > Distribute App
```

## 📋 Метаданные для сторов

### Google Play:
- Название: todolnik
- Описание: [см. полный план]
- Иконка: 512x512
- Скриншоты: минимум 2, максимум 8
- Feature Graphic: 1024x500

### App Store:
- Название: todolnik (30 символов)
- Подзаголовок: Tasks & Habits Tracker
- Описание: [см. полный план]
- Иконка: 1024x1024
- Скриншоты: для разных размеров iPhone/iPad

## 💰 Стоимость

- **Google Play:** $25 (единоразово)
- **App Store:** $99/год
- **Итого:** $124 в первый год

## ⏱️ Время

- **Минимум:** 1-2 недели (если все идет гладко)
- **Реалистично:** 2-3 недели (с тестированием и правками)
- **С запасом:** 3-4 недели (если возникают проблемы)

## 📚 Документация

Полный план с детальными инструкциями: [MOBILE-APP-PUBLICATION.md](./MOBILE-APP-PUBLICATION.md)

## 🆘 Помощь

Если что-то не работает:
1. Проверить [Capacitor Docs](https://capacitorjs.com/docs)
2. Проверить логи в консоли
3. Убедиться что все зависимости установлены
4. Проверить что версии Node.js и других инструментов совместимы

---

**Следующий шаг:** Откройте [MOBILE-APP-PUBLICATION.md](./MOBILE-APP-PUBLICATION.md) для детальных инструкций.

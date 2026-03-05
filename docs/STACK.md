# Полный стек приложения Todolnik

## Языки и рантайм

| Категория | Технология | Версия / примечание |
|-----------|------------|---------------------|
| Язык | **TypeScript** | ~5.8.2 |
| Модули | **ES Modules** | `"type": "module"` в package.json |
| Целевой JS | **ES2022** | tsconfig.json |

---

## Фронтенд (клиент)

| Категория | Технология | Версия / примечание |
|-----------|------------|---------------------|
| UI-библиотека | **React** | ^19.2.0 |
| Рендер | **react-dom** | ^19.2.0 |
| Сборка | **Vite** | ^6.2.0 |
| Плагин React | **@vitejs/plugin-react** | ^5.0.0 |
| Стили | **Tailwind CSS** | CDN (cdn.tailwindcss.com), darkMode: `class` |
| Дизайн-система | **Material You 3** | Кастомные токены в index.html (цвета, типографика) |
| Шрифты | **Google Fonts — Roboto** | 400, 500, 700 |
| Анимации | **Framer Motion** | ^12.26.2 |
| Иконки | **Lucide React** | ^0.562.0 + кастомные SVG в `icons/` |
| Утилиты | **lodash-es** | ^4.17.21 |
| UUID | **uuid** | ^13.0.0 |
| Кроп изображений | **react-easy-crop** | ^5.5.6 |

---

## Хранилище и синхронизация

| Категория | Технология | Назначение |
|-----------|------------|------------|
| Локальная БД | **Dexie** | 3.2.7 — обёртка над IndexedDB, таблицы: tasks, lists, habits, syncQueue, listCollaborators, userProfiles |
| Бэкенд / БД | **Supabase** | Auth, PostgreSQL (через API), Realtime |
| Клиент Supabase | **@supabase/supabase-js** | 2.x |

Подход: **local-first** — данные сначала пишутся в IndexedDB, затем синхронизируются с Supabase при наличии сети.

---

## PWA и офлайн

| Категория | Технология | Назначение |
|-----------|------------|------------|
| PWA | **Web App Manifest** | `public/manifest.json` — standalone, иконки 192/512, theme_color |
| Кэш и офлайн | **Service Worker** | `public/service-worker.js` — Cache API, кэширование статики и страниц |
| Версия SW | **vite-plugin-service-worker-version** | Подстановка версии из package.json в SW при сборке |
| Уведомления | **Web Push** | Обработка в service-worker.js (если настроено) |

---

## Авторизация и бэкенд

| Категория | Технология | Назначение |
|-----------|------------|------------|
| Auth | **Supabase Auth** | Сессии в localStorage, OAuth, detectSessionInUrl для PWA |
| API | **Supabase REST + Realtime** | Таблицы, подписки на изменения |
| Опционально | **Gemini API** | GEMINI_API_KEY в .env, прокидывается через Vite define |

---

## Тестирование

| Категория | Технология | Версия |
|-----------|------------|--------|
| Тест-раннер | **Vitest** | ^2.1.9 |
| UI для тестов | **@vitest/ui** | ^2.1.9 |
| DOM-среда | **jsdom** | ^25.0.1 |

Команды: `npm run test`, `npm run test:ui`, `npm run test:run`.

---

## Деплой и окружение

| Категория | Технология | Назначение |
|-----------|------------|------------|
| Хостинг | **Netlify** | netlify.toml: build → `npm run build`, publish → `dist` |
| Альтернатива | **Vercel** | vercel.json в проекте |
| Сборка под прод | **scripts/build-for-production.sh**, **scripts/deploy.sh** | Патч/минор/мажор версий и деплой |
| Переменные окружения | **.env / .env.local** | VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, GEMINI_API_KEY (опционально) |

---

## Мобильные оболочки (опционально)

| Категория | Технология | Назначение |
|-----------|------------|------------|
| Нативная оболочка | **Capacitor** | Пример конфига: `capacitor.config.example.ts` — iOS/Android, webDir: `dist` |

Не в зависимостях по умолчанию; подключается при необходимости нативной сборки.

---

## Структура и код

| Категория | Детали |
|-----------|--------|
| Алиасы | `@/*` → корень проекта (vite + tsconfig) |
| Состояние | React Context (`context/AppContext.tsx`) + хуки в `context/hooks/` |
| Сервисы | `context/services/` (cacheService, mapperService) |
| Типы | `types.ts`, `context/types/` (supabaseTypes, uiStateTypes) |
| Экраны | `screens/`, лендинг в `landing/` |
| Компоненты | `components/` |
| Миграции БД | `supabase/migrations/*.sql` |

---

## Краткая сводка

```
Frontend:     React 19 + TypeScript + Vite 6
Стили:        Tailwind (CDN) + Material You 3
Локальная БД: Dexie (IndexedDB)
Бэкенд:       Supabase (Auth, DB, Realtime)
PWA:          Manifest + Service Worker
Тесты:        Vitest + jsdom
Деплой:       Netlify (основной), Vercel (опционально)
Опционально:  Capacitor (мобильные сборки), Gemini API
```

Версия приложения: **0.4.15** (package.json).

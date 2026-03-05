# Переход на React Native: реалистичность и объём работ

Кратко: **реально — да**, приложение можно переписать под React Native. **Легко — нет**: это не «переключить флаг», а **большой рефактор** с переписыванием всего UI и заменой веб-специфичных слоёв.

---

## Что можно переиспользовать почти как есть

| Часть | Комментарий |
|-------|-------------|
| **Типы** (`types.ts`, `context/types/`) | Без изменений. |
| **Утилиты** | `dateUtils`, `validation`, `listColors`, `listPermissions`, `retry`, `debounce` — в основном чистый TS, переносятся. |
| **Маппинг** | `context/services/mapperService.ts` — Supabase ↔ app-модели, без DOM — ок. |
| **Supabase** | `@supabase/supabase-js` работает в RN; для сессий нужен адаптер хранилища (например AsyncStorage вместо localStorage). |
| **Логика хуков** | `useTasks`, `useLists`, `useHabits`, `useAuth`, `useSync`, `useRealtime` и т.д. — **логику** (вызовы API, состояние) можно сохранить, если абстрагировать слой локального хранилища и уведомлений. |

То есть **бизнес-логика, типы, API, Supabase** — переносимы. Основная работа — UI и всё, что завязано на веб/DOM.

---

## Что нужно заменить или переписать

### 1. Весь UI (основной объём)

- **Экраны:** 10 штук (Tasks, Lists, Habits, AddTask, AddHabit, Profile, ListDetail, EditSubtask, Welcome, HabitStats, плюс лендинг).
- **Компоненты:** ~22 (TaskItem, TaskList, BottomNav, Header, модалки, календари, галереи и т.д.).

Сейчас всё завязано на:

- **DOM:** `div`, `span`, `button`, `input`, `section` → в RN это `View`, `Text`, `Pressable`, `TextInput`, etc.
- **Стили:** `className` с Tailwind (в т.ч. кастомные токены Material You 3) → в RN нет DOM, нужны `StyleSheet` или **NativeWind** (Tailwind для RN).
- **Порталы/модалки:** везде `createPortal(..., document.body)` из `react-dom` (TaskItem, ListsScreen, HabitItem, TimeGoalModal, QuantityGoalModal, SubTaskItem, ImagePreview, ImageUploader, ImageGallery, HabitsScreen) → в RN используются `Modal` или абсолютное позиционирование.
- **Тема/тёмная тема:** сейчас через `document.documentElement.classList.contains('dark')` и классы в HTML → в RN нужен контекст темы или `useColorScheme()` и прокидывание цветов.

Итого: **все экраны и компоненты по сути переписываются** под компоненты RN и выбранный способ стилизации (NativeWind или StyleSheet). Структуру и идеи экранов можно сохранить, но разметка и стили — новые.

### 2. Локальное хранилище и офлайн

- **`db.ts`** — целиком на **Dexie (IndexedDB)**. В React Native IndexedDB нет.
  - Нужна замена: например **expo-sqlite** или **WatermelonDB** для локальной БД + своя очередь синхронизации (аналог `syncQueue`), либо более простой вариант на **AsyncStorage** (меньше возможностей, проще).
- **`context/services/cacheService.ts`** — везде **localStorage** → в RN **AsyncStorage** (или аналог).

То есть слой «локальная БД + кэш» нужно **спроектировать заново под RN** и либо переписать вызовы в хуках, либо ввести общий интерфейс (адаптер), чтобы одна и та же логика в хуках работала и на вебе (Dexie + localStorage), и в RN (SQLite/WatermelonDB + AsyncStorage).

### 3. Уведомления

- **`utils/notifications.ts`** — Web Notifications API + **Service Worker** (push, планирование напоминаний). В RN этого нет.
  - Нужно: **expo-notifications** или **@react-native-firebase/messaging** и перенос логики планирования напоминаний на нативные API.

### 4. Работа с файлами и медиа

- Загрузка файлов: сейчас через `<input type="file">` и `File` → в RN: **expo-image-picker** / **expo-document-picker** и т.п.
- **AvatarCropModal** и кроп в **ImageUploader** — скорее всего завязаны на canvas (`document.createElement('canvas')`) → в RN нужна библиотека для кропа (например `expo-image-manipulator` или аналог).
- **react-easy-crop** — веб-библиотека, в RN не подойдёт; кроп нужно реализовать по-другому.

### 5. Навигация и «роутинг»

- Сейчас: своя логика на `uiState.view` (или аналог) и переключение экранов в одном дереве. В RN обычно **React Navigation** или **Expo Router** — нужно заложить навигацию заново и привязать к ней экраны.

### 6. Другие веб-зависимости

- **AppContext:** `document.visibilityState`, `visibilitychange`, `window.beforeunload`, `window.blur`, `navigator.serviceWorker` — для RN нужны другие способы (AppState, жизненный цикл навигации).
- **TasksScreen / drag-and-drop:** кастомный DnD через DOM (`dragGhost`, `document.body.appendChild`, `document.elementFromPoint`, `getComputedStyle`, `clientWidth`) → в RN — другой подход (например **react-native-draggable-flatlist** или аналог).
- **Scroll position:** сохранение/восстановление скролла через DOM — в RN через refs и `scrollTo`/`contentOffset`.
- **ProfileScreen / тема:** `localStorage`, `document.querySelector('meta[name="theme-color"]')`, `document.documentElement.classList` — заменить на AsyncStorage + контекст темы/Appearance.

Везде, где в коде есть `document.*`, `window.*`, `localStorage`, `createPortal` (react-dom), нужна замена на RN-аналоги или абстракции.

---

## Оценка объёма (условно)

| Категория | Объём | Сложность |
|-----------|--------|-----------|
| Типы, утилиты, маппер | Мало правок | Низкая |
| Адаптер хранилища (DB + cache) под RN | Новый слой + интеграция в хуки | Высокая |
| Хуки (при наличии адаптера) | Средние правки | Средняя |
| Навигация (Router / React Navigation) | Новое | Средняя |
| Все экраны и компоненты | Полная переразметка под View/Text/Modal и т.д. | Высокая |
| Drag-and-drop, скролл, модалки | Другая реализация | Высокая |
| Уведомления, файлы, кроп, тема | Замена API | Средняя |

По времени это **недели–месяцы** работы (в зависимости от команды и того, насколько хочется сохранить текуний UX один в один), а не дни.

---

## Как делать, если решитесь на RN

1. **Вынести общую логику в пакет/папку** (типы, утилиты, mapper, Supabase-клиент с абстракцией хранилища сессии). Хуки по возможности тоже в общем коде, но они вызывают «хранилище» и «уведомления» через интерфейс (абстракция).
2. **Определиться с локальным хранилищем в RN:** например expo-sqlite + своя sync-очередь или WatermelonDB. Реализовать адаптер с тем же контрактом, что и у текущего `db.ts` + cacheService (или упрощённый вариант).
3. **Новый проект на Expo** (или чистый RN), подключить общий пакет. Настроить навигацию (Expo Router или React Navigation).
4. **Переписать экраны и компоненты** под React Native: View, Text, FlatList, Modal, NativeWind или StyleSheet. Заменить все места с `createPortal`, `document`, `window`, drag-and-drop, скроллом.
5. **Подключить уведомления** (expo-notifications и т.п.), загрузку/кроп изображений под RN.
6. **Вести два приложения:** веб (Vite) и мобильное (Expo) — общий код в монорепе или общем репозитории.

Тогда переход на React Native **реален**, но это осознанный большой рефактор, а не «переделать за пару дней». Легко только в том смысле, что стек (TypeScript, React, Supabase) остаётся тем же; тяжёлая часть — UI и платформенные API.

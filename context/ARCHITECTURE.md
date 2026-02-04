# Архитектура AppContext

## Обзор

`AppContext.tsx` был полностью рефакторен для улучшения поддерживаемости, читаемости и тестируемости. Логика разделена на отдельные хуки и сервисы.

## Структура

### Основной файл

- **`context/AppContext.tsx`** (~1000 строк) - Главный контекст, композиция хуков

### Хуки (`context/hooks/`)

1. **`useOnlineStatus.ts`** - Отслеживание онлайн статуса
2. **`useUiState.ts`** - Управление UI состоянием (expanded lists, hidden tasks, etc.)
3. **`useDataLoading.ts`** - Загрузка данных пользователя (lists, tasks, UI state)
4. **`useSync.ts`** - Синхронизация изменений с сервером
5. **`useRealtime.ts`** - Realtime подписки для синхронизации между устройствами
6. **`useLists.ts`** - CRUD операции для списков
7. **`useTasks.ts`** - CRUD операции для задач
8. **`useSubtasks.ts`** - CRUD операции для подзадач
9. **`useAuth.ts`** - Авторизация, инициализация, OAuth

### Сервисы (`context/services/`)

1. **`mapperService.ts`** - Преобразование данных между форматами (Supabase ↔ App)
2. **`cacheService.ts`** - Кэширование данных в localStorage

### Типы (`context/types/`)

1. **`supabaseTypes.ts`** - Типы данных Supabase (snake_case)
2. **`uiStateTypes.ts`** - Типы UI состояния

## Принципы

1. **Разделение ответственности** - Каждый хук отвечает за свою область
2. **Переиспользование** - Хуки можно тестировать и использовать независимо
3. **Типизация** - Полная типизация TypeScript
4. **Документация** - JSDoc комментарии для всех экспортируемых функций

## Порядок инициализации

1. `useOnlineStatus` - Базовая утилита
2. `useUiState` - UI состояние
3. `useDataLoading` - Функции загрузки данных
4. `useSync` - Синхронизация
5. `useRealtime` - Realtime подписки
6. `useLists` - CRUD для списков
7. `useTasks` - CRUD для задач
8. `useSubtasks` - CRUD для подзадач
9. `useAuth` - Авторизация (зависит от всех вышеперечисленных)

## Зависимости

```
useAuth
  ├── useDataLoading
  ├── useRealtime
  ├── useSync
  └── useOnlineStatus

useTasks
  ├── useLists (для валидации listId)
  └── useSync

useSubtasks
  └── useTasks (для updateTask)

useRealtime
  ├── useDataLoading
  └── useOnlineStatus
```

## Тестирование

Все хуки могут быть протестированы независимо, так как они принимают зависимости через параметры.

## Миграция

Старый код был полностью вынесен в хуки. `AppContext.tsx` теперь служит только композицией хуков и провайдером контекста.


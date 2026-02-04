# Habits Feature Documentation

## Обзор

Функциональность привычек (habits) позволяет пользователям отслеживать ежедневные привычки, которые они хотят делать или избегать. Привычки могут иметь режим челленджа с настраиваемым количеством дней.

## Текущая реализация

### Типы данных

#### HabitType
```typescript
export type HabitType = 'do' | 'avoid';
```
- `'do'` - привычка, которую пользователь делает
- `'avoid'` - привычка, которую пользователь избегает

#### Habit Interface
```typescript
export interface Habit {
  id: string;
  title: string;
  details?: string;
  type: HabitType; // 'do' | 'avoid'
  startDate: string; // ISO string 'YYYY-MM-DD'
  completedOn: string[]; // Array of 'YYYY-MM-DD' strings
  dailyCount?: number; // 1-10, только для type='do'
  color: string; // Tailwind color class
  textColor: string; // Tailwind text color class
  challengeMode: boolean;
  challengeDays?: number; // 1-365, только если challengeMode=true
  position: number; // Used for sorting
  userId?: string;
  updatedAt?: string; // ISO timestamp
}
```

### Экран создания привычки (AddHabitScreen)

**Расположение:** `screens/AddHabitScreen.tsx`

**Функциональность:**
- ✅ Поле заголовка (title)
- ✅ Поле описания (details)
- ✅ Выбор даты начала (startDate) с календарем
- ✅ Выбор типа привычки: "Do" / "Avoid" (кнопки)
- ✅ Количество повторений в день (1-10) - только для типа "Do"
  - Формат: `-7+` с кнопками уменьшения/увеличения
  - Выровнено по левой стороне
- ✅ Выбор цвета (10 цветов из listColorOptions)
  - Мелкие кружки (8x8) встроены в меню
  - Горизонтальная прокрутка
- ✅ Режим челленджа (toggle switch)
- ✅ Выбор количества дней челленджа (1-365)
  - Пресеты: 7, 14, 21, 30, 60, 90, 100, 180, 365 дней
  - Горизонтальный скроллбар с кнопками
  - Слайдер под пресетами для кастомного выбора
  - Счетчик дней над слайдером
- ✅ Кнопка "Save" (пока не работает, только console.log)
- ✅ Кнопка "Назад" (работает)

**Навигация:**
- Добавлен view `'addHabit'` в тип `View`
- Навигация через `App.tsx` с функциями `handleAddHabit()` и `handleDoneAddHabit()`
- Открывается из `HabitsScreen` через плавающую кнопку "Add habit"

### База данных

**Таблица:** `habits`

**Структура:**
- `id` (UUID, PRIMARY KEY)
- `user_id` (UUID, REFERENCES auth.users)
- `title` (TEXT, NOT NULL)
- `details` (TEXT, nullable)
- `type` (TEXT, CHECK: 'do' | 'avoid')
- `start_date` (DATE, NOT NULL)
- `completed_on` (TEXT[], default: '{}')
- `daily_count` (INTEGER, 1-10, nullable)
- `color` (TEXT, NOT NULL)
- `text_color` (TEXT, NOT NULL)
- `challenge_mode` (BOOLEAN, default: false)
- `challenge_days` (INTEGER, 1-365, nullable)
- `position` (INTEGER, default: 0)
- `updated_at` (TIMESTAMPTZ, auto-updated)
- `created_at` (TIMESTAMPTZ, default: NOW())

**Индексы:**
- `idx_habits_user_id` - по user_id
- `idx_habits_user_id_position` - по user_id и position (для сортировки)
- `idx_habits_start_date` - по start_date
- `idx_habits_type` - по type

**RLS политики:**
- Пользователи могут читать только свои привычки
- Пользователи могут создавать только свои привычки
- Пользователи могут обновлять только свои привычки
- Пользователи могут удалять только свои привычки

**Триггеры:**
- Автоматическое обновление `updated_at` при изменении записи

**SQL скрипт:** `docs/habits-table-setup.sql`

### Навигация

**Экран HabitsScreen:**
- Плавающая кнопка "Add habit" (аналогично "Create task")
- Расположение: `fixed bottom-24 right-6`
- Открывает `AddHabitScreen`

**Экран AddHabitScreen:**
- Модальный экран (fullscreen)
- Кнопка "Назад" в header
- Кнопка "Save" в footer (пока не работает)

## Что еще нужно реализовать

### Бэкенд
- [ ] Хук `useHabits.ts` для CRUD операций (аналогично `useTasks.ts`, `useLists.ts`)
- [ ] Маппинг в `mapperService.ts`:
  - [ ] `mapSupabaseHabitToAppHabit`
  - [ ] `mapAppHabitToSupabaseHabit`
- [ ] Добавить `habits` в `AppContext.tsx`:
  - [ ] Состояние `habits: Habit[]`
  - [ ] Методы: `addHabit`, `updateHabit`, `deleteHabit`, `toggleHabitCompletion`
- [ ] Добавить загрузку habits в `useDataLoading.ts`
- [ ] Добавить realtime подписку для habits в `useRealtime.ts`
- [ ] Добавить habits в IndexedDB (db.ts)
- [ ] Добавить SupabaseHabitRow в `supabaseTypes.ts`

### Фронтенд
- [ ] Реализовать сохранение привычки в `AddHabitScreen` (кнопка Save)
- [x] Визуальное отображение привычек на `HabitsScreen`:
  - [x] Список привычек
  - [x] Отображение типа (Do/Avoid)
  - [x] Отображение цвета
  - [x] Отображение прогресса (для челленджа)
  - [x] Отметка выполнения на день
  - [x] Статистика (streak)
- [x] Компоненты для отображения привычек:
  - [x] `HabitItem.tsx` - элемент списка привычки
  - [ ] Возможно календарь для отслеживания выполнения

### UI/UX
- [ ] Анимации при выполнении привычки
- [ ] Визуализация прогресса челленджа
- [ ] Статистика и аналитика
- [ ] Уведомления для напоминаний о привычках

## Архитектурные заметки

### Паттерны
- Следуем той же архитектуре, что и для tasks/lists
- Используем те же хуки и сервисы
- Realtime синхронизация между устройствами
- Офлайн поддержка через IndexedDB и sync queue

### Отличия от Tasks
- Привычки не привязаны к спискам
- Привычки имеют тип (do/avoid)
- Привычки могут иметь daily_count (для типа 'do')
- Привычки могут иметь challenge mode
- completedOn хранит массив дат выполнения (аналогично tasks)

### Цвета
- Используются те же цвета, что и для списков (`listColorOptions`)
- Первые 10 цветов из списка доступны для выбора

## Файлы

### Созданные файлы
- `screens/AddHabitScreen.tsx` - экран создания привычки
- `components/HabitItem.tsx` - компонент для отображения отдельной привычки
- `docs/habits-table-setup.sql` - SQL скрипт для создания таблицы
- `docs/habits.md` - эта документация

### Измененные файлы
- `types.ts` - добавлен тип `Habit` и `HabitType`
- `screens/HabitsScreen.tsx` - реализовано визуальное отображение списка привычек
- `App.tsx` - добавлена навигация для `addHabit`, передача props в `HabitsScreen`
- `components/BottomNav.tsx` - уже содержит кнопку Habits

## Визуальное отображение (HabitItem)

**Компонент:** `components/HabitItem.tsx`

**Функциональность:**
- ✅ Отображение названия и описания привычки
- ✅ Бейдж типа (Do/Avoid) с цветовой индикацией
- ✅ Отображение daily count для типа "Do"
- ✅ Прогресс-бар для челленджа (если включен)
- ✅ Отображение streak (последовательных дней выполнения)
- ✅ Кнопка отметки выполнения на день
- ✅ Кнопка редактирования привычки
- ✅ Адаптивный дизайн с использованием цветов привычки

**Особенности:**
- Карточка использует цвет привычки как фон
- Текст использует `textColor` привычки
- Прогресс-бар показывает процент выполнения челленджа
- Streak рассчитывается на основе последовательных дней выполнения
- Кнопка "Mark done" меняет состояние при нажатии

## Экран HabitsScreen

**Обновления:**
- ✅ Отображение списка привычек (сортировка по position)
- ✅ Empty state когда нет привычек
- ✅ Плавающая кнопка "Add habit"
- ✅ Передача props для toggle и edit (пока заглушки)

**Структура:**
- Список привычек отображается через `HabitItem`
- Пустое состояние с иконкой и текстом
- Скроллируемый контейнер для списка

## Следующие шаги

1. Реализовать бэкенд (хуки, маппинг, контекст)
2. ✅ Реализовать визуальное отображение на HabitsScreen
3. Реализовать функциональность сохранения в AddHabitScreen
4. Реализовать функциональность отметки выполнения привычек
5. Добавить статистику и аналитику
6. Добавить календарь для отслеживания выполнения

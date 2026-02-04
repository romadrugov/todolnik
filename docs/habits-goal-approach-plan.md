# План реализации Goal-Based подхода для привычек

## Обзор

Добавление нового подхода к отслеживанию привычек - "Goal" (цель), который дополняет существующий "Yes/No" подход.

## Архитектура

### Новые типы данных

1. **HabitApproach**: `'yes_no' | 'goal'`
   - `yes_no` - существующий подход (по умолчанию)
   - `goal` - новый подход с целями

2. **HabitGoalType**: `'quantity' | 'time' | null`
   - `quantity` - цель по количеству (например, 50 страниц)
   - `time` - цель по времени (например, 30 минут)
   - `null` - если approach = 'yes_no'

### Новые поля в БД

- `approach` TEXT DEFAULT 'yes_no' CHECK (approach IN ('yes_no', 'goal'))
- `goal_type` TEXT CHECK (goal_type IN ('quantity', 'time')) - только если approach = 'goal'
- `goal_target` INTEGER - целевое значение (количество единиц или минут)
- `goal_unit` TEXT - название единицы для quantity (например, "pages", "glasses"), всегда 'min' для time
- `current_progress` JSONB - текущий прогресс по датам в формате `{"YYYY-MM-DD": number}`

## Этапы реализации

### Этап 1: База данных и типы
- [x] SQL скрипт для добавления полей
- [ ] Обновить TypeScript типы (Habit, SupabaseHabitRow)
- [ ] Обновить маппинг в mapperService

### Этап 2: UI в AddHabitScreen
- [ ] Добавить выбор подхода (Yes/No vs Goal) после Do/Avoid
- [ ] Добавить выбор типа цели (Quantity vs Time) для goal подхода
- [ ] Добавить UI для настройки Quantity goal:
  - Поле выбора количества (как dailyCount)
  - Поле ввода названия единицы (как unit)
- [ ] Добавить UI для настройки Time goal:
  - Счетчик минут (1-600)
  - Шаблоны минут (5, 10, 15, 30, 45, 60, 90, 120)
  - Слайдер для кастомного выбора (как challengeDays)

### Этап 3: Модальные окна
- [ ] Создать QuantityGoalModal:
  - Поле ввода выполненного количества
  - Кнопка Save
  - Валидация (не больше целевого значения)
- [ ] Создать TimeGoalModal:
  - Таймер обратного отсчета (от goal_target до 0)
  - Отображение времени в формате MM:SS
  - Кнопки Play/Pause
  - Кнопка Reset
  - Кнопка Save (сохраняет текущий прогресс)
  - Округление до минут при сохранении

### Этап 4: Обновление HabitItem
- [ ] Определить тип привычки (yes_no vs goal)
- [ ] Для Quantity goal:
  - Кнопка "Done (X/Y units)"
  - При клике открывать QuantityGoalModal
  - Обновлять прогресс при сохранении
  - Отмечать как completed когда current_progress >= goal_target
- [ ] Для Time goal:
  - Кнопка "Done (X/Y min)"
  - При клике открывать TimeGoalModal
  - Обновлять прогресс при сохранении
  - Отмечать как completed когда current_progress >= goal_target

### Этап 5: Логика в useHabits
- [ ] Обновить toggleHabitCompletion для goal-based привычек
- [ ] Добавить функцию updateGoalProgress для обновления прогресса
- [ ] Логика отметки как completed:
  - Если current_progress[date] >= goal_target, добавить date в completedOn
  - Если current_progress[date] < goal_target, удалить date из completedOn

### Этап 6: Отображение в других views
- [ ] Обновить Weekly view для отображения прогресса goal-based привычек
- [ ] Обновить Overall view для отображения прогресса goal-based привычек
- [ ] Обновить HabitStatsScreen для статистики goal-based привычек

## Структура данных current_progress

```typescript
// Формат в БД (JSONB)
{
  "2024-01-15": 25,  // 25 единиц/минут выполнено
  "2024-01-16": 30,  // 30 единиц/минут выполнено
  "2024-01-17": 0    // 0 единиц/минут выполнено
}

// В TypeScript
currentProgress?: Record<string, number>; // { [date: string]: number }
```

## Логика работы

### Quantity Goal
1. Пользователь нажимает "Done (0/50 pages)"
2. Открывается модальное окно с полем ввода
3. Пользователь вводит выполненное количество (например, 25)
4. Нажимает Save
5. current_progress[date] = 25
6. Если 25 >= 50, добавляем date в completedOn
7. Кнопка обновляется: "Done (25/50 pages)"

### Time Goal
1. Пользователь нажимает "Done (0/30 min)"
2. Открывается модальное окно с таймером
3. Пользователь нажимает Play, таймер идет от 30:00 до 0:00
4. Через 5 минут нажимает Pause
5. Нажимает Save (сохраняется 5 минут, округляется до 5)
6. current_progress[date] = 5
7. Если 5 >= 30, добавляем date в completedOn
8. Кнопка обновляется: "Done (5/30 min)"

## Обратная совместимость

- Все существующие привычки имеют approach = 'yes_no' по умолчанию
- Существующий функционал не изменяется
- dailyCount и unit остаются для yes_no подхода с dailyCount > 1

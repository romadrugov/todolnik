-- SQL скрипт для добавления полей goal-based подхода в таблицу habits
-- Выполни этот скрипт в SQL Editor в панели управления Supabase

-- Добавляем поле approach (подход к отслеживанию привычки)
-- 'yes_no' - существующий подход (по умолчанию)
-- 'goal' - новый подход с целями (количество или время)
ALTER TABLE habits 
ADD COLUMN IF NOT EXISTS approach TEXT DEFAULT 'yes_no' CHECK (approach IN ('yes_no', 'goal'));

-- Добавляем поле goal_type (тип цели)
-- 'quantity' - цель по количеству (например, 50 страниц)
-- 'time' - цель по времени (например, 30 минут)
-- NULL - если approach = 'yes_no'
ALTER TABLE habits 
ADD COLUMN IF NOT EXISTS goal_type TEXT CHECK (goal_type IN ('quantity', 'time'));

-- Добавляем поле goal_target (целевое значение)
-- Для quantity: количество единиц (например, 50)
-- Для time: количество минут (например, 30)
-- Диапазон: 1-10000 для quantity, 1-600 для time
ALTER TABLE habits 
ADD COLUMN IF NOT EXISTS goal_target INTEGER CHECK (goal_target IS NULL OR (goal_target >= 1 AND goal_target <= 10000));

-- Добавляем поле goal_unit (название единицы)
-- Для quantity: кастомное название (например, "pages", "glasses", "cups")
-- Для time: всегда 'min'
-- NULL - если approach = 'yes_no'
ALTER TABLE habits 
ADD COLUMN IF NOT EXISTS goal_unit TEXT;

-- Добавляем поле current_progress (текущий прогресс по датам)
-- JSONB формат: {"YYYY-MM-DD": number}
-- Например: {"2024-01-15": 25, "2024-01-16": 30}
-- Хранит прогресс в единицах (для quantity) или минутах (для time)
ALTER TABLE habits 
ADD COLUMN IF NOT EXISTS current_progress JSONB DEFAULT '{}'::jsonb;

-- Комментарии к новым полям
COMMENT ON COLUMN habits.approach IS 'Подход к отслеживанию привычки: yes_no (да/нет) или goal (цель)';
COMMENT ON COLUMN habits.goal_type IS 'Тип цели: quantity (количество) или time (время). Только для approach = goal';
COMMENT ON COLUMN habits.goal_target IS 'Целевое значение: количество единиц (для quantity) или минут (для time). Диапазон: 1-10000';
COMMENT ON COLUMN habits.goal_unit IS 'Название единицы для quantity (например, "pages", "glasses"). Для time всегда "min"';
COMMENT ON COLUMN habits.current_progress IS 'Текущий прогресс по датам в формате JSON: {"YYYY-MM-DD": number}. Хранит выполненное количество единиц или минут';

-- Обновляем существующие записи: устанавливаем approach = 'yes_no' для всех существующих привычек
UPDATE habits 
SET approach = 'yes_no' 
WHERE approach IS NULL;

-- Создаём индекс для быстрого поиска по approach (опционально, если нужно)
CREATE INDEX IF NOT EXISTS idx_habits_approach ON habits(approach) WHERE approach = 'goal';

-- Создаём индекс для быстрого поиска по goal_type (опционально, если нужно)
CREATE INDEX IF NOT EXISTS idx_habits_goal_type ON habits(goal_type) WHERE goal_type IS NOT NULL;

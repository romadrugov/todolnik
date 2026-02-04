-- SQL скрипт для добавления полей current_streak и best_streak в таблицу habits
-- Выполни этот скрипт в SQL Editor в панели управления Supabase

-- Добавляем поля для хранения streak (только для Avoid привычек без челленджа)
ALTER TABLE habits 
ADD COLUMN IF NOT EXISTS current_streak INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS best_streak INTEGER DEFAULT 0;

-- Добавляем комментарии к полям
COMMENT ON COLUMN habits.current_streak IS 'Текущий streak (количество дней подряд без выполнения) - только для type=avoid и challenge_mode=false';
COMMENT ON COLUMN habits.best_streak IS 'Лучший streak (максимальное количество дней подряд без выполнения) - только для type=avoid и challenge_mode=false';

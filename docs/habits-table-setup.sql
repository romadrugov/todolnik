-- SQL скрипт для создания таблицы habits в Supabase
-- Выполни этот скрипт в SQL Editor в панели управления Supabase

-- Создаём таблицу для хранения привычек
CREATE TABLE IF NOT EXISTS habits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  details TEXT,
  type TEXT NOT NULL CHECK (type IN ('do', 'avoid')),
  start_date DATE NOT NULL,
  completed_on TEXT[] DEFAULT '{}',
  daily_count INTEGER CHECK (daily_count >= 1 AND daily_count <= 10),
  color TEXT NOT NULL,
  text_color TEXT NOT NULL,
  challenge_mode BOOLEAN DEFAULT false,
  challenge_days INTEGER CHECK (challenge_days >= 1 AND challenge_days <= 365),
  position INTEGER DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Создаём индексы для быстрого поиска
CREATE INDEX IF NOT EXISTS idx_habits_user_id ON habits(user_id);
CREATE INDEX IF NOT EXISTS idx_habits_user_id_position ON habits(user_id, position);
CREATE INDEX IF NOT EXISTS idx_habits_start_date ON habits(start_date);
CREATE INDEX IF NOT EXISTS idx_habits_type ON habits(type);

-- Включаем Row Level Security (RLS)
ALTER TABLE habits ENABLE ROW LEVEL SECURITY;

-- Политика: пользователи могут читать только свои привычки
CREATE POLICY "Users can view their own habits"
  ON habits
  FOR SELECT
  USING (auth.uid() = user_id);

-- Политика: пользователи могут создавать только свои привычки
CREATE POLICY "Users can insert their own habits"
  ON habits
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Политика: пользователи могут обновлять только свои привычки
CREATE POLICY "Users can update their own habits"
  ON habits
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Политика: пользователи могут удалять только свои привычки
CREATE POLICY "Users can delete their own habits"
  ON habits
  FOR DELETE
  USING (auth.uid() = user_id);

-- Создаём функцию для автоматического обновления updated_at
CREATE OR REPLACE FUNCTION update_habits_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Создаём триггер для автоматического обновления updated_at
CREATE TRIGGER update_habits_updated_at_trigger
  BEFORE UPDATE ON habits
  FOR EACH ROW
  EXECUTE FUNCTION update_habits_updated_at();

-- Комментарии к полям:
-- id: уникальный идентификатор привычки
-- user_id: ID пользователя, владельца привычки
-- title: название привычки
-- details: описание/заметки (опционально)
-- type: тип привычки - 'do' (делаю) или 'avoid' (избегаю)
-- start_date: дата начала привычки (DATE формат 'YYYY-MM-DD')
-- completed_on: массив дат, когда привычка была выполнена (TEXT[] формат 'YYYY-MM-DD')
-- daily_count: количество повторений в день (1-10, только для type='do')
-- color: цвет привычки (Tailwind класс, например 'bg-purple-100')
-- text_color: цвет текста (Tailwind класс, например 'text-purple-800')
-- challenge_mode: включен ли режим челленджа
-- challenge_days: количество дней в челлендже (1-365, только если challenge_mode=true)
-- position: позиция для сортировки
-- updated_at: время последнего обновления (автоматически обновляется триггером)
-- created_at: время создания записи

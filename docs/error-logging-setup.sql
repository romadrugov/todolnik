-- SQL скрипт для создания таблицы error_logs в Supabase
-- Выполни этот скрипт в SQL Editor в панели управления Supabase
--
-- ВАЖНО: для RLS и прав на уже существующей таблице используй миграцию репозитория:
--   supabase/migrations/20260512150000_error_logs_rls_insert_only.sql
-- (ниже старый вариант политик — не накатывай поверх прод без сверки.)

-- Создаём таблицу для хранения логов ошибок
CREATE TABLE IF NOT EXISTS error_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  level TEXT NOT NULL CHECK (level IN ('error', 'warn')),
  message TEXT NOT NULL,
  error_data JSONB,
  location TEXT,
  user_agent TEXT,
  url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Создаём индексы для быстрого поиска
CREATE INDEX IF NOT EXISTS idx_error_logs_user_id ON error_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_error_logs_created_at ON error_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_error_logs_level ON error_logs(level);

-- Включаем Row Level Security (RLS)
ALTER TABLE error_logs ENABLE ROW LEVEL SECURITY;

-- Политика: пользователи могут читать только свои логи
CREATE POLICY "Users can view their own error logs"
  ON error_logs
  FOR SELECT
  USING (auth.uid() = user_id);

-- Политика: любой авторизованный пользователь может создавать логи
-- (важно для логирования ошибок до того, как пользователь залогинен)
CREATE POLICY "Authenticated users can insert error logs"
  ON error_logs
  FOR INSERT
  WITH CHECK (auth.role() = 'authenticated' OR auth.uid() IS NOT NULL);

-- Политика: только service_role может удалять логи (через SQL или сервисную функцию)
-- Для обычных пользователей удаление запрещено

-- Создаём функцию для автоматической очистки старых логов (опционально)
-- Логи старше 30 дней будут автоматически удаляться
CREATE OR REPLACE FUNCTION cleanup_old_error_logs()
RETURNS void AS $$
BEGIN
  DELETE FROM error_logs
  WHERE created_at < NOW() - INTERVAL '30 days';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Можно настроить cron job в Supabase для автоматической очистки
-- Или вызывать вручную через SQL: SELECT cleanup_old_error_logs();

-- Комментарии к полям:
-- id: уникальный идентификатор записи
-- user_id: ID пользователя, у которого произошла ошибка (может быть NULL для ошибок до логина)
-- level: уровень ошибки ('error' или 'warn')
-- message: описание ошибки
-- error_data: JSON объект с дополнительными данными (стек трейс, метаданные и т.д.)
-- location: место в коде, где произошла ошибка (компонент, функция)
-- user_agent: информация о браузере пользователя
-- url: URL страницы, где произошла ошибка
-- created_at: время создания записи
--
-- Дополнительные поля (см. миграцию supabase/migrations/20260514120000_error_logs_enriched_columns.sql):
-- fingerprint: стабильный ключ группировки с клиента
-- app_version: версия приложения из сборки (package.json)
-- context: структурированный JSON (фаза загрузки, тайминги, имя канала Realtime и т.д.)

ALTER TABLE public.error_logs
  ADD COLUMN IF NOT EXISTS fingerprint text,
  ADD COLUMN IF NOT EXISTS app_version text,
  ADD COLUMN IF NOT EXISTS context jsonb;

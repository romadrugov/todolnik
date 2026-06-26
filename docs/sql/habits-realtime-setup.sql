-- SQL скрипт для включения Realtime для таблицы habits
-- Выполни этот скрипт в SQL Editor в панели управления Supabase

-- Включить Realtime для таблицы habits
-- Это позволяет Supabase отправлять изменения в таблице в реальном времени через WebSocket
ALTER PUBLICATION supabase_realtime ADD TABLE habits;

-- Установить REPLICA IDENTITY FULL для таблицы habits
-- Это позволяет Realtime отправлять полные данные (new и old) при UPDATE/DELETE
-- Без этого Realtime может работать некорректно для UPDATE/DELETE операций
ALTER TABLE habits REPLICA IDENTITY FULL;

-- Проверить, что Realtime включен для habits
-- Этот запрос должен вернуть 'habits' если все настроено правильно
SELECT tablename 
FROM pg_publication_tables 
WHERE pubname = 'supabase_realtime' 
  AND tablename = 'habits';

-- Проверить REPLICA IDENTITY для habits
-- Должно вернуть 'f' (full) для правильной работы Realtime
SELECT relreplident 
FROM pg_class 
WHERE relname = 'habits';

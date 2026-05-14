# Система логирования ошибок

## Обзор

В приложении настроена система логирования ошибок, которая:
- ✅ Сохраняет логи локально в `localStorage` (для отладки)
- ✅ Отправляет критичные ошибки (warn/error) в Supabase для централизованного просмотра
- ✅ Автоматически добавляет информацию о пользователе, браузере и URL
- ✅ Предотвращает дублирование похожих ошибок (debounce 5 секунд; ключ строится из **fingerprint** или из сообщения с нормализацией `…ms` и UUID)
- ✅ В Supabase пишутся **`app_version`** (из `package.json` при сборке), опционально **`fingerprint`** и **`context`** (структурированный JSON)

## Настройка

### 1. Создание таблицы в Supabase

Выполни SQL скрипт из `docs/error-logging-setup.sql` в SQL Editor в панели управления Supabase.

Это создаст таблицу `error_logs` с необходимыми полями и политиками безопасности.

### 2. Использование в коде

Вместо `console.error` используй `logger.error`:

```typescript
import { logger } from '../utils/logger';

// ❌ Плохо (только в консоль браузера)
console.error('Ошибка загрузки данных:', error);

// ✅ Хорошо (в консоль + Supabase)
logger.error('Ошибка загрузки данных', error, 'ComponentName');

// С метаданными для аналитики (fingerprint + context попадут в отдельные колонки БД)
logger.error('Ошибка загрузки данных', error, 'ComponentName', {
  fingerprint: 'my_feature_failed',
  context: { step: 'fetch_lists', listCount: 3 },
});
```

### 3. Уровни логирования

- `logger.debug()` - только в development, только в localStorage
- `logger.info()` - в консоль и localStorage
- `logger.warn()` - в консоль, localStorage и Supabase
- `logger.error()` - в консоль, localStorage и Supabase

## Просмотр логов

### В Supabase Dashboard

1. Открой панель управления Supabase
2. Перейди в раздел **Table Editor**
3. Выбери таблицу **error_logs**
4. Там будут все ошибки пользователей с полной информацией:
   - `user_id` - ID пользователя
   - `level` - уровень (error/warn)
   - `message` - описание ошибки
   - `error_data` - дополнительные данные (JSON)
   - `location` - место в коде
   - `user_agent` - браузер пользователя
   - `url` - URL страницы
   - `created_at` - время ошибки
   - `fingerprint` - стабильный ключ группировки (если передан в `logger`)
   - `app_version` - версия приложения из сборки
   - `context` - дополнительный JSON (фаза, тайминги, канал Realtime и т.д.)

### SQL запросы для анализа

```sql
-- Последние 100 ошибок
SELECT * FROM error_logs 
ORDER BY created_at DESC 
LIMIT 100;

-- Ошибки конкретного пользователя
SELECT * FROM error_logs 
WHERE user_id = 'USER_ID_HERE'
ORDER BY created_at DESC;

-- Наиболее частые ошибки
SELECT message, location, COUNT(*) as count
FROM error_logs
WHERE created_at > NOW() - INTERVAL '7 days'
GROUP BY message, location
ORDER BY count DESC
LIMIT 20;

-- По fingerprint (удобно для таймаутов и Realtime)
SELECT coalesce(fingerprint, '(none)') as fp, COUNT(*) AS n
FROM error_logs
WHERE created_at > NOW() - INTERVAL '7 days'
GROUP BY 1
ORDER BY n DESC
LIMIT 30;

-- Ошибки за последний день
SELECT * FROM error_logs
WHERE created_at > NOW() - INTERVAL '1 day'
ORDER BY created_at DESC;
```

### В браузере (для разработки)

Локальные логи доступны через:
```typescript
import { logger } from '../utils/logger';

// Получить все логи
const logs = logger.getLogs();

// Очистить логи
logger.clearLogs();
```

Или в консоли браузера:
```javascript
// Через localStorage напрямую
JSON.parse(localStorage.getItem('todolnik_logs') || '[]')
```

## Автоматическая очистка

Таблица включает функцию `cleanup_old_error_logs()` для удаления логов старше 30 дней.

Можно настроить автоматическую очистку через Supabase Cron или вызывать вручную:

```sql
SELECT cleanup_old_error_logs();
```

## Безопасность

- Row Level Security (RLS) включен
- Пользователи видят только свои логи
- Любой авторизованный пользователь может создавать логи (важно для логирования ошибок до логина)
- Удаление логов доступно только через service_role

## Миграция существующего кода

Постепенно заменяй `console.error` на `logger.error` в критичных местах:

1. ErrorBoundary ✅ (уже обновлён)
2. AppContext.tsx (194 console.log - можно заменить постепенно)
3. Другие компоненты при необходимости

## Ограничения

- Логи сохраняются только для ошибок уровня `warn` и `error`
- Дебаг логи (`debug`) только локально, не отправляются в Supabase
- Debounce 5 секунд для предотвращения спама одинаковых ошибок
- Логи хранятся 30 дней (настраивается)


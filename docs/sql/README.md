# SQL-скрипты (справочные)

Файлы здесь — **вспомогательные** скрипты для ручного запуска в SQL Editor или для сверки с продом.

**Источник правды для схемы**, которая должна жить в репозитории: каталог [`../../supabase/migrations/`](../../supabase/migrations/). Новые изменения схемы оформляйте миграциями там, а не только правками в этом каталоге.

| Файл | Назначение |
|------|------------|
| `error-logging-setup.sql` | Таблица/политики для логов ошибок |
| `habits-table-setup.sql` | Создание таблицы `habits` |
| `habits-realtime-setup.sql` | Публикация `habits` в Realtime |
| `habits-add-unit-field.sql` | Поле `unit` |
| `habits-add-streak-fields.sql` | Поля стрика |
| `habits-add-goal-approach.sql` | Goal-based поля |

# Отладка completed_by (совместные списки)

## Проблема
В `completed_by` для даты отображается только один user id, хотя галочку нажимали оба пользователя.

## Возможные причины

### 1. RPC `merge_task_completion` не применён
В **Supabase → SQL Editor** выполни:
```sql
SELECT proname, pronargs FROM pg_proc WHERE proname = 'merge_task_completion';
```
- Должна быть одна строка с `proname = 'merge_task_completion'` и `pronargs = 4`.
- Если пусто — выполни миграцию `supabase/migrations/20260223200000_rpc_merge_task_completion.sql`.

### 2. Триггер не мержит (старая сигнатура функции)
Триггер вызывает `merge_task_completed_by(old_by, new_by, old_ack, new_ack, merged_dates)` (5 аргументов).
Проверка:
```sql
SELECT proname, pronargs FROM pg_proc WHERE proname = 'merge_task_completed_by';
```
- Должно быть `pronargs = 5`. Если 3 — выполни миграцию `20260223000000_merge_task_completion_on_update.sql` (или `20260223100000_fix_merge_trigger_jsonb.sql`) целиком.

### 3. Список не считается общим
RPC вызывается только когда `list.isShared === true`.  
`isShared` выставляется в `useDataLoading` при `hasCollaborators` (есть принятые участники у списка).  
Проверь в БД: у списка «Треня» есть строки в `list_collaborators` со статусом `accepted`.

### 4. Порядок записей (race)
Если друг нажал галочку **после** тебя, его клиент мог отправить `upsert` с `completed_by = { "2026-02-23": [его id] }` и перезаписать строку. Триггер как раз должен мержить старые и новые значения. Если триггер не работает (п.2) — в БД останется только последняя запись.

## Ошибки типа "jsonb and date[] cannot be matched" / "text[] to date[]"

Если в БД колонка `tasks.completed_on` имеет тип **date[]**, а клиент и RPC работают со строками (YYYY-MM-DD), возникают ошибки типов. Нужно либо привести колонку к text[], либо везде поддерживать date[].

**Решение:** применить миграцию `20260223300000_tasks_completed_on_to_text_array.sql` — она переводит `completed_on` из date[] в text[] (даты как строки 'YYYY-MM-DD'). После этого клиентский upsert и RPC/триггер работают без ошибок.

## Что сделать

1. Применить миграции **в таком порядке**:
   - `20260223300000_tasks_completed_on_to_text_array.sql` — перевести `completed_on` в text[] (если у тебя был date[]).
   - `20260223000000_merge_task_completion_on_update.sql` (триггер + merge_task_completed_by с 5 аргументами; поддерживает date[], text[], jsonb).
   - `20260223200000_rpc_merge_task_completion.sql` (RPC merge_task_completion).
2. Убедиться, что оба пользователя используют последнюю версию приложения (с вызовом RPC при клике по галочке в общем списке).
3. Проверить в логах браузера (консоль): при нажатии галочки в общем списке не должно быть сообщения `merge_task_completion RPC failed`. Если есть — смотреть `error.message` и при необходимости проверить п.1–2.

## Ручная проверка RPC в Supabase

Подставь реальные id задачи, дату и свой user id:
```sql
SELECT merge_task_completion(
  'id-задачи-из-таблицы-tasks'::uuid,
  '2026-02-23',
  'твой-user-id'::uuid,
  true
);
```
В ответе должен быть json с `completed_on`, `completed_by`, `acknowledged_by`. В `completed_by` для указанной даты должен быть массив из двух id (ты и друг).

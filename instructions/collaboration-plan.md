# План реализации совместной работы над списками

## Обзор

Реализация полноценной системы совместной работы над списками задач с поддержкой:
- Приглашений пользователей по email
- Разных уровней прав доступа (просмотр, администрирование, редактирование)
- Real-time синхронизации изменений
- Интеграции с существующей Local-First архитектурой

---

## 1. Архитектура данных

### 1.1. Новые таблицы в Supabase

#### Таблица `list_collaborators`
Связь пользователей со списками и их права доступа.

```sql
CREATE TABLE list_collaborators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id UUID NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('view', 'admin', 'edit')),
  invited_by UUID NOT NULL REFERENCES auth.users(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(list_id, user_id)
);

CREATE INDEX idx_list_collaborators_list_id ON list_collaborators(list_id);
CREATE INDEX idx_list_collaborators_user_id ON list_collaborators(user_id);
CREATE INDEX idx_list_collaborators_status ON list_collaborators(status);
```

**Поля:**
- `id` - уникальный идентификатор записи
- `list_id` - ID списка
- `user_id` - ID приглашённого пользователя
- `role` - роль: `view` (просмотр), `admin` (отмечание задач), `edit` (полное редактирование)
- `invited_by` - ID пользователя, который отправил приглашение
- `status` - статус приглашения: `pending`, `accepted`, `declined`
- `created_at`, `updated_at` - временные метки

#### Таблица `list_invites` (опционально, для истории)
Можно использовать `list_collaborators` со статусом `pending` для активных приглашений, но если нужна история всех приглашений (включая declined), можно создать отдельную таблицу.

**Решение:** Используем `list_collaborators` с фильтрацией по `status`. Если нужна полная история, добавляем таблицу позже.

### 1.2. Изменения в таблице `lists`

Добавляем поле `owner_id` для явного указания владельца:

```sql
ALTER TABLE lists 
ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

-- Миграция: для существующих списков owner_id = user_id
UPDATE lists SET owner_id = user_id WHERE owner_id IS NULL;
```

**Правило владения (важно):**
- `owner_id` — основной источник прав и идентичности владельца.
- `user_id` остаётся для совместимости, но в логике доступа приоритет у `owner_id`.
- При конфликте (редкий кейс) считаем владельцем `owner_id`.

### 1.3. Публичные профили пользователей (обязательно для инвайтов)

Чтобы безопасно находить пользователей по email, нужна отдельная таблица публичных профилей.
Клиент не должен искать пользователей напрямую в `auth.users`.

```sql
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Простейшие RLS политики: пользователи видят профили всех (или можно ограничить до collaborators)
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Profiles are readable"
  ON public.user_profiles FOR SELECT
  USING (true);
```

**Синхронизация профилей:**  
При регистрации/логине пользователь создаёт/обновляет запись в `user_profiles`.

### 1.4. Row Level Security (RLS) политики

#### Для таблицы `lists`:
```sql
-- Владелец видит свои списки
CREATE POLICY "Users can view own lists"
  ON lists FOR SELECT
  USING (auth.uid() = user_id OR auth.uid() = owner_id);

-- Участники видят общие списки
CREATE POLICY "Collaborators can view shared lists"
  ON lists FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM list_collaborators
      WHERE list_collaborators.list_id = lists.id
      AND list_collaborators.user_id = auth.uid()
      AND list_collaborators.status = 'accepted'
    )
  );

-- Владелец может создавать/редактировать/удалять свои списки
CREATE POLICY "Owners can manage own lists"
  ON lists FOR ALL
  USING (auth.uid() = owner_id OR auth.uid() = user_id);

-- Участники с ролью 'edit' могут редактировать общие списки
CREATE POLICY "Editors can update shared lists"
  ON lists FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM list_collaborators
      WHERE list_collaborators.list_id = lists.id
      AND list_collaborators.user_id = auth.uid()
      AND list_collaborators.status = 'accepted'
      AND list_collaborators.role = 'edit'
    )
  );
```

#### Для таблицы `tasks`:
```sql
-- Владелец списка видит задачи
CREATE POLICY "Owners can view tasks"
  ON tasks FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM lists
      WHERE lists.id = tasks.list_id
      AND (lists.user_id = auth.uid() OR lists.owner_id = auth.uid())
    )
  );

-- Участники видят задачи в общих списках
CREATE POLICY "Collaborators can view tasks in shared lists"
  ON tasks FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM list_collaborators
      JOIN lists ON lists.id = list_collaborators.list_id
      WHERE list_collaborators.list_id = tasks.list_id
      AND list_collaborators.user_id = auth.uid()
      AND list_collaborators.status = 'accepted'
    )
  );

-- Владелец может управлять задачами
CREATE POLICY "Owners can manage tasks"
  ON tasks FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM lists
      WHERE lists.id = tasks.list_id
      AND (lists.user_id = auth.uid() OR lists.owner_id = auth.uid())
    )
  );

-- Участники с ролью 'admin' или 'edit' могут создавать/обновлять задачи
CREATE POLICY "Collaborators can manage tasks"
  ON tasks FOR INSERT, UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM list_collaborators
      WHERE list_collaborators.list_id = tasks.list_id
      AND list_collaborators.user_id = auth.uid()
      AND list_collaborators.status = 'accepted'
      AND list_collaborators.role IN ('admin', 'edit')
    )
  );

-- Участники с ролью 'edit' могут удалять задачи
CREATE POLICY "Editors can delete tasks"
  ON tasks FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM list_collaborators
      WHERE list_collaborators.list_id = tasks.list_id
      AND list_collaborators.user_id = auth.uid()
      AND list_collaborators.status = 'accepted'
      AND list_collaborators.role = 'edit'
    )
  );
```

#### Для таблицы `list_collaborators`:
```sql
-- Владелец списка может управлять участниками
CREATE POLICY "Owners can manage collaborators"
  ON list_collaborators FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM lists
      WHERE lists.id = list_collaborators.list_id
      AND (lists.user_id = auth.uid() OR lists.owner_id = auth.uid())
    )
  );

-- Пользователь может видеть свои приглашения
CREATE POLICY "Users can view own invitations"
  ON list_collaborators FOR SELECT
  USING (auth.uid() = user_id);

-- Пользователь может принимать/отклонять свои приглашения
CREATE POLICY "Users can update own invitations"
  ON list_collaborators FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
```

---

## 1.5. Серверный эндпоинт для приглашений (Edge Function / RPC)

Критично, чтобы приглашения создавались **на сервере**, а не напрямую с клиента.
Причины: защита от спама, отсутствие доступа к `auth.users`, валидация прав.

**Функция `invite_to_list` должна:**
- Проверить, что инициатор — владелец списка
- Найти пользователя по email в `user_profiles`
- Создать запись `list_collaborators` со статусом `pending`
- Возвращать понятные ошибки (`not_found`, `already_invited`, `not_owner`)

Псевдосигнатура:
```
invite_to_list(list_id, email, role) -> { ok, error?, collaborator? }
```

---

## 2. Изменения в типах TypeScript

### 2.1. Новые типы в `types.ts`

```typescript
// Роль участника списка
export type ListRole = 'view' | 'admin' | 'edit';

// Статус приглашения
export type InviteStatus = 'pending' | 'accepted' | 'declined';

// Участник списка
export interface ListCollaborator {
  id: string;
  listId: string;
  userId: string;
  role: ListRole;
  invitedBy: string;
  status: InviteStatus;
  createdAt: string;
  updatedAt: string;
  // Опциональные поля для UI (загружаются отдельно)
  userName?: string;
  userEmail?: string;
  userPicture?: string;
}

// Расширенный интерфейс List
export interface List {
  id: string;
  name: string;
  color: string;
  textColor: string;
  position: number;
  userId?: string;
  ownerId?: string; // Новое поле - явный владелец
  isShared?: boolean; // Вычисляемое поле - есть ли участники
  collaborators?: ListCollaborator[]; // Опционально - для UI
}
```

### 2.2. Типы для Supabase (snake_case)

В `context/types/supabaseTypes.ts`:

```typescript
export interface SupabaseListCollaboratorRow {
  id: string;
  list_id: string;
  user_id: string;
  role: 'view' | 'admin' | 'edit';
  invited_by: string;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
  updated_at: string;
}

export interface SupabaseListRow {
  id: string;
  name: string;
  color: string;
  text_color?: string | null;
  textColor?: string | null;
  position?: number | null;
  user_id?: string | null;
  owner_id?: string | null; // Новое поле
}
```

### 2.3. Типы профилей

```typescript
export interface UserProfile {
  id: string;
  email: string;
  fullName?: string | null;
  avatarUrl?: string | null;
}
```

---

## 3. Изменения в локальной БД (Dexie)

### 3.1. Обновление схемы в `db.ts`

```typescript
(this as Dexie).version(24).stores({
  tasks: 'id, listId, dueDate',
  lists: 'id, name, ownerId', // Добавляем индекс по ownerId
  habits: 'id, userId, startDate',
  syncQueue: 'id, timestamp, table, type',
  listCollaborators: 'id, listId, userId, status', // Новая таблица
  userProfiles: 'id, email', // Профили для локального отображения
});
```

### 3.2. Новые функции для работы с участниками

В `db.ts`:

```typescript
// Получить участников списка локально
export const getLocalListCollaborators = async (listId: string): Promise<ListCollaborator[]> => {
  if (!isDbAvailable()) return [];
  try {
    return await db.table('listCollaborators')
      .where('listId').equals(listId)
      .toArray();
  } catch (error) {
    logger.error('Failed to get local list collaborators', error, 'db');
    return [];
  }
};

// Сохранить участников списка локально
export const saveLocalListCollaborators = async (collaborators: ListCollaborator[]): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    await db.table('listCollaborators').bulkPut(collaborators);
  } catch (error) {
    logger.error('Failed to save local list collaborators', error, 'db');
  }
};
```

---

## 4. Новый хук `useListCollaboration`

Создать `context/hooks/useListCollaboration.ts`:

### 4.1. Функциональность хука

- `inviteUser(listId, email, role)` - пригласить пользователя по email
- `acceptInvite(inviteId)` - принять приглашение
- `declineInvite(inviteId)` - отклонить приглашение
- `updateCollaboratorRole(listId, userId, newRole)` - изменить роль участника (только владелец)
- `removeCollaborator(listId, userId)` - удалить участника (только владелец)
- `getListCollaborators(listId)` - получить список участников
- `getUserInvites()` - получить входящие приглашения текущего пользователя
- `getListRole(listId, userId)` - получить роль пользователя в списке (для проверки прав)
 - `getProfileByEmail(email)` - поиск профиля (через серверную функцию, не напрямую)

### 4.2. Проверка прав доступа

Вспомогательные функции:

```typescript
// Проверить, может ли пользователь редактировать список
const canEditList = (list: List, userId: string, collaborators: ListCollaborator[]): boolean => {
  if (list.ownerId === userId || list.userId === userId) return true;
  const collab = collaborators.find(c => c.userId === userId && c.status === 'accepted');
  return collab?.role === 'edit';
};

// Проверить, может ли пользователь управлять задачами (создавать/отмечать)
const canManageTasks = (list: List, userId: string, collaborators: ListCollaborator[]): boolean => {
  if (list.ownerId === userId || list.userId === userId) return true;
  const collab = collaborators.find(c => c.userId === userId && c.status === 'accepted');
  return collab?.role === 'admin' || collab?.role === 'edit';
};

// Проверить, может ли пользователь удалять задачи
const canDeleteTasks = (list: List, userId: string, collaborators: ListCollaborator[]): boolean => {
  if (list.ownerId === userId || list.userId === userId) return true;
  const collab = collaborators.find(c => c.userId === userId && c.status === 'accepted');
  return collab?.role === 'edit';
};
```

---

## 5. Изменения в существующих хуках

### 5.1. `useLists.ts`

- При создании списка устанавливать `ownerId = userId`
- При загрузке списков загружать также участников (или делать отдельный запрос)
- При удалении списка каскадно удалять участников (через CASCADE в БД)
 - Любые проверки прав — через `ownerId` как источник истины

### 5.2. `useTasks.ts`

- Добавить проверки прав перед операциями:
  - `addTask` - проверка `canManageTasks`
  - `updateTask` - проверка `canManageTasks`
  - `deleteTask` - проверка `canDeleteTasks`
  - `toggleTaskCompletion` - проверка `canManageTasks`

### 5.3. `useDataLoading.ts`

- При загрузке списков пользователя также загружать:
  - Списки, где пользователь является участником (`list_collaborators` с `status = 'accepted'`)
  - Входящие приглашения (`list_collaborators` с `status = 'pending'` и `user_id = currentUserId`)
 - Подтягивать профили участников (по `user_profiles`) для UI

### 5.4. `useRealtime.ts`

- Добавить подписку на изменения `list_collaborators`:
  - При добавлении/обновлении участника обновлять локальное состояние
  - При принятии приглашения загружать список и его задачи
  - При удалении участника удалять список из локального состояния (если текущий пользователь был удалён)
 - Опционально подписка на `user_profiles` для обновлений имени/аватара

---

## 6. UI компоненты

### 6.1. Новый экран `ListCollaborationScreen.tsx`

Экран настроек совместной работы для списка:
- Список текущих участников с их ролями
- Кнопка "Пригласить пользователя"
- Возможность изменить роль участника (для владельца)
- Возможность удалить участника (для владельца)
- Индикация собственной роли

### 6.2. Компонент `InviteUserDialog.tsx`

Модальное окно для приглашения:
- Поле ввода email
- Выбор роли (view/admin/edit)
- Валидация email и проверка, что пользователь зарегистрирован
- Отправка приглашения

### 6.3. Компонент `CollaboratorList.tsx`

Список участников с возможностью управления:
- Аватар, имя, email участника
- Роль (с возможностью изменения для владельца)
- Кнопка удаления (для владельца)
- Статус приглашения (pending/accepted)

### 6.4. Компонент `InvitesList.tsx`

Список входящих приглашений (можно добавить в ProfileScreen или отдельный экран):
- Список приглашений со статусом `pending`
- Кнопки "Принять" / "Отклонить"
- Информация о списке и пригласившем пользователе

### 6.5. Изменения в `EditListDialog` (ListsScreen.tsx)

Добавить кнопку "Управление участниками" / "Collaboration", которая открывает `ListCollaborationScreen`.

### 6.6. Индикация общих списков

В `ListsScreen.tsx` и `ListDetailScreen.tsx`:
- Иконка/бейдж "Shared" для общих списков
- Показ количества участников
- Визуальное отличие общих списков

### 6.7. Ограничения UI по правам

В `ListDetailScreen.tsx` и `AddTaskScreen.tsx`:
- Скрывать/дизейблить кнопки удаления задач, если нет прав `edit`
- Скрывать кнопку редактирования списка, если нет прав `edit`
- Показывать подсказки о правах доступа

---

## 7. Интеграция с существующей архитектурой

### 7.1. Local-First подход

- Участники и приглашения хранятся локально в Dexie
- Оптимистичные обновления при приглашении/принятии
- Синхронизация через очередь при офлайне
- Realtime подписки для мгновенных обновлений
 - **Shared‑lists должны храниться локально так же, как и собственные**
 - При офлайне операции над shared‑lists кладутся в syncQueue, но проверяются на клиенте по роли

### 7.2. Проверка прав на клиенте и сервере

- **Клиент:** проверка прав перед показом UI и выполнением операций (для UX)
- **Сервер:** RLS политики гарантируют безопасность на уровне БД

### 7.3. Обработка конфликтов

- При изменении роли участника используется timestamp-based разрешение конфликтов
- При параллельном редактировании списка/задач - стандартная логика мерджа

---

## 8. План реализации (поэтапно)

### Этап 1: Базовая инфраструктура (1-2 дня)
1. ✅ Создать миграции Supabase (таблицы, RLS)
2. ✅ Обновить типы TypeScript
3. ✅ Обновить схему Dexie
4. ✅ Создать mapper‑ы для `ListCollaborator`
5. ✅ Создать `user_profiles` таблицу и синхронизацию профиля
6. ✅ Добавить серверный эндпоинт для инвайтов (Edge Function / RPC)

**Статус:** Этап 1 выполнен (таблицы, RLS, owner_id, политики).

### Этап 2: Хук и логика (2-3 дня)
5. ✅ Создать `useListCollaboration` хук
6. ✅ Добавить проверки прав в `useTasks` и `useLists`
7. ✅ Обновить `useDataLoading` для загрузки участников и приглашений
8. ✅ Обновить `useRealtime` для подписок на `list_collaborators`

**Статус:** Этап 2 (Edge Function `invite_to_list`) реализован и задеплоен.

### Этап 3: UI компоненты (2-3 дня)
9. ✅ Создать `ListCollaborationScreen`
10. ✅ Создать `InviteUserDialog`
11. ✅ Создать `CollaboratorList`
12. ✅ Создать `InvitesList`
13. ✅ Интегрировать в `EditListDialog` и `ListsScreen`

### Этап 4: Интеграция и тестирование (2-3 дня)
14. ✅ Добавить индикацию общих списков
15. ✅ Добавить ограничения UI по правам
16. ✅ Тестирование всех сценариев:
    - Приглашение пользователя
    - Принятие/отклонение приглашения
    - Изменение ролей
    - Удаление участников
    - Real-time синхронизация
    - Офлайн режим
    - Проверка прав доступа

### Этап 5: Полировка (1-2 дня)
17. ✅ Улучшение UX (подсказки, анимации, обработка ошибок)
18. ✅ Документация и обновление инструкций
19. ✅ Финальное тестирование

**Общее время:** ~8-13 дней разработки

---

## 12. Детальный технический план (для реализации агентами)

Ниже — расширенный, шаг‑за‑шагом план с техническими задачами.

### Этап 0 — Подготовка
1. Актуализировать схему Supabase и определить формат ролей (`view/admin/edit`).
2. Проверить текущую Local‑First архитектуру и точки загрузки данных (useDataLoading, useSync).
3. Зафиксировать правила владения списком: `owner_id` — источник истины.

### Этап 1 — БД и безопасность
1. Создать таблицу `user_profiles` + RLS на чтение.
2. Создать таблицу `list_collaborators` + индексы + RLS.
3. Добавить `owner_id` в `lists` и миграцию существующих данных.
4. Проверить/обновить RLS политики для `lists` и `tasks`.
5. Добавить миграции в `supabase/migrations/`.

### Этап 2 — Серверная логика инвайтов
1. Создать Edge Function / RPC `invite_to_list`.
2. Валидации:
   - список существует
   - инициатор является владельцем
   - пользователь найден по email в `user_profiles`
   - не существует активного `pending` инвайта
3. Создать запись `list_collaborators` со статусом `pending`.
4. Возвращать ошибки `not_found`, `not_owner`, `already_invited`.

### Этап 3 — Типы и маппинг
1. Добавить `UserProfile`, `ListCollaborator` в `types.ts`.
2. Добавить `SupabaseUserProfileRow`, `SupabaseListCollaboratorRow` в `context/types/supabaseTypes.ts`.
3. Обновить `mapperService` для трансформаций.

**Статус:** Этап 3 выполнен (типы + мапперы).

### Этап 4 — Local‑DB (Dexie)
1. Обновить `db.ts` (version bump).
2. Добавить таблицы `listCollaborators` и `userProfiles`.
3. Добавить функции чтения/записи локальных профилей и участников.

**Статус:** Этап 4 выполнен (Dexie схема + функции).

### Этап 5 — Хук `useListCollaboration`
1. `inviteUser(email, role)` → вызов серверного эндпоинта.
2. `acceptInvite(inviteId)` / `declineInvite(inviteId)` → обновление статуса.
3. `updateCollaboratorRole`, `removeCollaborator` → только owner.
4. `getListCollaborators`, `getUserInvites`, `getListRole`.
5. Офлайн режим: операции в `syncQueue` + optimistic UI.

**Статус:** Этап 5 выполнен (хук + базовая офлайн‑очередь).

### Этап 6 — Интеграция в существующие хуки
1. `useLists`: `ownerId`, `isShared`, collaborators.
2. `useTasks`: проверки прав по роли.
3. `useDataLoading`: загрузка shared‑lists, invites, userProfiles.
4. `useRealtime`: подписка на `list_collaborators` (+ optional `user_profiles`).

**Статус:** Этап 6 выполнен (интеграция в хуки).

### Этап 7 — UI
1. Экран `ListCollaborationScreen`.
2. `InviteUserDialog`.
3. `CollaboratorList`.
4. `InvitesList` (в Profile или отдельный экран).
5. Индикация shared‑листов (badge, count, icon).
6. Ограничения UI по роли.

**Статус:** Этап 7 выполнен (минимальный UI: модалка для коллаборации + инвайты в профиле + shared badge).

### Этап 8 — Offline и конфликты
1. Проверка сценариев invite/accept/decline офлайн.
2. Мердж конфликтов по timestamp (last‑write).
3. Убедиться, что shared‑lists кэшируются как собственные.

### Этап 9 — Полировка и UX
1. Сообщения ошибок (not_found, no_permission, already_invited).
2. Уведомления о новых инвайтах (badge/realtime).
3. Улучшенные состояния загрузки.

### Этап 10 — Тесты и документация
1. Тесты `useListCollaboration`.
2. Smoke‑tests ролей и RLS.
3. Обновить `instructions/*` и `docs/*`.

---

## 9. Важные моменты

### 9.1. Проверка существования пользователя

При приглашении по email нужно:
1. Проверить, что пользователь зарегистрирован в системе (через Supabase Auth или отдельную таблицу `user_profiles`)
2. Если пользователь не найден - показать сообщение "Пользователь с таким email не найден"
3. Если найден - создать запись в `list_collaborators` со статусом `pending`

**Вариант реализации:**
- Использовать серверный эндпоинт (Edge Function / RPC)
- Искать пользователя по email в `user_profiles`

### 9.2. Уведомления о приглашениях

- Можно использовать Supabase Realtime для отправки уведомлений
- Или создать отдельную таблицу `notifications` для системных уведомлений
- В перспективе - email‑уведомления через Supabase Edge Functions

### 9.3. Производительность

- При загрузке списков не загружать всех участников сразу (ленивая загрузка)
- Кэшировать роли участников в локальном состоянии
- Использовать мемоизацию для проверок прав

### 9.4. Безопасность

- Все проверки прав дублируются на сервере (RLS)
- Email валидируется на клиенте и сервере
- Защита от спама приглашений (rate limiting в будущем)
- Инвайты создаются только на сервере

---

## 10. Документация

После реализации обновить:
- `instructions/architecture-state.md` - добавить раздел про совместную работу
- `instructions/tasks-habits-domain.md` - добавить раздел про права доступа
- `instructions/sync-offline.md` - добавить раздел про синхронизацию участников
- `WELCOME.md` - добавить описание фичи
- `Analysis.md` - обновить оценку с учётом новой функциональности

---

## 11. Будущие улучшения

- Email‑уведомления о приглашениях
- Комментарии к задачам (для общих списков)
- История изменений (кто что изменил)
- Групповые приглашения
- Шаблоны прав доступа
- Экспорт/импорт списков с участниками

---

**Готово к реализации!** 🚀

# Чек-лист реализации совместной работы над списками

**Актуализировано:** 2026-02-04. Отражена текущая реализация: миграции в репозитории, UI в виде `ListCollaborationDialog` (ListsScreen) и блока приглашений в ProfileScreen, обогащение участников профилями (имя/email).

---

## Подготовка

- [x] Прочитать `collaboration-plan.md` полностью
- [x] Изучить `collaboration-architecture.md` для понимания схемы
- [ ] Убедиться, что есть доступ к Supabase Dashboard для создания миграций

---

## Этап 1: Базовая инфраструктура

### База данных
- [x] Создать миграцию для таблицы `user_profiles` (поиск пользователей по email)
- [x] Создать миграцию для таблицы `list_collaborators`
- [x] Добавить поле `owner_id` в таблицу `lists`
- [x] Создать индексы для `list_collaborators`
- [x] Настроить RLS политики для `lists` (с учётом участников)
- [x] Настроить RLS политики для `tasks` (с учётом участников)
- [x] Настроить RLS политики для `list_collaborators` и `user_profiles`
- [x] Добавить политики INSERT/UPDATE для `user_profiles` (миграция `20260204100000_user_profiles_insert_update_policies.sql`) и вызов upsert профиля при входе в `useAuth` (ensureUserProfile)
- [ ] Протестировать RLS политики вручную через Supabase Dashboard

### Типы TypeScript
- [x] Добавить `ListRole` в `types.ts`
- [x] Добавить `InviteStatus` в `types.ts`
- [x] Добавить `ListCollaborator` интерфейс в `types.ts` (в т.ч. `userName`, `userEmail`, `userPicture`, `invitedByName`)
- [x] Обновить `List` интерфейс (добавить `ownerId`, `isShared`, `collaborators?`)
- [x] Добавить `SupabaseListCollaboratorRow` в `context/types/supabaseTypes.ts`
- [x] Добавить `SupabaseUserProfileRow` в `context/types/supabaseTypes.ts`
- [x] Обновить `SupabaseListRow` (добавить `owner_id`)

### Локальная БД (Dexie)
- [x] Обновить версию схемы Dexie (сейчас 25)
- [x] Добавить таблицу `listCollaborators` в схему
- [x] Добавить таблицу `userProfiles` в схему
- [ ] Добавить индекс `ownerId` для таблицы `lists` (опционально)
- [x] Создать функции `getLocalListCollaborators`, `saveLocalListCollaborators`, `getLocalListCollaborator`, `getLocalUserInvites` в `db.ts`
- [x] Создать функции для `userProfiles` (`getLocalUserProfileById`, `getLocalUserProfileByEmail`, `saveLocalUserProfiles`)

### Mapper сервисы
- [x] Добавить `mapSupabaseCollaboratorToApp` в `mapperService.ts`
- [x] Добавить `mapSupabaseProfileToApp` в `mapperService.ts`
- [x] Обновить `mapSupabaseListToAppList` для обработки `owner_id`
- [x] Обновить `mapAppListToSupabaseList` для обработки `ownerId`
- *Примечание:* запись в `list_collaborators` создаётся через Edge Function `invite_to_list`, отдельный `mapAppCollaboratorToSupabase` не требуется.*

---

## Этап 2: Хуки и логика

### Новый хук `useListCollaboration`
- [x] Создать файл `context/hooks/useListCollaboration.ts`
- [x] Реализовать `inviteUser(listId, email, role)` (через Edge Function)
- [x] Реализовать `acceptInvite(inviteId)`
- [x] Реализовать `declineInvite(inviteId)`
- [x] Реализовать `updateCollaboratorRole(listId, userId, newRole)`
- [x] Реализовать `removeCollaborator(listId, userId)`
- [x] Реализовать `getListCollaborators(listId)` с подгрузкой профилей (имя/email)
- [x] Реализовать `getUserInvites()` с подгрузкой имён пригласивших (`invitedByName`)
- [x] Реализовать `getListRole(listId, userId)`
- [x] Реализовать `getProfileByEmail(email)`
- [x] Проверка существования пользователя по email (на сервере в Edge Function)
- [x] Обработка ошибок и логирование
- [x] Офлайн: операции в syncQueue, обогащение из локальных профилей

### Вспомогательные функции проверки прав
- [x] Логика проверок реализована в `useLists.ts` (`canEditList`) и `useTasks.ts` (`canManageTasksForList`, `canDeleteTasksForList`) через `getListRole`
- [x] Вынесено в `utils/listPermissions.ts` (`canEditList`, `canManageTasks`, `canDeleteTasks`, `canViewList`, `isListOwner`); используется в useLists и useTasks

### Обновление существующих хуков
- [x] Обновить `useLists.ts`:
  - [x] Устанавливать `ownerId` при создании списка
  - [x] Добавить проверку прав перед `updateList` и `deleteList` (`canEditList`)
- [x] Обновить `useTasks.ts`:
  - [x] Добавить проверку `canManageTasks` перед `addTask`, `updateTask`, `toggleTaskCompletion`
  - [x] Добавить проверку `canDeleteTasks` перед `deleteTask`
- [x] Обновить `useDataLoading.ts`:
  - [x] Загружать списки, где пользователь является участником (shared)
  - [x] Загружать входящие приглашения и участников по спискам
  - [x] Сохранять участников и профили в Dexie для офлайна
- [x] Обновить `useRealtime.ts`:
  - [x] Подписка на `list_collaborators`
  - [x] Обработка INSERT/UPDATE/DELETE, обновление локального кэша
  - [x] При принятии приглашения — перезагрузка данных; при удалении участника — убрать список из state
- [x] Исправить `carryOverTasks`: загрузка listIds из Supabase (own + shared), без зависимости от несуществующей переменной

### Интеграция в AppContext
- [x] Добавить `useListCollaboration` в `AppContext.tsx`
- [x] Экспортировать все методы коллаборации через контекст

---

## Этап 3: UI компоненты

*Реализация: отдельного экрана `ListCollaborationScreen` нет — используется модальное окно `ListCollaborationDialog` внутри `ListsScreen`. Входящие приглашения — блок в `ProfileScreen`.*

### Основные компоненты
- [x] Функциональность экрана коллаборации реализована в `ListCollaborationDialog` (ListsScreen.tsx):
  - [x] Список участников с ролями и статусом
  - [x] Кнопка/блок приглашения по email
  - [x] Управление ролями (для владельца)
  - [x] Удаление участников (для владельца)
- [x] Приглашение по email: поле email, выбор роли (view/admin/edit), отправка через `inviteUser`
- [x] Участники отображаются с именем/email из `user_profiles` (при наличии)
- [x] Входящие приглашения в ProfileScreen:
  - [x] Список приглашений (pending)
  - [x] Название списка, роль, «Invited by …» (из профиля пригласившего)
  - [x] Кнопки «Принять» / «Отклонить»

### Интеграция в существующие экраны
- [x] Обновить `ListsScreen.tsx`:
  - [x] Индикация общих списков (бейдж Shared для не-владельца)
  - [ ] Показывать количество участников (опционально)
- [x] В `EditListDialog` (ListsScreen): кнопка «Управление участниками» → открывает `ListCollaborationDialog`
- [x] Обновить `ListDetailScreen.tsx`:
  - [x] Индикация общих списков (бейдж Shared в шапке)
  - [x] Скрывать/дизейблить кнопки по правам доступа (FAB «Add task», редактирование/удаление задач, подзадачи — по canManageTasks/canDeleteTasks)
- [x] Обновить `AddTaskScreen.tsx`:
  - [x] Скрывать/дизейблить элементы по правам: баннер и блокировка Save при view-only, кнопка Delete задачи только при canDeleteTasks

### Визуальные улучшения
- [x] Добавить иконки/обозначения для ролей (view 👁, admin ✓, edit ✎) и подсказки в ListCollaborationDialog
- [x] Индикация статуса приглашения (pending/accepted) в списке участников
- [x] В заголовке диалога участников показывать количество: «Collaborators (n)»
- [ ] Анимации при добавлении/удалении участников
- [ ] Доп. подсказки о правах доступа (tooltips) в других экранах

---

## Этап 4: Тестирование

### Функциональное тестирование
- [ ] Приглашение пользователя:
  - [ ] Валидный email существующего пользователя
  - [ ] Невалидный email
  - [ ] Email несуществующего пользователя
  - [ ] Выбор разных ролей
- [ ] Принятие/отклонение приглашения
- [ ] Управление участниками (роль, удаление), синхронизация
- [ ] Проверка прав по ролям (view / admin / edit / owner)
- [ ] Real-time: изменения задач и участников
- [ ] Офлайн: очередь, синхронизация после восстановления

### Тестирование безопасности
- [ ] RLS: участник не редактирует список без прав, не удаляет задачи без edit, нельзя пригласить себя
- [ ] Клиент: UI скрывает недоступные действия, запрещённые действия блокируются

---

## Этап 5: Полировка и документация

### Улучшение UX
- [x] Loading при загрузке участников/приглашений
- [x] Улучшить сообщения об ошибках (маппинг кодов Edge Function: user_not_found, already_invited, not_owner и т.д. в понятный текст)
- [x] Подтверждения для удаления участника и для отклонения приглашения
- [ ] Ленивая загрузка участников (сейчас загружаются при открытии диалога)

### Документация
- [x] Обновить `instructions/architecture-state.md` (раздел о совместной работе и listPermissions)
- [x] Обновить `instructions/tasks-habits-domain.md` (ownerId, роли, ссылка на COLLABORATION)
- [x] Обновить `instructions/sync-offline.md` (list_collaborators в Realtime и syncQueue)
- [x] Создать `docs/COLLABORATION.md` с описанием фичи для пользователей и разработчиков
- [ ] Обновить `WELCOME.md` / `Analysis.md` (по желанию)

### Финальная проверка
- [x] Код проходит линтер
- [x] Типы TypeScript в порядке
- [ ] Тесты (если есть) проходят
- [ ] Проверка на мобильных и в разных браузерах

---

## Готово к релизу

После завершения оставшихся пунктов:
- [ ] Создать PR с описанием изменений
- [ ] Code review
- [ ] Тестирование в staging
- [ ] Деплой в production

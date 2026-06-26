# Термоядерный аудит качества кода — `todolnik/`

> Сводный отчёт пяти параллельных глубоких аудитов: `App.tsx` + точка входа, слой данных/синхронизации/офлайн, UI-компоненты и экраны, безопасность и деплой, тестирование. Все находки сгруппированы по уровню критичности и дедуплицированы. Каждая находка имеет ссылку `файл:строка`.

## 0. TL;DR

Приложение богато функционально, недавнее ужесточение Supabase RLS (P0.1–P0.4) выполнено качественно, `.env.local` никогда не коммитился (история git чиста), продукт пригоден к выпуску. Но под капотом накопился серьёзный долг по **потере данных**, **архитектуре**, **безопасности**, **тестам** и **доступности**, который начнёт умножаться очень быстро. Три самых больших класса риска:

1. **Тихая потеря данных в слое синхронизации** — ✅ CR-1–CR-5 исправлены (мьютекс, DLQ, порядок в батче, сохранение очереди при сбое токена, column-limited sync + `merge_task_completion` RPC).
2. **Поверхность атаки на цепочку поставок + заголовки** — Tailwind Play CDN, Google Fonts, importmap React/Supabase/Dexie/uuid/lodash с `aistudiocdn.com`/`esm.sh`/`unpkg.com` без SRI; ни одного CSP/HSTS/Referrer-Policy/Permissions-Policy ни на одном целевом окружении; HTTPS-блок и редирект в nginx закомментированы.
3. **Архитектура «бог-компонентов»** — `App.tsx` 1319 строк, `AppContext.tsx` 1261, `useAuth.ts` 1317, `AddTaskScreen.tsx` 3758, `HabitsScreen.tsx` 2319, `TasksScreen.tsx` 1979, `HabitItem.tsx` 1582. Каждый класс багов ниже усилен размером файлов.

Статистика:

| Поверхность | Реальность |
|---|---|
| Исходных файлов в скоупе | ~80 (TypeScript/TSX) |
| Размер `App.tsx` | 1319 строк |
| Файлов с тестами | **2** (только `utils/dateUtils.test.ts` + `utils/validation.test.ts`) |
| Покрыто файлов тестами | 2 из ~80 (≈2.5 %) |
| CI workflows | **нет** (`.github/workflows` отсутствует) |
| Шаг `tsc --noEmit` | нет |
| ESLint / Prettier / Husky | не установлены |
| `vitest.setup.ts` | пуст (всё закомментировано) |
| Компонентов в `React.memo` | **0** |
| Вызовов `alert(...)` | 19 |
| `console.log` в продакшен-коде | несколько подтверждённых случаев |
| `as any` / `// @ts-ignore` | десятки |
| URL/anon-ключ Supabase в бандле | ✅ корректно (защищены RLS) |
| `.env.local` когда-либо коммитился | ❌ никогда (проверено через `git log --all --full-history`) |
| RLS на `lists`/`tasks`/`error_logs`/`ui_state` | ✅ корректно ограничены |
| RLS на `user_profiles` | ⚠️ `USING (true)` — энумерация всех email |
| Оценка заголовков по площадкам | nginx D-, .htaccess D-, Netlify F, Vercel F |

---

## 1. CRITICAL — исправить до следующего деплоя

### CR-1. Нет мьютекса на очереди синхронизации → тихая потеря данных ✅ Исправлено
`context/hooks/useSync.ts` (коммит `c6a66a2`).

> **Статус:** ✅ `flushInFlightRef` + `navigator.locks.request('todolnik-sync', …)`.

Четыре независимых триггера вызывают `syncPendingOperations()` одновременно **без in-flight-guard'а, без Web Lock, без кросс-табной сериализации**. Два параллельных flush'а читают одни и те же строки очереди, оба вызывают `insert/update/delete` к Supabase, проигравший ловит 404/409 → засчитывается как сбой → ретраится → в итоге дропается на `MAX_RETRIES = 3` (`:154-165`). Вместе с CR-2 это тихо теряет правки пользователя.

**Фикс:** обернуть весь flush в `navigator.locks.request('todolnik-sync', …)` для кросс-табной защиты + добавить per-process `isFlushingRef`.

### CR-2. После 3 ретраев операции навсегда отбрасываются — нет DLQ, нет уведомления пользователя ✅ Исправлено
`context/hooks/useSync.ts`, `db.ts` (`syncFailedQueue`), `Header.tsx`, `ProfileScreen.tsx` (коммит `c6a66a2`).

> **Статус:** ✅ DLQ в IndexedDB, `isRetryableError`, кэп 7 дней для retryable, бейдж и «Retry» в UI.

```ts
if (updatedOp.retries >= MAX_RETRIES) {
  logger.error('Operation failed after 3 retries, removing', operation, 'useSync');
  await removeFromSyncQueue(operation.id);
  return { success: false, operation };
}
```

`syncStatus` переключается обратно в `'synced'`, хотя правка пользователя выкинута. `isRetryableError` (`utils/retry.ts`) корректно консервативен для прямых CRUD-путей, но **не используется внутри `useSync.ts`** — поэтому даже временная сетевая ошибка засчитывается к лимиту.

**Фикс:** хранить упавшие операции в отдельном «нужно внимание» сторе, привязанном к user id; показывать счётчик в UI; различать ретраябельные и жёсткие ошибки; кэп по *времени*, а не по количеству ретраев для ретраябельных.

### CR-3. Очередь синхронизации обрабатывается параллельно в пределах батча → гонки delete-перед-insert ✅ Исправлено
`utils/syncQueueGrouping.ts`, `context/hooks/useSync.ts` (коммит `c6a66a2`).

> **Статус:** ✅ Группировка по `(table, entityKey)`, последовательно внутри группы, параллельно между группами.

```ts
for (const batch of batches) {
  await Promise.allSettled(batch.map(async (operation) => { ... }))
}
```

Пользователь создаёт задачу X → редактирует → удаляет (всё офлайн) — три операции попадают в один и тот же батч `BATCH_SIZE=5` и стартуют параллельно. DELETE может прилететь на сервер раньше INSERT (404), INSERT затем успешно проходит, задача воскресает на следующем pull'е.

**Фикс:** группировать очередь по `(table, id)` и обрабатывать каждую группу строго последовательно. Параллелить только между разными id.

### CR-4. `clearLocalData()` стирает очередь синхронизации при временном сбое обновления токена ✅ Исправлено
`context/hooks/useAuth.ts`, `db.ts` (коммит `c6a66a2`).

> **Статус:** ✅ `TOKEN_REFRESHED && !session` не чистит данные; при logout — `preservePendingSyncForUser` + `clearLocalData({ preserveSync: true })`.

```ts
if (event === 'TOKEN_REFRESHED' && !session) {
  ...
  clearLocalData().catch((error) => logger.error('clearLocalData failed', error, 'useAuth'));
  return;
}
```

Пользователь офлайн, редактирует 5 задач → 5 операций в очереди. Обновление токена сбоит (между рейсами, captive-portal) → очередь стёрта. Всё, что пользователь напечатал офлайн, потеряно.

**Фикс:** трактовать `TOKEN_REFRESHED && !session` как временное состояние, а не как logout. Чистить локальные данные только при явном logout'е, и даже тогда сначала переносить незавершённые операции в «нужно внимание» с привязкой к user id.

### CR-5. Массовые upsert'ы задач затирают несвязанные правки коллабораторов ✅ Исправлено
`context/services/taskSyncService.ts`, `context/hooks/useTasks.ts`, `context/AppContext.tsx`.

> **Статус:** ✅ `merge_task_completion` RPC для тогглов и bulk complete/uncomplete; reorder — только `{ id, position, updated_at }`; офлайн — column-limited patches в очередь.

`completeAllTasksInList`, `uncompleteAllTasksInList` и `updateTaskOrder` отправляют **полный** payload задачи (`completed_on`, `completed_by`, `acknowledged_by`, `title`, `details`, `reminder`, `images` и т.д.) для каждой затронутой строки. Триггер `tasks_merge_completion_on_update` (`supabase/migrations/20260224000000_*`) сливает только три completion-поля; **всё остальное — whole-row last-write-wins**. Коллаборатор, который редактирует заголовок задачи одновременно с вашим «reorder», видит свою правку молча откатанной.

Хуже: хардированный RPC `merge_task_completion` (`supabase/migrations/20260512170000_*`) определён и заблокирован, но grep по всему репо находит **ноль клиентских вызовов**. Клиент полагается исключительно на триггер.

**Фикс:** для update-операций на shared-списках отправлять только изменённые столбцы (`id` + изменённое поле + `updated_at`). Для completion-тогглов вызывать `supabase.rpc('merge_task_completion', …)` вместо upsert'а строки.

### CR-6. `taskToEdit` тихо перезаписывается при каждой мутации стора ✅ Исправлено
`App.tsx` (`taskToEditHydratedIdRef`, `isTaskEditStub`).

> **Статус:** ✅ Гидратация только для stub `{ id }` после refresh; realtime/sync больше не перезаписывает открытую форму.

```tsx
useEffect(() => {
    if (taskToEdit?.id && tasks.length > 0) {
        const currentTask = tasks.find(t => t.id === taskToEdit.id);
        if (currentTask) {
            if (!taskToEdit.title || currentTask !== taskToEdit) {
                setTaskToEdit(currentTask);
            }
        }
    }
}, [tasks, taskToEdit?.id]);
```

`tasks` пересобирается иммутабельно при каждом обновлении realtime/sync, поэтому `currentTask !== taskToEdit` верно при **каждом** изменении стора. Пока пользователь редактирует в `AddTaskScreen`, каждое событие BroadcastChannel/Realtime заменяет `taskToEdit` посреди правки → форма перемонтируется, in-flight-правки затёрты. Тот же компонент к тому же делает `setState` во время рендера (CR-7).

**Фикс:** запускать только когда меняется идентичность ссылочной задачи; гидрировать `taskToEdit` из id один раз, затем только на diff.

### CR-7. `setState` во время рендера — несколько мест в `App.tsx` и `TimeGoalModal` ✅ Исправлено
`App.tsx` (`authGateState` + `useEffect`), `components/TimeGoalModal.tsx`.

> **Статус:** ✅ Редиректы auth вынесены из `renderContent` в `useEffect`; таймер в модалке считает время через `useMemo`, `setIsRunning(false)` — в `useEffect`.

React 18 логирует *"Cannot update a component while rendering a different component"*; в Strict Mode это становится двойным вызовом-шумом; в плохом случае проваливается в бесконечные ререндеры.

**Фикс:** перенести все вызовы `navigateTo`/`setIsRunning` в `useEffect` с правильными зависимостями.

### CR-8. Модалку `subtaskToEdit` нельзя закрыть через нижнюю навигацию ✅ Исправлено
`App.tsx` (`navigateTo`, `handleHashChange`, `handlePopState`).

> **Статус:** ✅ `navigateTo` сбрасывает `subtaskToEdit`; hash `#editSubtask` обрабатывается в `hashchange`/`popstate`; history state всегда включает `subtaskToEdit: null` при переходе на основные view.

`handleEditSubtask` пушит `/#editSubtask` и сетит `subtaskToEdit`, но **никогда не сетит `view`**. Нажатие нижней навигации (`navigateTo('tasks')`) меняет URL, но не чистит `subtaskToEdit` — поэтому `EditSubtaskScreen` всё ещё отрендерен поверх `TasksScreen`. Единственный выход — `window.history.back()`. Также `'editSubtask'` не валидный `View`, поэтому валидатор hashchange на `:688` его не распознаёт.

**Фикс:** либо сделать `editSubtask` настоящим вариантом `View`, либо чистить `subtaskToEdit` в `navigateTo` для всех основных view.

### CR-9. Tailwind Play CDN + непинованный сторонний importmap в продакшене ✅ Исправлено
`tailwind.config.js`, `index.css`, `postcss.config.js`, `index.html`, `index.tsx`, `public/service-worker.js`.

> **Статус:** ✅ Tailwind компилируется локально через PostCSS/Vite; importmap и Play CDN удалены; React/Supabase/Dexie/uuid/lodash бандлятся из `node_modules`; мёртвый `importScripts(unpkg/dexie)` убран из service worker (уведомления используют нативный `indexedDB`).

### CR-10. Нет security-заголовков ни на одном целевом окружении
`nginx.conf:44-47` (3 устаревших заголовка, HTTPS-блок и редирект закомментированы на `:9-10, 51-80`), `.htaccess:38-42` (те же 3 устаревших), `netlify.toml` (нет блока `[[headers]]`), `vercel.json` (нет ключа `headers`).

Везде отсутствуют: `Content-Security-Policy`, `Strict-Transport-Security`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`. Устаревший `X-XSS-Protection: 1; mode=block` всё ещё установлен (Chrome убрал XSS Auditor в 2019, потому что сам фильтр включал side-channel-атаки).

Без HSTS и при закомментированном HTTPS-блоке nginx первое посещение по HTTP сливает bearer Supabase открытым текстом.

**Фикс:** добавить CSP, HSTS, Referrer-Policy, Permissions-Policy, COOP в `netlify.toml` `[[headers]]` и `vercel.json` `"headers": []`; раскомментировать nginx HTTPS-сервер и HTTP→HTTPS-редирект; убрать `X-XSS-Protection`. Subagent безопасности подготовил полные блоки заголовков в своём отчёте.

### CR-11. RLS на `user_profiles` позволяет энумерацию всех email
`supabase/migrations/20260204000000_add_list_collaboration.sql:21-24`

```sql
CREATE POLICY "Profiles are readable"
  ON public.user_profiles FOR SELECT
  USING (true);
```

Любой залогиненный пользователь может `select id, email, full_name, avatar_url from user_profiles` и выгрузить весь список email базы пользователей (GDPR PII). Edge-функция `invite_to_list` усугубляет это, протекая факт существования произвольного email через разные коды ошибок (`user_not_found` vs `cannot_invite_self`, `supabase/functions/invite_to_list/index.ts:104-109`) — вместе с `Access-Control-Allow-Origin: *` (`:4-7`) это уже CSV-масштабная энумерация.

**Фикс:** перенести email→user lookup в edge-функцию с `service_role` (после `auth.getUser()` валидации, которая уже выполняется), затем заменить read-all-политику на SELECT, ограниченный self-or-collaborator (конкретный SQL — в отчёте subagent'а безопасности). Унифицировать ответы `invite_to_list` так, чтобы неизвестный email возвращал тот же шейп, что и успех. Allow-list'ить origin'ы вместо `*`.

### CR-12. `vite.config.ts` инжектит `GEMINI_API_KEY` в клиентский бандл как спящий фут-ган
`vite.config.ts:22-23`

```ts
'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
```

Сегодня неактивно — ни один исходный файл не ссылается на `process.env.API_KEY`, поэтому Rollup не подставляет литерал и `dist/`-бандл чист (проверено). Но в момент, когда любой контрибьютор напишет `new GoogleGenAI({ apiKey: process.env.API_KEY })`, этот **серверного класса, тарифицируемый** Gemini-ключ уезжает в DevTools каждого посетителя навсегда.

**Фикс:** удалить обе строки `define`. Если Gemini когда-нибудь понадобится — проксировать через Supabase Edge Function, читающую `Deno.env.get('GEMINI_API_KEY')`. Обновить `.env.example` и `docs/DEPLOY.md`, чтобы они перестали инструктировать выставлять ключ.

### CR-13. Дрейф RLS-миграций: `user_is_editor_of_list` определена дважды с противоречащей ролью
`supabase/migrations/20260204500000_lists_rls_no_recursion.sql:36` проверяет `lc.role = 'edit'`; `supabase/migrations/20260204700000_fix_volatile_functions.sql:35` пересоздаёт ту же функцию с `lc.role = 'admin'`. Продакшен ведёт себя по тому, какая миграция применялась *последней*. Это открытый пункт P1.1 в вашем же `docs/supabase_plan.md`.

**Фикс:** удалить дубликат, оставить `'edit'` (роль, открываемая в UI).

### CR-14. OAuth-токены попадают в `error_logs` через `window.location.href`
`utils/logger.ts:183-196` отправляет `url = window.location.href` и полный user-agent в `error_logs`. Во время OAuth-callback'а `window.location.hash` содержит `#access_token=…&refresh_token=…`. `index.tsx:34-46` устанавливает `window.addEventListener('error', …)` *до* того, как Supabase парсит hash; любая ошибка в этом окне записывает bearer в `error_logs`. Тот же риск касается множества вызовов `logger.error` в `useAuth.ts` во время initialize (`:215, 251, 294, 319, 323, 356, 382, 407, 424, 439, 451, 454, 466, 475, 482, 501`).

RLS `error_logs` разрешает insert, но не select клиентам — но токены всё равно лежат в БД и видны любому с доступом к дашборду.

**Фикс в `logger.ts`:**

```ts
const url = (() => {
  try {
    const u = new URL(window.location.href);
    u.hash = '';
    u.search = '';
    return u.toString();
  } catch { return ''; }
})();
```

### CR-15. Habits-state никогда не чистится при logout → утекает между пользователями в одной табе
`context/hooks/useAuth.ts:1172-1186` (SIGNED_OUT), `:1284-1306` (logout), `:728-733` (token-refresh failure). Все три пути вызывают `setTasks([])`, `setLists([])`, `setUiState(defaultUiState)`, но `setHabits` деструктурирован (`:119`) и **никогда не вызван**. Habits пользователя A остаются видимыми (и записываемыми!) для первых кадров сессии пользователя B на общем устройстве.

**Фикс:** `setHabits([]);` во всех трёх местах.

### CR-16. Мёртвый слой IndexedDB: таблицы tasks/lists/habits определены, но никогда не пишутся
`db.ts:69-188` определяет `saveLocalTasks/Lists/Habits`. Grep по всему репо находит, что они **только определены, никогда не вызваны**. Реальный офлайн-кэш живёт целиком в `context/services/cacheService.ts` → `localStorage` (с лимитом 5 MB на origin). Когда тяжёлый пользователь упирается в `QuotaExceededError`, ошибка тихо проглатывается (`cacheService.ts:83-87`).

Так что офлайн-история гораздо слабее, чем притворяется слой данных. Версия схемы бампнута с 22 → 25 без промежуточной цепочки `.version(23).stores(...).upgrade(...)` (`db.ts:19-26`), поэтому пользователи на v22/v23 молча оказываются на v25 без upgrade-хука.

**Фикс:** решить сейчас — либо вшить `saveLocalTasks/Lists/Habits` в каждый CRUD/sync-путь и использовать Dexie для кэша (нормальный офлайн), либо удалить мёртвые таблицы и задокументировать, что кэш только в localStorage (и добавить пользовательский surface для "quota exceeded"). Добавить промежуточную цепочку `.version()`.

### CR-17. `deleteAccount` неполный — риск GDPR
`context/AppContext.tsx:1022-1038` удаляет только `tasks` и `lists`. Остаются: `habits`, строки `list_collaborators` (где пользователь — приглашённый), `ui_state`, объекты Storage `avatars/` + `task-images/` и **сам auth-пользователь** (клиентский SDK не имеет метода `deleteUser` — нужна Edge Function с `service_role`, вызывающая `auth.admin.deleteUser()`). Пользователь думает, что удалил аккаунт; может зайти снова и увидеть все свои habits.

**Фикс:** новая edge-функция `delete_account` с `service_role`, транзакционная, покрывающая все таблицы + Storage + auth.

---

## 2. HIGH

### Архитектура / Бог-компоненты

- **`App.tsx` 1319 строк с ~16 `useEffect`** делают роутинг, восстановление скролла, OAuth-bootstrap, модальное состояние, склейку browser-history. Рефакторить в хуки `useRouter`, `useAuthGuard`, `useScrollRestoration`, `useOAuthBootstrap` (`App.tsx:286-825, 859-1017, 1129-1311`).
- **`context/AppContext.tsx` 1261 строк** — единственный источник `tasks`, `lists`, `habits`, `user`, `sync state` и т.д.; каждое обновление фанаут'ится во всех потребителей, потому что ничего не мемоизировано. Разбить на доменные контексты.
- **`screens/AddTaskScreen.tsx` 3758 строк** содержит 9 встроенных диалогов, 20+ рефов, эффект DOM-мутации для monthly-day (`:994-1016`) и тройную цепочку iOS-фокуса setTimeout'ов, продублированную из `QuickAddTaskItem.tsx:19-77`. Разбить по фичам (TaskTitleField, ListSelector, RepeatPicker, ReminderPicker, MonthlyDayGrid, ImageAttachmentsField, BackInterceptor-hook, KeyboardAggressiveFocus-hook).
- **`screens/HabitsScreen.tsx` 2319, `screens/TasksScreen.tsx` 1979, `components/HabitItem.tsx` 1582** — все той же формы.
- **`context/hooks/useAuth.ts` 1317 строк** содержит два почти идентичных OAuth-callback-обработчика в `initialize()` (`:200-713`) и `onAuthStateChange` (`:717-1187`), которые гонятся за одним и тем же callback'ом. Зависимости эффекта init включают `isOnline, saveToCache` (`:1205-1223`) → флап offline/online перезапускает весь пайплайн init, переподписывается на Realtime, перезагружает данные.

### React-антипаттерны

- **Ноль `React.memo`** по всем `components/`, `screens/`, `landing/`. Каждый ререндер родителя перереконсилирует каждого ребёнка. Вместе с инлайн-стрелочными хэндлерами (`landing/components/LandingTasks.tsx:253-256`) и `framer-motion layout` на `<TaskList>`, каждое нажатие клавиши в `QuickAddTaskItem` реанимирует весь список (`components/TaskList.tsx`, `TaskItem.tsx`, `SubTaskItem.tsx`, `HabitItem.tsx`).
- **Паттерн «DOM как источник правды» повторён 6+ раз**: `Calendar.tsx:47-62`, `AddTaskScreen.tsx:994-1016`, `EditSubtaskScreen.tsx:173-181`, `AddHabitScreen.tsx:152-170`, `TasksScreen.tsx:330,335,934-943`, `HabitsScreen.tsx:537-551` — все делают `document.querySelectorAll(...).forEach(el => el.style.setProperty(..., 'important'))` для борьбы с Tailwind/Safari touch-state-проблемами. Источник latent-flicker'а. Управлять этим через CSS-переменные / `data-state`-атрибуты.
- **`document.documentElement.classList.contains('dark')` читается инлайном в JSX** в `SubTaskItem.tsx:226`, `TaskItem.tsx:~831`, `HabitItem.tsx:~613` и многих хэндлерах. Выполняется на каждом рендере, не реактивно (переключение темы не обновляет эти компоненты), дублирует Tailwind-токены. Использовать варианты `dark:` или `ThemeContext`.
- **Stale-замыкания в обработчике popstate/hashchange** (`App.tsx:549-730`, deps `[view]`) ссылаются на `user`, `isFetching`, `navigateTo`, `listDetailId`, `taskToEdit` — устаревшие снапшоты вызывают баги типа "OAuth редиректит обратно на login на мобильном".
- **`navigateTo` обходится 5 ad-hoc-хэндлерами с `pushState`** (`App.tsx:859-1017`) — дублированное состояние, пропущенный scroll-save, гонка с `isNavigatingRef`.
- **Незатрекированные цепочки `setTimeout`** в `App.tsx:424-478, 606, 621, 648-664, 823, 891, 925, 948, 984, 1014, 1029, 1039, 1049`; `QuickAddTaskItem.tsx:36-77`; `AvatarCropModal.tsx:78-91`. Некоторые могут вызвать `setView` после unmount'а. Всегда хранить timer id в рефах и чистить в cleanup; гейтить post-await `setState` через `mountedRef`.
- **`ImageUploader.tsx` редактирование, привязанное к индексу** (`:246`, `editingCaptionIndex: number`): удаление картинки 2 молча перепривязывает редактор к тому, что теперь занимает индекс 2; асинхронный `handleFileSelect` строит `updatedImages` из захваченного замыканием `images` и перезаписывает конкурентные обновления; временные URL `URL.createObjectURL` отзываются только на success-пути. Ключ по стабильному id; функциональный сеттер.
- **`WelcomeScreen.tsx:22-31` `setLoading(false)` никогда не вызывается на успехе** — если OAuth-редирект медленный, кнопка Google крутится вечно.

### Опасности realtime / данных

- **Realtime-подписки без `filter`** (`useRealtime.ts:121-141, 280-305`) для `tasks` / `lists` / `list_collaborators` — RLS защищает конфиденциальность, но каждый push shared-задачи бьёт по каждому устройству; habits имеют правильный `filter: 'user_id=eq.${userId}'` (`:376-383`), применить тот же паттерн к lists/tasks.
- **У realtime UPDATE для habits нет проверки `isLocalHabitNewer`** (`useRealtime.ts:450-466`) — у tasks есть, у habits нет. Запоздавшее realtime-событие затирает свежую локальную правку.
- **Утечка heartbeat'а realtime-канала** — `(channel as any)._heartbeatInterval = setInterval(…)` (`useRealtime.ts:552-569`) хранится на канале; если `SUBSCRIBED` срабатывает дважды (Phoenix может на реконнекте), первый interval остаётся сиротой. Использовать `useRef`, чистить перед set'ом.
- **Fallback ID в `addToSyncQueue` может коллизить** (`db.ts:319-326`) — `Math.random().toString(36).substr(2,9)` даёт ~52 бита; два вызова в одну миллисекунду могут коллизить; PK-конфликт пойман и проглочен, операция потеряна. Требовать `crypto.randomUUID()`.
- **`updateTaskOrder` / `completeAllTasksInList` upsert'ят полные payload'ы** — см. CR-5.
- **`useDataLoading.ts:271-291` fallback-ретрай убирает `list_id`-фильтр**, когда оригинальный query 42703-ит, вытягивая каждую доступную задачу в системе. Сохранить фильтр; пересобрать список колонок.
- **`useDataLoading.ts:55` искусственный `await setTimeout(500)`** на каждой холодной загрузке; `useAuth` уже верифицирует сессию заранее. Удалить.
- **`useTasks.ts:7` `flushSync` импортирован, но не используется.**
- **`useSync.ts:241-263` deps включают `syncStatus`** — опасность ререндер-петли. Выводить внутри, убрать из deps.
- **`useSync.ts:113-115` `(supabase as any).from(operation.table).insert(...)` не имеет allowlist'а** на `operation.table` — RLS сегодня спасает, но `if (!ALLOWED_TABLES.includes(operation.table)) return;` тривиален.
- **Асимметрия rollback'а в `useTasks.ts`** (`:316-318, 331-334, 465-467, 480-481, 492-493`) — некоторые failure-пути делают `setTasks(previousTasks)` затем throw, другие просто throw. Завернуть в `try { … } finally { setIsMutating(false); }` как делает `useHabits.ts`.

### Service worker / PWA

- **Нет `controllerchange`-reload'а после `skipWaiting() + clients.claim()`** (`index.tsx:74-92`, `public/service-worker.js:40, 71`). Новый SW заменяет контроллер открытой табы посреди сессии, пока React всё ещё со старым кодом → «белый экран смерти» на следующем chunk-fetch'е.  
  Фикс: убрать `skipWaiting()` + показать toast «Перезагрузить для обновления», привязанный к `registration.waiting?.postMessage({ type: 'SKIP_WAITING' })`, **либо** добавить `navigator.serviceWorker.addEventListener('controllerchange', () => location.reload())`.
- **Origin-check в SW использует substring** `requestUrl.origin.includes('supabase.co')` (`service-worker.js:159-162`) — `evil-supabase.co.attacker.com` матчит. Использовать `hostname.endsWith('.supabase.co')`.
- **`manifest.json`** без `"scope"` и `"id"` — мелкий риск PWA-hijack в shared-origin сценариях.
- **`dist/error-analyzer.html`** и **`dist/generate-icons.html`** уезжают в продакшен из `public/`. Переместить из `public/`.

### Доступность

- **`<meta name="viewport" content="… maximum-scale=1.0, user-scalable=no" />`** (`index.html:7`) блокирует pinch-zoom — нарушение WCAG 2.1 SC 1.4.4. Вместе с `touch-action: pan-x pan-y` на `html`/`body` (`:140-141`). Убрать `maximum-scale` + `user-scalable`; поставить `font-size: 16px` на инпутах, чтобы блокировать iOS auto-zoom.
- **Модалки без focus trap / Esc / focus restoration / `aria-modal`**: `AvatarCropModal.tsx`, `EditSubtaskScreen.tsx` `ConfirmCloseDialog`, инлайн-диалоги в `AddTaskScreen.tsx`, `ListsScreen.tsx`. Хорошие шаблоны: `RepeatChallengeModal.tsx`, `ExtendChallengeModal.tsx`. Сделать один `<Modal>`-обёртку и заменить.
- **19 вызовов `alert()`** в `components/TaskList.tsx:392`, `TaskItem.tsx:403`, `QuickAddTaskItem.tsx:131`, `AvatarCropModal.tsx:87`, `ListsScreen.tsx:493,506`, `AddTaskScreen.tsx` (10 мест), `EditSubtaskScreen.tsx:245`, `ProfileScreen.tsx:254,261,291,297` — синхронный, блокирует JS-поток, скрывает клавиатуру на iOS. Существующий `ErrorNotification` нужно прокинуть через портал-контекст.
- **Drag-and-drop без клавиатурного fallback'а** в tasks, subtasks, lists, habits. Добавить «Сдвинуть вверх / Сдвинуть вниз» в меню-троеточии, или подвязать `aria-grabbed`/`aria-dropeffect`.
- **Иконочные кнопки без `aria-label`** в `ImageUploader.tsx` (add/remove), `Header.tsx:19-30` (профильная кнопка в SVG-fallback-ветке).
- **`BottomNav.tsx:58-67` `activeIcon` и `inactiveIcon` побайтово идентичные SVG**, и `aria-current="page"` отсутствует на активном item'е.

### Globals / index.tsx

- **`document.addEventListener('touchend', e => e.target.blur(); setTimeout(blur, 0))`** (`index.tsx:12-26`) срабатывает на каждом touchend, включая внутри `<input>` и `<textarea>` — перемещение каретки blur'ит поле. Скоупить на не-form-цели и пропустить второй blur.
- **`window.addEventListener('unhandledrejection', e => e.preventDefault())`** (`index.tsx:48-57`) подавляет каждый promise-rejection, не давая ему достичь `logger.error`. Не делать `preventDefault()`; пропускать через `logger.error` сначала.

---

## 3. MEDIUM

Сжато; каждый имеет `файл:строка` в отчётах subagent'ов.

| # | Область | Пункт | Где |
|---|---|---|---|
| M-1 | Sync | Payload очереди — `Record<string, unknown>`, опечатки не ловятся. Сделать `SyncOperation` discriminated union (`type` × `table`) с типизированным `data`. | `types.ts:156-163`, `useSync.ts:106-178` |
| M-2 | Sync | Эвристика `mapperService.mergeTaskCompletion` «если remote — строгий подсет local, принять удаление» может откатить uncomplete другого пользователя. Использовать RPC `merge_task_completion`. | `mapperService.ts:204-234` |
| M-3 | Sync | `db.table('foo')` строковый доступ использован 16 раз вместо типизированного `db.foo`. | `db.ts:194, 207, 222, …` |
| M-4 | Sync | `loadUserData` возвращает `{lists:[], tasks:[], habits:[]}` на таймауте; `refreshUserData` затем делает `setLists(emptyList)` — UI обнуляется. Возвращать `{ok, …}` и short-circuit на `!ok`. | `useDataLoading.ts:416-424`, `AppContext.tsx:333-347` |
| M-5 | Sync | `JSON.stringify` deep-equality в realtime-merge (6 мест). Использовать сравнение `updatedAt`. | `useRealtime.ts:179, 192-198, 226-229, 578-617`; `AppContext.tsx:481, 492, 537` |
| M-6 | Sync | Кэш `CACHE_KEY = 'todolnik_cache'` глобальный; рекомендуется per-user-ключ. | `cacheService.ts:12, 108` |
| M-7 | Sync | `pendingDeletionsRegistry.TTL_MS = 8000` слишком короткий на шумных сетях; только in-memory. Бампнуть до 60s; персистить в localStorage. | `pendingDeletionsRegistry.ts:12` |
| M-8 | Sync | Имя realtime-канала `user-${userId}-changes` коллизит между табами одного пользователя. Суффиксировать per-tab random id. | `useRealtime.ts:120` |
| M-9 | Sync | `removeListFromView` только локальный; пользователь ожидает, что «leave на устройстве A» зеркалится на устройстве B. Прокинуть на сервер. | `AppContext.tsx:324-331` |
| M-10 | Sync | Один общий `isMutating` flag в `AppContext` дропает habit/task действия пользователя, пока сохраняется задача (`logger.warn`s и return). Скоупить per entity или коалесцировать. | `useHabits.ts:186-189, …`; `AppContext.tsx:139-141` |
| M-11 | Sync | `setIsMutating(false)` не всегда достигнут на reject-путях в `useTasks.ts`/`useLists.ts`. Использовать `try/finally`. | `useTasks.ts:177-364` |
| M-12 | Sync | `useAuth.ts` `clearLocalData()` после `setIsLoggingOut(false)` — fire-and-forget; делать await. | `useAuth.ts:1304` |
| M-13 | Storage | `uploadAvatar`/`uploadTaskImages` никогда не удаляют старые объекты при замене; удалённые картинки остаются доступны по публичному URL навсегда. Cleanup на replace + cron для сирот. | `AppContext.tsx:886-947, 949-1020` |
| M-14 | Logger | `errorReportCache` Map растёт неограниченно между cleanup'ами; cleanup запускается только когда срабатывает новый отчёт. | `utils/logger.ts:39-176` |
| M-15 | Auth | Спам `ensureUserProfile` на каждом TOKEN_REFRESHED может откатить кастомные аватары, когда Supabase auth metadata теряет ключи. Upsert'ить только на diff user_metadata. | `useAuth.ts:25-41, 360, 564, 592, 994, 1109, 1165` |
| M-16 | Notifications | `cancelAllTaskReminders` / `updateAllTaskReminders` где-то await'ятся, где-то fire-and-forget; конкурентные вызовы дублируют или роняют нотификации. Дебаунсить на границе SW. | многие места |
| M-17 | UI | `framer-motion layout` на потенциально длинных списках задач — использовать `layout="position"`, гейтить через `prefers-reduced-motion`. | `TaskList.tsx`, `LandingFeatures.tsx:69-90` |
| M-18 | UI | `HabitItem.tsx` `fullyCompletedDates` пересчитывается на каждом рендере и дестабилизирует мемо `challengeProgress` и confetti-эффект. Обернуть в `useMemo`. | `HabitItem.tsx` |
| M-19 | UI | Theme-листенер мутирует `document.documentElement.classList` из `ProfileScreen.tsx:155-189`, `App.tsx`, `index.tsx` и `MutationObserver` в `AddHabitScreen.tsx:182-191`. Централизовать в `ThemeProvider`. | многие |
| M-20 | UI | Body-wide `text-transform: lowercase` (`index.html:225`) влияет на portal-маунтнутые сторонние виджеты. Скоупить на свою UI-оболочку. | `index.html:213-238` |
| M-21 | UI | `SubTaskItem.tsx:176` `disabled={isAnimatingRef.current}` — мутация ref'а не триггерит ререндер. Использовать state. | `SubTaskItem.tsx:176` |
| M-22 | UI | `TaskItem.tsx` floating-меню репозиционируется на scroll/resize, но не на изменение layout'а; framer-motion может сдвинуть триггер не дёрнув ни одного. Использовать `@floating-ui/react` или `ResizeObserver`. | `TaskItem.tsx` |
| M-23 | UI | `User.picture: string` (не optional), но читается как `user?.picture` и `user!.picture` непоследовательно; `ProfileScreen.tsx:326,327,331,335,385,398` `user!` не защищён → null user во время logout-перехода роняет экран. | `types.ts:91`, `ProfileScreen.tsx` |
| M-24 | UI | `key={index}` в `ImageUploader.tsx:246` для редактируемых, удаляемых картинок. Использовать стабильный id. | `ImageUploader.tsx:246` |
| M-25 | UI | `ConfettiRain.tsx:62` / `ErrorNotification.tsx:23` `useEffect([…, onClose])` перезапускается на каждом ререндере родителя из-за смены идентичности `onClose`; toast может жить вечно. Стабилизировать колбэки. | оба |
| M-26 | UI | `LandingHero.tsx:9` игнорирует prop `navigateTo`; «Get Started Free» и «View Demo» — мёртвые кнопки. | `landing/components/LandingHero.tsx` |
| M-27 | UI | `LandingPricing.tsx:5,45` props типизированы `any`. | то же |
| M-28 | UI | `screens/ListsScreen.tsx:935,946,962`, `ProfileScreen.tsx:144`, `HabitsScreen.tsx:709`, `TasksScreen.tsx:756`, `AddTaskScreen.tsx:212` используют `catch (err: any)` / `(e as any)`. Использовать `unknown` + narrow. | то же |
| M-29 | UI | Хардкоженные hex-цвета (`#D0BCFF`, `#6750A4`, …) разбросаны по 6+ экранам. Использовать CSS-переменные. | многие |
| M-30 | UI | `Confetti.tsx:18` читает `window.innerWidth` в `useMemo([])` — устаревает при ротации. | `Confetti.tsx:18` |
| M-31 | App | Список view-строк продублирован 7 раз. Вынести `const ALL_VIEWS = […] as const` и `isView()` guard. | `App.tsx:196, 201, 429, 437, 462, 483-488, 569, 574, 688, 737` |
| M-32 | App | `oauthGracePeriodEndRef = Date.now() + 20000` магическая 20s. Подписаться на `onAuthStateChange` вместо этого. | `App.tsx:406` |
| M-33 | App | Inline-ref callback на `<main>` (`App.tsx:1238-1257`) дёргает `getScrollPosition` (JSON.parse) дважды за рендер. Мемоизировать ref. | `App.tsx:1238-1257` |
| M-34 | App | Касты `as View` без runtime-сужения в 15 местах. | многие |
| M-35 | Edge fn | `Access-Control-Allow-Origin: *` на `invite_to_list`. Allowlist'ить origin'ы. | `supabase/functions/invite_to_list/index.ts:4-7` |
| M-36 | DB | Один `.version(25)` без промежуточной цепочки `.version(23)/.version(24)`. | `db.ts:19-26` |
| M-37 | Logger | URL/UA шлются на каждой ошибке; редактировать UA до bucket'а. | `utils/logger.ts:183-194` |
| M-38 | Security | У `error_logs` нет cron-задачи retention'а в репо, только определение функции. Логи растут вечно. | `docs/sql/error-logging-setup.sql:47-53` |
| M-39 | Security | `nginx.conf:12` хардкодит `/home/romka/todolnik_app`; `scripts/deploy.sh:23` хардкодит `46.243.6.135`. Перенести в required env. | оба |
| M-40 | Deploy | `scripts/deploy.sh:97-100` `rsync --delete` к env-driven `$SERVER_PATH` без `set -euo pipefail` и без защиты от пустых/`/`/`/home`. Плюс auto-commit и push (`:142-145`) без подтверждения. | `scripts/deploy.sh` |

---

## 4. LOW + NIT highlights

(Полные списки — в отчётах subagent'ов выше.)

- `vite.config.ts:32-33` `sourcemap: false` усложняет дебаг продакшена. Держать их и загружать в error-tracker.
- `vite.config.ts` `@ts-ignore` на plugins без комментария противоречит `conventions-dev-workflow.md` §4.
- `package.json` скрипт `test` дефолтно в **watch mode** — большинство проектов используют `test → vitest run` и `test:watch → vitest`.
- `useSync.ts:212` `NodeJS.Timeout` должен быть `ReturnType<typeof setInterval>` в browser-контексте.
- `screens/TasksScreen.tsx:41-42` мёртвый `useEffect(() => {}, [tasks, lists, user, currentDate])` остался от дебага.
- `screens/TasksScreen.tsx:666`, `screens/HabitsScreen.tsx:262` продакшен `console.log` с данными задач/привычек.
- `components/ErrorBoundary.tsx:75-98` русский fallback в остальном английском UI; то же для `ProfileScreen.tsx:291,297` alert'ов. Добавить i18n-хелпер.
- `components/Calendar.tsx:47-62`, `AddTaskScreen.tsx:994-1016` — паттерн DOM-мутации самый экстремальный пример style-мутации вне React в репо.
- `components/ImagePreview.tsx` `history.pushState` при открытии без `popState` при закрытии оставляет orphan-записи в истории.
- `ImageGallery.tsx:110`, `ImagePreview.tsx`, `ImageUploader.tsx` каждый ставит `document.body.style.overflow = 'hidden'` — открытие двух оставит body заблокированным. Использовать ref-counted lock-контекст.
- `landing/components/LandingHero.tsx:32-55` строит `Habit` с полями (`subUserId`, `frequency`, `category`, `createdAt`), которых нет в `types.ts:128-154`. Либо дрейф демо, либо отсутствующие поля типа.
- `screens/EditSubtaskScreen.tsx:131-156` снапшотит initial state через `setTimeout(50)` — хрупко против быстрых машинисток.
- `dist/.htaccess` уезжает на Netlify/Vercel (мёртвый груз, светит Apache-поддержку).
- `public/_redirects` и `netlify.toml` оба определяют SPA-fallback (дублирование, окей, но захламляет).
- `supabase/migrations/add_reset_challenge_on_failure.sql` без timestamp-префикса — порядок применения в Supabase CLI implementation-defined.

---

## 5. Состояние тестирования

- 2 тестовых файла (`utils/dateUtils.test.ts`, `utils/validation.test.ts`), 67 кейсов `it()` всего.
- 0 из 11 хуков имеют тесты. `db.ts`, `useSync.ts`, `useAuth.ts`, `useRealtime.ts`, `mapperService.ts`, `cacheService.ts`, `listPermissions.ts`, `taskCompletionUtils.ts`, `notifications.ts`, `logger.ts` все без тестов.
- `vitest.setup.ts` пуст — нет cleanup'а `localStorage`/IndexedDB, нет `vi.mock('../supabaseClient', …)`, нет `clearMocks/restoreMocks`. Первый же тест, импортирующий что-то, зависящее от `logger.ts` (который импортит `supabaseClient.ts`), упадёт на import-time, потому что `VITE_SUPABASE_URL` не выставлен в CI.
- `instructions/testing-strategy.md` ссылается на модули, которых нет (`habitsStats`, `tasksFilters`, `conflictResolution`) — стратегия аспирационная.
- Существующие тесты `getToday/Tomorrow/Yesterday/DayAfterTomorrow` (`dateUtils.test.ts:42-90`) не замораживают часы; будут флакать на локальной полуночи. Один assert (`:230-240`) тавтологичен (`expect(typeof result).toBe('boolean')` на функции boolean-типа).
- **Никаких `.github/workflows/*` нигде.** `deploy`-скрипт не запускает тестов, `tsc`, lint'а.
- Нет ESLint, Prettier, Husky.

**Первые пять тестов, которые надо написать:**

1. `utils/retry.test.ts` — `retryWithBackoff` + `isRetryableError` с `vi.useFakeTimers()`.
2. `utils/listPermissions.test.ts` — граница безопасности, 20 маленьких assert'ов.
3. `utils/taskCompletionUtils.test.ts` — режим "all" для shared-списков (самая под-тестированная correctness-поверхность).
4. `context/services/mapperService.test.ts` — миграция формата картинок (4 legacy-шейпа) + `mergeTaskCompletion` + `isLocalTaskNewer`.
5. `context/services/cacheService.test.ts` + `pendingDeletionsRegistry.test.ts` — заставит добавить нормальный cleanup в `vitest.setup.ts` и mock `supabaseClient`, разблокировав 80% остального.

**Инфраструктурная обвязка, которую репо нуждается параллельно с любыми тестами:**

- Скрипт `"typecheck": "tsc --noEmit"` + GitHub Actions workflow, запускающий `npm ci && npm run typecheck && npm run test:run` на push/PR.
- Переключить `"test": "vitest"` → `"test": "vitest run"`, добавить отдельный `"test:watch": "vitest"`.
- `eslint` + `@typescript-eslint` + `eslint-plugin-react-hooks` + скрипт `lint` (ваш же `conventions-dev-workflow.md` §4 запрещает `any` и blueprint-`console.log` — сегодня это нигде не обеспечивается).
- `husky` + `lint-staged`, запускающие `tsc --noEmit` + `vitest related --run` на staged-файлах.

---

## 6. Грид хардненинга заголовков

| Заголовок | nginx.conf | .htaccess | netlify.toml | vercel.json | Рекомендация |
|---|---|---|---|---|---|
| `Strict-Transport-Security` | ❌ | ❌ | ❌ | ❌ | `max-age=63072000; includeSubDomains; preload` |
| `Content-Security-Policy` | ❌ | ❌ | ❌ | ❌ | строгий allow-list согласно фиксу CR-9 |
| `X-Content-Type-Options` | ✅ | ✅ | ❌ | ❌ | `nosniff` |
| `X-Frame-Options` | ✅ SAMEORIGIN | ✅ SAMEORIGIN | ❌ | ❌ | убрать в пользу CSP `frame-ancestors 'none'` |
| `Referrer-Policy` | ❌ | ❌ | ❌ | ❌ | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | ❌ | ❌ | ❌ | ❌ | `camera=(), microphone=(), geolocation=(), interest-cohort=()` |
| `Cross-Origin-Opener-Policy` | ❌ | ❌ | ❌ | ❌ | `same-origin` |
| `X-XSS-Protection` | ⚠ legacy | ⚠ legacy | ❌ | ❌ | **убрать** |
| `Cache-Control` на `index.html` | ✅ no-store | ⚠ нет | ❌ | ❌ | `no-cache, no-store, must-revalidate` |
| Редирект HTTP→HTTPS | ⚠ закомментирован | n/a | implicit | implicit | включить на nginx |
| SRI на внешних скриптах | ❌ | ❌ | n/a | n/a | добавить или убрать externals |

Оценки по площадкам: Netlify **F**, Vercel **F**, nginx/.htaccess **D-**.

---

## 7. Что сделано правильно (не откатывать)

- `.env.local` действительно gitignored и никогда не коммитился (подтверждено через `git log --all --full-history`).
- Anon JWT в бандле — **корректно**, потому что P0.1–P0.4 правильно обеспечивают RLS на `lists`/`tasks`/`error_logs`/`ui_state`.
- Хардненинг `merge_task_completion` (`20260512170000`) солидный: `REVOKE … FROM PUBLIC, anon`, JWT role check, `p_user_id = auth.uid()`, owner-or-accepted-collaborator gate.
- RLS `ui_state` использует и `USING`, и `WITH CHECK` на UPDATE.
- `error_logs_insert_client` правильно форсит anon оставлять `user_id` NULL.
- Никаких `dangerouslySetInnerHTML` нигде в React-приложении.
- Никакого паттерна open-redirect.
- `supabaseClient.ts` storage-ключ namespace'ован (`sb-todolnik-auth-token`).
- Service worker правильно байпасит кэш для OAuth-callback'ов и Supabase-вызовов (substring-check — единственный нит).
- `RepeatChallengeModal.tsx` / `ExtendChallengeModal.tsx` — образцы по доступности; использовать как шаблоны.
- Сам Vitest setup корректен (`jsdom`, `globals: true`, `setupFiles` подключен); просто пуст.
- Существующие 67 тестов behavior-ориентированы и используют `vi.useFakeTimers()` / `vi.setSystemTime()` корректно с `try/finally` (в основном).

---

## 8. 12 вещей, которые надо починить первыми (общий приоритет)

Выбраны из всех пяти ревью, упорядочены по **impact × ease**:

| # | Что | Где |
|---|---|---|
| 1 | ✅ **`navigator.locks.request('todolnik-sync', …)`** + `flushInFlightRef`. (CR-1) | `useSync.ts` |
| 2 | ✅ **DLQ вместо дропа на `MAX_RETRIES`**, UI retry. (CR-2) | `useSync.ts`, `db.ts` |
| 3 | ✅ **Группировка очереди по `(table, id)`**, последовательно внутри группы. (CR-3) | `syncQueueGrouping.ts` |
| 4 | ✅ **Не вызывать `clearLocalData()` на `TOKEN_REFRESHED && !session`.** (CR-4) | `useAuth.ts` |
| 5 | ✅ **Column-limited updates + RPC `merge_task_completion`** для completion. (CR-5) | `taskSyncService.ts`, `useTasks.ts`, `AppContext.tsx` |
| 6 | **Self-host Tailwind, Google Fonts и забандлить React/Supabase/Dexie/uuid/lodash через Vite** — удалить importmap и Tailwind Play CDN-скрипт. Удалить `importScripts('https://unpkg.com/dexie@…')` из `service-worker.js`. (CR-9) | `index.html:11, 610-622`; `public/service-worker.js:1` |
| 7 | **Добавить CSP/HSTS/Referrer-Policy/Permissions-Policy/COOP** в `netlify.toml`, `vercel.json` и nginx HTTPS-блок. Раскомментировать nginx HTTPS-сервер + HTTP→HTTPS-редирект. Убрать `X-XSS-Protection`. (CR-10) | `netlify.toml`, `vercel.json`, `nginx.conf` |
| 8 | **Заблокировать RLS на `user_profiles`** + перенести email→user lookup в `invite_to_list` под `service_role` + унифицировать ответы edge-функции, чтобы неизвестные email возвращали тот же шейп что и успех + allowlist'ить origin'ы. (CR-11) | `supabase/migrations/20260204000000_*.sql:21-24`, `supabase/functions/invite_to_list/index.ts:4-7, 104-109` |
| 9 | **Удалить `define`'ы `process.env.API_KEY` / `process.env.GEMINI_API_KEY`** в `vite.config.ts`. (CR-12) | `vite.config.ts:22-23` |
| 10 | **Устранить дрейф роли `user_is_editor_of_list`** (`'edit'` vs `'admin'` между двумя миграциями). (CR-13) | `supabase/migrations/20260204500000_*.sql:36` и `20260204700000_*.sql:35` |
| 11 | **Срезать `hash`/`search` с `url` в `utils/logger.ts:183-194`**, чтобы OAuth-токены никогда не попадали в `error_logs`. (CR-14) | `utils/logger.ts:183-194` |
| 12 | **Поднять CI** — добавить `"typecheck": "tsc --noEmit"`, переключить `"test"` на `vitest run`, добавить `.github/workflows/ci.yml`, запускающий `npm ci && npm run typecheck && npm run test:run` на push/PR. Добавить ESLint + react-hooks plugin. `deploy.sh` отказывается деплоить при красном CI. | многие |

После того как эти приземлятся, следующая волна: рефакторить `App.tsx`/`AppContext.tsx`/`useAuth.ts`/`AddTaskScreen.tsx` (бог-компоненты), добавить `React.memo` + `useCallback` везде, построить один `<Modal>`-примитив с focus trap, заменить все `alert()`, починить регресс зума viewport'а, написать пять приоритетных тестов из §5.

---

## Приложение A. Топ-10 компонентов, требующих рефакторинга

| # | Компонент | Причина |
|---|---|---|
| 1 | `screens/AddTaskScreen.tsx` (3758 строк) | 9+ встроенных диалогов, 20+ рефов, эффект DOM-мутации monthly-day, тройные попытки iOS-фокуса, list-role / scroll / interceptBack / urgency / reminder / images / subtasks / repeat — всё переплетено. Самый рискованный файл. |
| 2 | `screens/HabitsScreen.tsx` (2319 строк) | Та же форма, что AddTaskScreen, но для habits: list/drag/touch/console.log + DOM-мутация для стилей кнопок. |
| 3 | `screens/TasksScreen.tsx` (1979 строк) | Нативные swipe-хэндлеры читают `getComputedStyle` / `elementFromPoint` / `documentElement.classList` на каждом кадре; пустой debug-`useEffect`; оставшийся `console.log`; DOM-style-мутация. |
| 4 | `components/HabitItem.tsx` (1582 строки) | Три почти-идентичных блока touch+mouse+blur хэндлеров для кнопок quantity / time / count; in-render `getFullyCompletedDates()` аллоцирующий массивы и дестабилизирующий downstream-мемо; дублированный SVG circular-progress; сложная streak-математика в view. |
| 5 | `screens/ListsScreen.tsx` (1285 строк) | Диалог коллаборации запутан в экране; `document.querySelector('main.flex-grow.overflow-y-auto')` для scroll-restoration; `alert(...)` для валидации и ошибок; `catch (e: any)`. |
| 6 | `screens/AddHabitScreen.tsx` (1112 строк) | Та же агрессия iOS-фокуса, что AddTaskScreen; `MutationObserver` на `<html>`; императивный градиент slider'а. |
| 7 | `components/TaskItem.tsx` (964 строки) | Мёртвый FLIP `useLayoutEffect`, репозиционирование меню только через global scroll/resize, ассерты `dragSubtask.current!.id`, инлайн dark-mode reads. |
| 8 | `components/TimeGoalModal.tsx` (749 строк) | `setState` во время рендера (CR-7), `JSX.Element[]` в state для confetti, IIFE-бизнес-логика в рендере. |
| 9 | `components/ImageUploader.tsx` (460 строк) | `key={index}` + index-keyed editing state, stale-closure пересборка массивов в async-хэндлерах, утёкшие `URL.createObjectURL` на error-пути, alert-based error UX, большой кусок legacy `normalizeImages` миграции. |
| 10 | `components/Calendar.tsx` (357 строк) | Паттерн `document.querySelectorAll('[data-calendar-date]').forEach(...).style.setProperty(..., 'important')` — самый экстремальный пример мутации стилей вне React в репо. |

(`ProfileScreen.tsx` 870 строк и `EditSubtaskScreen.tsx` 491 строка — honorable mentions по тем же причинам.)

---

*Сгенерировано 25 мая 2026 в результате параллельного запуска пяти специализированных subagent'ов аудита (App-точка-входа, data/sync/offline, UI-компоненты/экраны, security/deployment, testing posture) плюс ручной проверки конфигов и ключевых файлов.*

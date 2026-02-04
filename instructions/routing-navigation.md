## Роутинг и навигация

Эта инструкция описывает, **как сейчас устроена навигация** и какие правила нужно соблюдать при изменениях, пока мы двигаемся в сторону нормального роутера.

### 1. Текущее состояние

- Роутинг реализован вручную в `App.tsx` через:
  - `window.location.hash` (`#tasks`, `#lists`, `#habits`, `#addTask`, `#addHabit`, `#habitStats`, `#listDetail`, `#profile`, `#login`, `#landing`);
  - `window.history.pushState` / `replaceState` + события `popstate` и `hashchange`.
- Состояние текущего экрана хранится в `view: View` + дублируется в `history.state`.
- Дополнительные данные для экранов (`listDetailId`, `taskToEdit`, `habitForStats`, `subtaskToEdit`) частично живут в состоянии React, частично кладутся в `history.state` и/или `localStorage`.

### 2. Жёсткие правила

1. **Не добавлять новую навигационную логику мимо `navigateTo`.**
   - Любые новые переходы между основными вью должны проходить через `navigateTo(newView, addToHistory?)`.
2. **Не ломать инварианты для habits‑view.**
   - В `App.tsx` заложено правило: «**никогда не редиректить насильно с habits‑view**» (важно для UX привычек).
3. **Login‑редиректы и OAuth:**
   - Любые проверки «если нет пользователя → на login» должны учитывать флаги `isFetching` и `isOAuthCallback`, чтобы не ломать callback‑флоу Supabase.
4. **Scroll‑restore не дублировать.**
   - Вся логика сохранения/восстановления скролла должна использовать `utils/scrollPosition.ts` и существующие паттерны (через `mainScrollRef`, `pendingScrollRestoreRef` и `saveScrollPosition`/`getScrollPosition`).

### 3. Добавление нового экрана (временная схема)

Пока роутер не внедрён, новый экран добавляем так:

1. **Тип `View`:**
   - Добавляем новый ключ в тип `View` в `types.ts` (например, `'analytics'`).
2. **Инициализация `view`:**
   - В `App.tsx` добавляем новый кейс во все места, где проверяется `view` или `hash` (инициализация из hash/localStorage, условия вроде `if (view === 'tasks' || view === 'lists' || view === 'habits' ...)`).
3. **Навигация:**
   - Обновляем `navigateTo` так, чтобы новый `View` корректно обрабатывался (main‑view или modal/detail, нужно ли `pushState` или `replaceState`).
4. **Рендер:**
   - В `renderContent` добавляем ветку для нового экрана: `if (view === 'analytics') return <AnalyticsScreen ... />;`.
5. **Особые правила:**
   - Если экран защищён авторизацией — повторяем паттерн, используемый для `addTask` / `addHabit` / `habitStats` / `listDetail`.

### 4. Переход к нормальному роутеру (план)

При внедрении `react-router-dom` или TanStack Router нужно соблюдать такие принципы:

1. **Единый источник правды:**
   - Роутер управляет URL и историей; React‑состояние `view` либо убирается, либо становится тонкой обёрткой над роутером.
2. **Параметры в URL:**
   - Для `habitStats` и `listDetail` используем параметры/поиск (`/habit/:habitId`, `/list/:listId`, `?habitId=` и т.п.) вместо ручного парсинга `window.location.search`.
3. **Scroll‑restore через роутер:**
   - Реализуем отдельный хук `useScrollRestoration(routeKey, ref)`, который будет работать поверх роутера, а не через глобальные `hashchange`/`popstate`.
4. **Auth‑guard:**
   - Вместо ручной логики `if (!user) navigateTo('login')` делаем защищённые маршруты (HOC/обёртка `RequireAuth`), учитывающие `isFetching` и `isOAuthCallback`.

### 5. Что не делать

- Не вызывать `window.location` напрямую для навигации (кроме как в редких случаях ухода из приложения).
- Не использовать `history.back()` без осознания, что это ломает наши инварианты по auth и habits.
- Не хранить критичные части состояния экрана только в `localStorage` — оно должно быть либо в роутере (URL), либо в React‑состоянии/контексте, либо в обоих (для восстановления после refresh).

### 6. Когда обновлять этот файл

- При добавлении нового типа экрана/маршрута.
- При любых изменениях в механике login‑редиректов или OAuth‑коллбеков.
- При внедрении/изменении роутера или логики scroll‑restore.


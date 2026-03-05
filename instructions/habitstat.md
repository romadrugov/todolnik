# Динамическая статистика привычек

План переработки экрана статистики привычек: блоки показываются в зависимости от настроек привычки (тип, подход, режим челленджа и т.д.).

---

## 1. Размерности привычки (что влияет на статистику)

| Параметр | Значения | Описание |
|----------|----------|----------|
| **type** | `do` \| `avoid` | Делаю привычку / Избегаю |
| **approach** | `yes_no` \| `goal` | Отслеживание: да/нет или цель (количество/время) |
| **dailyCount** | 1–10 | Только для `do` + `yes_no`: сколько «галочек» в день (1 = один чек в день) |
| **goalType** | `quantity` \| `time` | Только для `goal`: цель по числу единиц или по минутам |
| **goalTarget** | number | Целевое значение (единицы или минуты) |
| **challengeMode** | boolean | Включён ли режим челленджа |
| **challengeDays** | number | Длина челленджа в днях (если challengeMode) |
| **resetChallengeOnFailure** | boolean | Обнулять прогресс при срыве (только при challengeMode) |

**Примечание:** для `avoid` без челленджа хранятся `currentStreak` и `bestStreak` (дни без срыва); для остальных стрики считаются по данным в выбранном периоде.

---

## 2. Вариации (краткое имя для плана)

- **Do-Check** — `do` + `yes_no`, dailyCount = 1 (один чек в день).
- **Do-Count** — `do` + `yes_no`, dailyCount ≥ 2 (несколько чеков в день, «полный день» = все N сделаны).
- **Do-Quantity** — `do` + `goal` + `goalType = quantity`.
- **Do-Time** — `do` + `goal` + `goalType = time`.
- **Avoid-Check** — `avoid` + `yes_no` (срыв = отметка в completedOn).
- **Avoid-Quantity** — `avoid` + `goal` + quantity (например, «не больше N порций»).
- **Avoid-Time** — `avoid` + `goal` + time (например, «не больше N минут»).

Для любой вариации дополнительно:
- **Challenge** — challengeMode = true (показываем блок челленджа).
- **Challenge + Reset** — challengeMode + resetChallengeOnFailure (прогресс челленджа = подряд идущие дни без срыва; при срыве обнуление).

---

## 3. Список блоков статистики

Каждый блок имеет идентификатор и описание. В следующем разделе для каждой вариации указано, какие блоки показывать и как их интерпретировать.

### 3.1. Блоки Overview (вкладка «Обзор»)

| ID | Название | Описание |
|----|----------|----------|
| **completion-rate** | Процент выполнения | Доля «успешных» дней в периоде. Для Do — выполнено дней / всего; для Avoid — дней без срыва / всего. Для goal — можно считать по «день цель достигнута». |
| **current-streak** | Текущая серия | Подряд идущих успешных дней (назад от вчера/сегодня). Для Avoid без челленджа при периоде «всё время» — из habit.currentStreak. |
| **best-streak** | Лучшая серия | Максимальная серия успешных дней в периоде. Для Avoid без челленджа при «всё время» — макс(вычисленная, habit.bestStreak). |
| **consistency** | Консистентность | Процент: последние подряд успешные дни от «сегодня» назад / всего дней в периоде (или аналогичная метрика). |
| **total-days** | Всего дней / Активность | Всего дней в периоде и сколько из них «успешные» (выполнено / без срыва / цель достигнута). |
| **goal-summary** | Сводка по цели | Только для approach = goal: суммарный объём (время/количество), среднее в день, дней цель достигнута, % дней с достигнутой целью. |
| **goal-chart** | График по цели (последние 7 дней) | Bar/line по дням: значение progress vs goalTarget (для Do — сколько сделал; для Avoid — можно «сколько удержался под целью»). |
| **challenge-progress** | Прогресс челленджа | Только при challengeMode: X / challengeDays; прогресс-бар. Если resetChallengeOnFailure — X = текущая подряд идущая серия успешных дней; иначе X = всего успешных дней с начала привычки (или в периоде челленджа). |
| **challenge-restarts** | Количество рестартов | Опционально, только при challengeMode + resetChallengeOnFailure: сколько раз прогресс обнулялся (срывов). |
| **weekly-trend** | Тренд по неделям | Последние 4 недели: по оси — «успешные дни» или среднее значение (для goal). |

### 3.2. Блоки Patterns (вкладка «Паттерны»)

| ID | Название | Описание |
|----|----------|----------|
| **heatmap** | Тепловая карта | Календарь по дням: для yes_no — выполнено/срыв/ничего; для goal — интенсивность (например, progress/goalTarget) или достигнута/нет. |
| **best-day-of-week** | Лучший день недели | День недели с наивысшим % успешных дней (или средним прогрессом для goal). |
| **day-of-week-chart** | По дням недели | Гистограмма по Пн–Вс: количество успешных дней или среднее значение (для goal). |

### 3.3. Блоки Progress (вкладка «Прогресс»)

| ID | Название | Описание |
|----|----------|----------|
| **progress-chart** | График прогресса во времени | Линейный/бар по неделям или дням: completion rate или объём (для goal). |
| **insights** | Текстовые инсайты | Короткие подсказки на основе completion rate, streak, goal (если есть). Тексты зависят от типа привычки. |

---

## 4. Матрица: какие блоки для каких вариаций

### 4.1. Do-Check (do + yes_no, dailyCount = 1)

- **Успешный день:** дата в completedOn (один раз в день).
- **Overview:** completion-rate, current-streak, best-streak, consistency, total-days, weekly-trend.  
  Если **Challenge:** + challenge-progress (и при resetChallengeOnFailure — опционально challenge-restarts).
- **Patterns:** heatmap, best-day-of-week, day-of-week-chart.
- **Progress:** progress-chart, insights.

**Особенности:** формулировки «Completion Rate», «days completed», стрики — «дней подряд выполнено».

---

### 4.2. Do-Count (do + yes_no, dailyCount ≥ 2)

- **Успешный день:** дата засчитывается только если в этот день количество записей в completedOn для этой даты ≥ dailyCount (логика getFullyCompletedDates).
- **Overview:** те же блоки, что и Do-Check. Опционально можно добавить блок **partial-days** (дни с частичным выполнением: 1..dailyCount-1 чеков) — «Partial» / «Full» / «Missed» для наглядности.
- **Patterns:** heatmap (значение 0 / 0.5 / 1 для missed / partial / full или три уровня цвета), best-day-of-week, day-of-week-chart.
- **Progress:** progress-chart, insights.

**Особенности:** везде «полный день» = все N чеков; в подписях можно «Full days» vs «Total days».

---

### 4.3. Do-Quantity (do + goal, goalType = quantity)

- **Успешный день:** день, когда currentProgress[date] ≥ goalTarget (цель по количеству достигнута).
- **Overview:** completion-rate (считаем по «дни цель достигнута»), current-streak (серия дней с достигнутой целью), best-streak, consistency, total-days, **goal-summary** (сумма единиц, среднее, дней цель достигнута, %), **goal-chart** (последние 7 дней: значение vs goalTarget), weekly-trend (можно по количеству или по «дней цель достигнута»).  
  Если **Challenge:** + challenge-progress (успех = день с достигнутой целью); при reset — считать подряд такие дни.
- **Patterns:** heatmap (интенсивность = progress / goalTarget, cap 1), best-day-of-week (по % дней с достигнутой целью или по среднему количеству), day-of-week-chart.
- **Progress:** progress-chart (объём по неделям/дням), insights (учитывать goalAchievementRate и стрики).

**Особенности:** единицы из goalUnit; подписи «Total [units]», «Daily average», «Goal achieved (days)».

---

### 4.4. Do-Time (do + goal, goalType = time)

- Аналогично Do-Quantity, но цель в минутах; отображение времени (часы/минуты) в goal-summary и в подписях.
- Блоки те же, что для Do-Quantity; формулировки «Total time», «Daily average (min)», «Goal achieved (days)».

---

### 4.5. Avoid-Check (avoid + yes_no)

- **Успешный день:** день **не** в completedOn (без срыва). completedOn = срывы.
- **Overview:** completion-rate показываем как **Avoidance Rate** (дней без срыва / всего); current-streak, best-streak (для периода «всё время» при отсутствии челленджа — из habit.currentStreak / habit.bestStreak), consistency, total-days (всего дней трекинга, «дней без срыва»), weekly-trend.  
  Если **Challenge:** + challenge-progress (успех = день без срыва; при reset — подряд дней без срыва).
- **Patterns:** heatmap (успех/срыв/нейтрально); best-day-of-week и day-of-week-chart — по проценту дней **без** срыва (или «худший день» = день с наибольшим числом срывов, если бы считали по дням недели).
- **Progress:** progress-chart, insights (формулировки «avoidance», «streak without slip»).

**Особенности:** везде семантика «дней избежал» / «дней без срыва»; стрики — «дней подряд без срыва».

---

### 4.6. Avoid-Quantity / Avoid-Time (avoid + goal)

- **Успешный день:** день, когда значение в currentProgress[date] **не превышает** goalTarget (удержался под целью: например, «не больше N минут»).
- **Overview:** как у Do-Quantity/Do-Time, но completion rate = доля дней «под целью»; goal-summary: можно «среднее потребление», «дней под целью», «худший день» (макс value). Остальные блоки — по той же логике (стрики = серия дней под целью).
- **Challenge:** успех челленджа = день под целью; при reset — подряд таких дней.
- **Patterns:** heatmap — например, инверсия (чем меньше значение при avoid, тем «лучше» цвет).
- **Progress:** аналогично Do-Quantity/Do-Time, но с формулировками «under goal», «avoidance».

---

## 5. Челлендж: уточнение блоков

| Условие | Блок challenge-progress | Блок challenge-restarts |
|---------|-------------------------|--------------------------|
| challengeMode = false | Не показывать | Не показывать |
| challengeMode = true, resetChallengeOnFailure = false | Показывать: «X из Y дней» (X = всего успешных дней с startDate в рамках логики «без сброса») | Не показывать |
| challengeMode = true, resetChallengeOnFailure = true | Показывать: «X из Y дней» (X = текущая подряд идущая серия успешных дней) | Опционально: «Рестартов: N» (сколько раз был срыв после старта челленджа) |

**Определение «успешный день» для челленджа:**
- Do-Check / Do-Count: день полностью выполнен (getFullyCompletedDates).
- Do-Quantity / Do-Time: currentProgress[date] ≥ goalTarget.
- Avoid-Check: день не в completedOn.
- Avoid-Quantity / Avoid-Time: currentProgress[date] ≤ goalTarget (или под заданным порогом, в зависимости от постановки).

---

## 6. Общие блоки (все вариации)

- Фильтр периода: **Week / Month / All** — остаётся для всех.
- Вкладки **Overview / Patterns / Progress** — общие; состав контента внутри — по матрице выше.
- **Баннер привычки** в шапке (название, тип Do/Avoid, бейджи Goal/Challenge) — общий.

---

## 7. Порядок блоков на экране (рекомендуемый)

### Overview
1. Completion rate (или Avoidance rate) + RadialProgress  
2. Current streak & Best streak (рядом или подряд)  
3. Consistency & Total days (рядом)  
4. Goal summary + goal chart (только для goal)  
5. Challenge progress (и при необходимости restarts) — только при challengeMode  
6. Weekly trend (график)

### Patterns
1. Heatmap  
2. Best day of week  
3. Day of week chart  

### Progress
1. Progress chart (weekly line/bar)  
2. Insights (адаптивные тексты по типу привычки)

---

## 8. Этапы реализации (кратко)

1. **Типизация вариантов** — ввести тип конфигурации привычки для статистики (например, `HabitStatsVariant = 'do-check' | 'do-count' | 'do-quantity' | 'do-time' | 'avoid-check' | 'avoid-quantity' | 'avoid-time'`) и функцию `getHabitStatsVariant(habit): HabitStatsVariant`.
2. **Вычисление метрик** — вынести расчёт всех метрик в хук или утилиты (по варианту): fullyCompletedDates, completionRate, streaks, goalStats, challengeProgress, weeklyStats, dayOfWeekStats, heatmapData. Для avoid + goal явно определить, что «успех» = значение ≤ goalTarget (или по ТЗ).
3. **Рендер по варианту** — в HabitStatsScreen для каждого блока проверять `shouldShowBlock(blockId, variant, habit)` и рендерить только нужные блоки с подходящими подписями (через маленький слой i18n или константы по variant).
4. **Челлендж с reset** — переиспользовать логику challengeProgress из HabitItem (или общую утилиту); при необходимости добавить подсчёт «рестартов» и блок challenge-restarts.
5. **Тесты** — unit-тесты для getHabitStatsVariant, для расчёта стриков и completion rate по каждой вариации (do/avoid, yes_no/goal, с челленджем и без).

---

## 9. Сводная таблица видимости блоков

| Блок | Do-Check | Do-Count | Do-Qty | Do-Time | Avoid-Check | Avoid-Qty/Time |
|------|----------|----------|--------|---------|-------------|----------------|
| completion-rate | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| current-streak | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| best-streak | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| consistency | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| total-days | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| goal-summary | — | — | ✓ | ✓ | — | ✓ |
| goal-chart | — | — | ✓ | ✓ | — | ✓ |
| challenge-progress | если challenge | если challenge | если challenge | если challenge | если challenge | если challenge |
| challenge-restarts | если challenge+reset | … | … | … | … | … |
| weekly-trend | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| heatmap | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| best-day-of-week | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| day-of-week-chart | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| progress-chart | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| insights | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

Формулировки и расчёт «успешного дня» для каждой строки заданы в разделах 4.1–4.6.

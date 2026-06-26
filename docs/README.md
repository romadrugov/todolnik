# Документация Todolnik (`docs/`)

Здесь лежат **узкие** заметки: деплой, план по Supabase, SQL-черновики. Архитектура приложения, синк и соглашения по коду — в [`../instructions/`](../instructions/) и [`../context/ARCHITECTURE.md`](../context/ARCHITECTURE.md).

---

## Файлы и папки

| Путь | Назначение |
|------|------------|
| [STACK.md](./STACK.md) | Стек и ключевые технологии |
| [DEPLOY.md](./DEPLOY.md) | Деплой (Vercel, DNS, переменные окружения, PWA) |
| [supabase_plan.md](./supabase_plan.md) | План работ по Supabase: безопасность, схема, чеклисты |
| [sql/](./sql/) | SQL-скрипты для ручного запуска / сверки; **схема в репо** — [`../supabase/migrations/`](../supabase/migrations/) |

Тема и токены Material You — в коде: [`../index.html`](../index.html) (конфиг Tailwind), компоненты в [`../components/`](../components/). При необходимости — [`../design/design.pen`](../design/design.pen).

---

## Быстрые ссылки из корня проекта

- Запуск: корневой [README.md](../README.md) (`npm install`, `.env.local`, `npm run dev`).
- Деплой на свой сервер через rsync: [`../scripts/deploy.sh`](../scripts/deploy.sh) (переменные `DEPLOY_*` в `.env` при необходимости).

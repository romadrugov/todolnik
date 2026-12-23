# Инструкция по развертыванию приложения Todolnik

## Быстрый чеклист

- [ ] `npm run build` проходит без ошибок
- [ ] В `public/` есть иконки PWA (`icon-192.png`, `icon-512.png`); при необходимости сгенерируйте через `npm run dev` → `/generate-icons.html`
- [ ] Код в GitHub; файлы `.env` / `.env.local` не закоммичены
- [ ] На хостинге заданы `VITE_SUPABASE_URL` и `VITE_SUPABASE_ANON_KEY` (и при необходимости `GEMINI_API_KEY`)

Деплой на **Vercel + домен GoDaddy** — шаги ниже. Выгрузка на **свой сервер** (rsync): скрипт [`scripts/deploy.sh`](../scripts/deploy.sh) в корне репозитория.

## Шаг 1: Подготовка проекта

### 1.1. Убедитесь, что проект готов к деплою

```bash
# Проверьте, что проект собирается
npm run build
```

### 1.2. Загрузите проект в GitHub

1. Создайте репозиторий на GitHub
2. Загрузите код:
```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/todolnik.git
git push -u origin main
```

**ВАЖНО:** Не загружайте `.env` файл в GitHub! Он должен быть в `.gitignore`

## Шаг 2: Покупка домена на GoDaddy

1. Зайдите на [godaddy.com](https://www.godaddy.com)
2. Найдите и купите нужный домен
3. Дождитесь активации домена (обычно несколько минут)

## Шаг 3: Развертывание на Vercel

### 3.1. Регистрация на Vercel

1. Зайдите на [vercel.com](https://vercel.com)
2. Зарегистрируйтесь через GitHub (рекомендуется)
3. Авторизуйтесь

### 3.2. Импорт проекта

1. Нажмите "Add New Project"
2. Выберите ваш репозиторий из GitHub
3. Настройки проекта:
   - **Framework Preset:** Vite
   - **Root Directory:** `./` (по умолчанию)
   - **Build Command:** `npm run build` (автоматически)
   - **Output Directory:** `dist` (автоматически)
   - **Install Command:** `npm install` (автоматически)

### 3.3. Настройка переменных окружения

В настройках проекта (Settings → Environment Variables) добавьте:

```
VITE_SUPABASE_URL=ваш_supabase_url
VITE_SUPABASE_ANON_KEY=ваш_supabase_anon_key
GEMINI_API_KEY=ваш_gemini_api_key (если используется)
```

### 3.4. Деплой

1. Нажмите "Deploy"
2. Дождитесь завершения сборки (обычно 1-2 минуты)
3. Vercel автоматически присвоит вам домен вида: `your-project.vercel.app`

## Шаг 4: Настройка кастомного домена

### 4.1. В Vercel

1. Перейдите в настройки проекта → Domains
2. Добавьте ваш домен (например: `todolnik.com`)
3. Vercel покажет вам DNS настройки

### 4.2. В GoDaddy

1. Зайдите в панель управления доменом
2. Перейдите в "DNS Management" или "Управление DNS"
3. Добавьте/измените DNS записи:

   **Вариант 1: Использование A-записи (рекомендуется)**
   ```
   Тип: A
   Имя: @
   Значение: 76.76.21.21 (IP адрес Vercel)
   TTL: 3600
   ```

   **Вариант 2: Использование CNAME (для поддомена www)**
   ```
   Тип: CNAME
   Имя: www
   Значение: cname.vercel-dns.com
   TTL: 3600
   ```

   **Добавьте также:**
   ```
   Тип: A
   Имя: @
   Значение: 76.76.21.21
   TTL: 3600
   ```

### 4.3. Ожидание распространения DNS

- DNS изменения распространяются от 5 минут до 48 часов
- Обычно занимает 10-30 минут
- Проверить можно на [whatsmydns.net](https://www.whatsmydns.net)

### 4.4. SSL сертификат

Vercel автоматически выдаст SSL сертификат (HTTPS) для вашего домена через несколько минут после настройки DNS.

## Шаг 5: Проверка работы

1. Дождитесь завершения DNS распространения
2. Откройте ваш домен в браузере
3. Проверьте, что приложение загружается
4. Проверьте, что HTTPS работает (замочек в адресной строке)

## Как вносить изменения на сайт

### Автоматический деплой (рекомендуется)

Vercel автоматически деплоит изменения при каждом пуше в GitHub:

1. Внесите изменения в код локально
2. Закоммитьте изменения:
   ```bash
   git add .
   git commit -m "Описание изменений"
   git push
   ```
3. Vercel автоматически:
   - Определит изменения
   - Запустит сборку
   - Задеплоит новую версию (обычно 1-2 минуты)
   - Обновит сайт

### Ручной деплой через Vercel Dashboard

1. Зайдите в Vercel Dashboard
2. Выберите проект
3. Нажмите "Redeploy" для повторного деплоя последней версии

### Просмотр истории деплоев

- Все деплои видны в Vercel Dashboard
- Можно откатиться на предыдущую версию одной кнопкой
- Каждый деплой имеет свой URL для предпросмотра

## PWA (Установка как приложение)

После деплоя ваше приложение можно установить как PWA:

### На мобильном устройстве:
- **iOS Safari**: Поделиться → На экран "Домой"
- **Android Chrome**: Меню → "Установить приложение"

### На десктопе:
- **Chrome/Edge**: Иконка установки в адресной строке
- **Safari**: Файл → Добавить на Dock

**Важно:** Перед деплоем добавьте PNG-иконки в `public/` (см. чеклист выше и `/generate-icons.html` в dev).

## Полезные ссылки

- [Vercel Documentation](https://vercel.com/docs)
- [Vercel Custom Domains](https://vercel.com/docs/concepts/projects/domains)
- [GoDaddy DNS Management](https://www.godaddy.com/help/manage-dns-records-680)
- `public/manifest.json`, `public/service-worker.js` — настройки PWA в репозитории

## Альтернативные варианты хостинга

### Cloudflare Pages
- Очень быстрый CDN
- Бесплатный план
- Интеграция с Cloudflare DNS

### GitHub Pages
- Бесплатный
- Требует дополнительной настройки для SPA

## Troubleshooting

### DNS не обновляется
- Подождите до 48 часов
- Проверьте правильность DNS записей
- Убедитесь, что домен не использует CDN/прокси

### Сайт не загружается
- Проверьте переменные окружения в Vercel
- Проверьте логи сборки в Vercel Dashboard
- Убедитесь, что build проходит успешно локально

### HTTPS не работает
- Подождите 5-10 минут после настройки DNS
- Проверьте, что DNS записи правильные
- В Vercel должно быть "Valid Configuration" для домена


## Production: web-first workflow (todolnik.com)

The production VPS serves `/var/www/todolnik`. On the owner's Mac, run
`bash scripts/setup-web-deploy.sh` once using the existing trusted personal SSH
connection. It creates a separate GitHub Actions key restricted to write-only
rsync in the web root, pins the VPS host key and stores the key in GitHub
Secrets. Keep your personal SSH key private. The CI key is not an Android
signing key.

On pushes to `main`, GitHub Actions runs web tests, builds with the existing
Supabase client configuration, uploads assets before HTML and service worker,
and compares the live HTML and service worker with the built files. It does
not delete previously deployed assets or build any Android APK. Android builds
remain separate and manual. The first setup dispatches the workflow manually.

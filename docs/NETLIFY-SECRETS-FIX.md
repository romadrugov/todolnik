# 🔐 Исправление ошибки Secrets Scanning на Netlify

## Проблема

Netlify блокирует деплой, потому что сканер секретов находит переменные окружения в build output.

**Важно:** Для Supabase `VITE_SUPABASE_ANON_KEY` это **нормально** - это публичный ключ, который должен быть в клиентском коде. Но Netlify не знает об этом.

## ✅ Решение (выберите один вариант)

### Вариант 1: Игнорировать конкретные ключи (РЕКОМЕНДУЕТСЯ)

1. Зайдите в **Netlify Dashboard**
2. Выберите ваш сайт
3. **Site settings** → **Environment variables**
4. Добавьте новую переменную:
   - **Key:** `SECRETS_SCAN_OMIT_KEYS`
   - **Value:** `VITE_SUPABASE_ANON_KEY,VITE_SUPABASE_URL`
5. Нажмите **Save**
6. **Deploys** → **Trigger deploy** → **Clear cache and deploy site**

### Вариант 2: Игнорировать папку dist

1. В **Environment variables** добавьте:
   - **Key:** `SECRETS_SCAN_OMIT_PATHS`
   - **Value:** `dist,node_modules`
2. Сохраните и перезапустите деплой

### Вариант 3: Отключить сканирование (НЕ РЕКОМЕНДУЕТСЯ)

⚠️ **Только если вы понимаете риски!**

1. Добавьте переменную:
   - **Key:** `SECRETS_SCAN_ENABLED`
   - **Value:** `false`

## 🔍 Проверка перед деплоем

### Убедитесь, что .env файлы не в репозитории:

```bash
# Если используете git:
git ls-files | grep -E "\.env"

# Если находит .env файлы, удалите их:
git rm --cached .env .env.local
git commit -m "Remove .env files from git"
git push
```

### Проверьте .gitignore:

Убедитесь, что в `.gitignore` есть:
```
.env
.env.local
.env.*.local
```

## 📝 Почему это происходит?

1. **Vite встраивает переменные** с префиксом `VITE_` в build output
2. **Netlify сканирует** собранные файлы на предмет секретов
3. **Supabase anon key** - это публичный ключ, но сканер не знает об этом
4. **Решение:** Настроить Netlify чтобы игнорировать эти ключи

## ✅ После исправления

1. Добавьте `SECRETS_SCAN_OMIT_KEYS` в Netlify
2. Перезапустите деплой
3. Деплой должен пройти успешно

## 🆘 Если всё ещё не работает

1. Проверьте, что переменные окружения установлены в Netlify:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `GEMINI_API_KEY` (если используется)

2. Проверьте логи сборки в Netlify Dashboard

3. Убедитесь, что `.env` файлы не попали в репозиторий


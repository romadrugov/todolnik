#!/bin/bash

# Скрипт для сборки проекта для продакшена
# Использование: ./scripts/build-for-production.sh

set -e  # Остановить при ошибке

echo "🔨 Начинаю сборку проекта..."

# Проверка переменных окружения
if [ ! -f .env ]; then
    echo "❌ Ошибка: файл .env не найден!"
    echo "📝 Создай файл .env с переменными:"
    echo "   VITE_SUPABASE_URL=..."
    echo "   VITE_SUPABASE_ANON_KEY=..."
    exit 1
fi

# Загружаем переменные из .env
export $(cat .env | grep -v '^#' | xargs)

# Проверяем наличие обязательных переменных
if [ -z "$VITE_SUPABASE_URL" ] || [ -z "$VITE_SUPABASE_ANON_KEY" ]; then
    echo "❌ Ошибка: переменные окружения не установлены!"
    echo "   Проверь файл .env"
    exit 1
fi

echo "✅ Переменные окружения найдены"
echo "   VITE_SUPABASE_URL: ${VITE_SUPABASE_URL:0:30}..."
echo "   VITE_SUPABASE_ANON_KEY: ${VITE_SUPABASE_ANON_KEY:0:20}..."

# Очистка старой сборки
if [ -d "dist" ]; then
    echo "🧹 Очищаю старую сборку..."
    rm -rf dist
fi

# Сборка проекта
echo "🔨 Собираю проект..."
npm run build

# Проверка результата
if [ ! -f "dist/index.html" ]; then
    echo "❌ Ошибка: сборка не удалась! index.html не найден."
    exit 1
fi

echo "✅ Сборка завершена успешно!"
echo "📦 Файлы готовы в папке dist/"
echo ""
echo "📤 Следующие шаги:"
echo "   1. Загрузи все файлы из dist/ на сервер через Cyberduck"
echo "   2. Файл .htaccess уже включен в dist/ (для Apache)"
echo "   3. Проверь работу сайта"


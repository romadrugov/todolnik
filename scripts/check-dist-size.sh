#!/bin/bash

# Скрипт для проверки размера папки dist

echo "📊 Анализ размера папки dist/"
echo ""

if [ ! -d "dist" ]; then
    echo "❌ Папка dist не найдена!"
    echo "   Сначала выполни: npm run build"
    exit 1
fi

# Общий размер
TOTAL_SIZE=$(du -sh dist | awk '{print $1}')
echo "📦 Общий размер: $TOTAL_SIZE"
echo ""

# Размер по папкам
echo "📁 Размер по папкам:"
du -sh dist/* 2>/dev/null | sort -hr | head -10
echo ""

# Топ-10 самых больших файлов
echo "🔝 Топ-10 самых больших файлов:"
find dist -type f -exec ls -lh {} \; | awk '{print $5, $9}' | sort -hr | head -10
echo ""

# Проверка на source maps
MAP_COUNT=$(find dist -name "*.map" 2>/dev/null | wc -l | tr -d ' ')
if [ "$MAP_COUNT" -gt 0 ]; then
    MAP_SIZE=$(find dist -name "*.map" -exec du -ch {} + 2>/dev/null | tail -1 | awk '{print $1}')
    echo "⚠️  Найдено source maps: $MAP_COUNT файлов ($MAP_SIZE)"
    echo "   Рекомендуется отключить source maps для продакшена"
else
    echo "✅ Source maps не найдены (это хорошо для продакшена)"
fi
echo ""

# Проверка на node_modules (не должно быть)
if [ -d "dist/node_modules" ]; then
    echo "❌ ОШИБКА: В dist/ найдена папка node_modules!"
    echo "   Это не должно быть там. Удали её."
else
    echo "✅ node_modules не найдена в dist/ (это правильно)"
fi
echo ""

# Нормальный размер для React приложения
echo "💡 Справка:"
echo "   Нормальный размер dist/ для React приложения: 500 КБ - 2 МБ"
echo "   Если больше 5 МБ - что-то не так (source maps, лишние файлы)"


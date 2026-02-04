#!/bin/bash

# Скрипт для автоматического деплоя на сервер
# Использование: 
#   ./scripts/deploy.sh              - деплой текущей версии (без обновления версии)
#   ./scripts/deploy.sh patch        - обновить patch версию и задеплоить
#   ./scripts/deploy.sh minor        - обновить minor версию и задеплоить
#   ./scripts/deploy.sh major        - обновить major версию и задеплоить

set -e  # Остановить при ошибке

# Загружаем переменные из .env, если файл существует
if [ -f .env ]; then
    export $(cat .env | grep -v '^#' | grep DEPLOY_ | xargs 2>/dev/null || true)
fi

# Конфигурация сервера (можно переопределить через переменные окружения)
SERVER_USER="${DEPLOY_SERVER_USER:-romka}"
SERVER_HOST="${DEPLOY_SERVER_HOST:-46.243.6.135}"
SERVER_PATH="${DEPLOY_SERVER_PATH:-/var/www/todolnik}"
LOCAL_DIST="${DEPLOY_LOCAL_DIST:-dist}"

# Цвета для вывода
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${BLUE}🚀 Начинаю процесс деплоя...${NC}"
echo ""

# Проверка rsync
if ! command -v rsync &> /dev/null; then
    echo -e "${RED}❌ Ошибка: rsync не установлен!${NC}"
    echo "   Установи его через: brew install rsync"
    exit 1
fi

# Шаг 1: Обновление версии (если указано)
VERSION_TYPE=$1
if [ -n "$VERSION_TYPE" ]; then
    case $VERSION_TYPE in
        patch|minor|major)
            echo -e "${YELLOW}📌 Обновляю версию ($VERSION_TYPE)...${NC}"
            npm run version:$VERSION_TYPE
            echo -e "${GREEN}✅ Версия в package.json обновлена${NC}"
            
            # Обновляем версию в WELCOME.md
            CURRENT_VERSION=$(node -p "require('./package.json').version")
            if [ -f "WELCOME.md" ]; then
                # Обновляем версию в двух местах: в начале файла и в конце
                # Строка 4: **Версия приложения:** X.X.X
                # Строка 743: *Версия приложения: X.X.X*
                # Используем perl для более надежной замены (работает на macOS и Linux)
                if command -v perl &> /dev/null; then
                    # Используем одинарные кавычки для perl, чтобы bash не интерпретировал $1, $2
                    # CURRENT_VERSION подставляем через конкатенацию
                    perl -i -pe 's/(\*\*Версия приложения:\*\* )\d+\.\d+\.\d+/$1'$CURRENT_VERSION'/g' WELCOME.md
                    perl -i -pe 's/(\*Версия приложения: )\d+\.\d+\.\d+(\*)/$1'$CURRENT_VERSION'$2/g' WELCOME.md
                else
                    # Fallback на sed, если perl недоступен
                    if [[ "$OSTYPE" == "darwin"* ]]; then
                        # macOS использует другую версию sed (требует пустую строку после -i)
                        sed -i '' "s/\*\*Версия приложения:\*\* [0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*/\*\*Версия приложения:\*\* $CURRENT_VERSION/g" WELCOME.md
                        sed -i '' "s/\*Версия приложения: [0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\*/\*Версия приложения: $CURRENT_VERSION\*/g" WELCOME.md
                    else
                        # Linux версия sed
                        sed -i "s/\*\*Версия приложения:\*\* [0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*/\*\*Версия приложения:\*\* $CURRENT_VERSION/g" WELCOME.md
                        sed -i "s/\*Версия приложения: [0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\*/\*Версия приложения: $CURRENT_VERSION\*/g" WELCOME.md
                    fi
                fi
                echo -e "${GREEN}✅ Версия в WELCOME.md обновлена до $CURRENT_VERSION${NC}"
            else
                echo -e "${YELLOW}⚠️  WELCOME.md не найден, пропускаю обновление${NC}"
            fi
            echo ""
            ;;
        *)
            echo -e "${RED}❌ Неверный тип версии: $VERSION_TYPE${NC}"
            echo "   Используй: patch, minor или major"
            exit 1
            ;;
    esac
fi

# Читаем текущую версию
CURRENT_VERSION=$(node -p "require('./package.json').version")
echo -e "${BLUE}📦 Текущая версия: $CURRENT_VERSION${NC}"
echo ""

# Шаг 2: Сборка проекта
echo -e "${YELLOW}🔨 Создаю сборку проекта...${NC}"
npm run build

if [ ! -d "$LOCAL_DIST" ] || [ ! -f "$LOCAL_DIST/index.html" ]; then
    echo -e "${RED}❌ Ошибка: сборка не удалась! Папка $LOCAL_DIST не найдена или index.html отсутствует.${NC}"
    exit 1
fi

echo -e "${GREEN}✅ Сборка завершена${NC}"
echo ""

# Шаг 3: Проверка размера сборки
DIST_SIZE=$(du -sh "$LOCAL_DIST" | awk '{print $1}')
echo -e "${BLUE}📊 Размер сборки: $DIST_SIZE${NC}"
echo ""

# Шаг 4: Деплой на сервер
echo -e "${YELLOW}📤 Загружаю файлы на сервер...${NC}"
echo "   Сервер: $SERVER_USER@$SERVER_HOST"
echo "   Путь: $SERVER_PATH"
echo ""

# Используем rsync для синхронизации
# Опции:
# -a: архивный режим (сохраняет права, время и т.д.)
# -v: подробный вывод
# -z: сжатие при передаче
# --delete: удалить файлы на сервере, которых нет локально
# --exclude: исключить ненужные файлы
rsync -avz --delete \
    --exclude='.DS_Store' \
    --exclude='*.map' \
    "$LOCAL_DIST/" "$SERVER_USER@$SERVER_HOST:$SERVER_PATH/"

echo ""
echo -e "${GREEN}✅ Деплой завершён успешно!${NC}"
echo ""
echo -e "${BLUE}📋 Сводка:${NC}"
echo "   Версия: $CURRENT_VERSION"
echo "   Размер: $DIST_SIZE"
echo "   Сервер: $SERVER_USER@$SERVER_HOST:$SERVER_PATH"
echo ""
echo -e "${GREEN}🎉 Готово! Проверь работу приложения на сервере.${NC}"


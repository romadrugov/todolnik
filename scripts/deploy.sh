#!/bin/bash

# Скрипт для автоматического деплоя на сервер
# Использование: 
#   ./scripts/deploy.sh              - деплой текущей версии (без обновления версии)
#   ./scripts/deploy.sh patch        - обновить patch версию и задеплоить
#   ./scripts/deploy.sh minor        - обновить minor версию и задеплоить
#   ./scripts/deploy.sh major        - обновить major версию и задеплоить
#
# После успешного rsync: коммит package.json / package-lock.json / WELCOME.md и git push
# (папка dist в .gitignore — на сервер уходит rsync, в репозиторий — номер версии).
# Отключить push: DEPLOY_GIT_PUSH=0 ./scripts/deploy.sh patch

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

# Шаг 5: опционально — коммит bump версии и push в git (папка dist в .gitignore, в git уходит состояние релиза)
# Отключить: DEPLOY_GIT_PUSH=0 npm run deploy:patch
# Удалённый по умолчанию: origin (переопределить: DEPLOY_GIT_REMOTE=myfork)
DEPLOY_GIT_PUSH="${DEPLOY_GIT_PUSH:-1}"
DEPLOY_GIT_REMOTE="${DEPLOY_GIT_REMOTE:-origin}"

DEPLOY_GIT_SKIP=0
case "${DEPLOY_GIT_PUSH}" in
    0|false|FALSE|no|NO|off|OFF) DEPLOY_GIT_SKIP=1 ;;
esac

if [ "$DEPLOY_GIT_SKIP" -eq 1 ]; then
    echo -e "${BLUE}ℹ️  Git push отключён (DEPLOY_GIT_PUSH=$DEPLOY_GIT_PUSH)${NC}"
elif command -v git &> /dev/null && git rev-parse --is-inside-work-tree &> /dev/null; then
        PRESTAGED_COUNT=$(git diff --cached --name-only 2>/dev/null | wc -l | tr -d ' ')
        if [ "${PRESTAGED_COUNT:-0}" -gt 0 ]; then
            echo -e "${YELLOW}⚠️  В индексе уже были файлы до deploy — коммит может включить и их. Лучше сначала git status.${NC}"
        fi

        GIT_ADD_ARGS=""
        [ -f package.json ] && GIT_ADD_ARGS="$GIT_ADD_ARGS package.json"
        [ -f package-lock.json ] && GIT_ADD_ARGS="$GIT_ADD_ARGS package-lock.json"
        [ -f WELCOME.md ] && GIT_ADD_ARGS="$GIT_ADD_ARGS WELCOME.md"

        if [ -n "$GIT_ADD_ARGS" ]; then
            # shellcheck disable=SC2086
            git add $GIT_ADD_ARGS
        fi

        if git diff --cached --quiet 2>/dev/null; then
            echo -e "${BLUE}ℹ️  Git: нет изменений для коммита (версия/WELCOME не менялись) — push пропущен${NC}"
        else
            BRANCH=$(git branch --show-current 2>/dev/null || true)
            if [ -z "$BRANCH" ]; then
                echo -e "${YELLOW}⚠️  Git: не удалось определить ветку — отменяю коммит${NC}"
                git restore --staged $GIT_ADD_ARGS 2>/dev/null || git reset HEAD $GIT_ADD_ARGS 2>/dev/null || true
            else
                git commit -m "Release $CURRENT_VERSION"
                echo -e "${YELLOW}📤 Git: отправляю в $DEPLOY_GIT_REMOTE ($BRANCH)...${NC}"
                git push "$DEPLOY_GIT_REMOTE" "$BRANCH"
                echo -e "${GREEN}✅ Git: отправлено ($DEPLOY_GIT_REMOTE/$BRANCH)${NC}"
            fi
        fi
else
    echo -e "${YELLOW}⚠️  Git не найден или это не репозиторий — push в git пропущен${NC}"
fi

echo ""
echo -e "${BLUE}📋 Сводка:${NC}"
echo "   Версия: $CURRENT_VERSION"
echo "   Размер: $DIST_SIZE"
echo "   Сервер: $SERVER_USER@$SERVER_HOST:$SERVER_PATH"
echo ""
echo -e "${GREEN}🎉 Готово! Проверь работу приложения на сервере.${NC}"


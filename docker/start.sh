#!/bin/sh
# Точка входа production-образа: готовит базу и запускает веб-сервер на $PORT.
set -e

export PORT="${PORT:-8080}"

# Секреты сессий. Без явного значения создаём случайное: сессии не переживут перезапуск.
if [ -z "${APP_SECRET:-}" ]; then
    APP_SECRET="$(openssl rand -hex 32)"
    export APP_SECRET
fi

# Без внешней базы поднимаем PostgreSQL внутри контейнера.
if [ -z "${DATABASE_URL:-}" ]; then
    PG_BIN="$(ls -d /usr/lib/postgresql/*/bin | head -n 1)"
    PG_DATA=/var/lib/postgresql/app-data

    if [ ! -s "$PG_DATA/PG_VERSION" ]; then
        mkdir -p "$PG_DATA"
        chown postgres:postgres "$PG_DATA"
        su postgres -c "$PG_BIN/initdb -D $PG_DATA --auth=trust --encoding=UTF8 -U postgres" >/dev/null
    fi

    su postgres -c "$PG_BIN/pg_ctl -D $PG_DATA -o '-c listen_addresses=127.0.0.1 -c unix_socket_directories=/tmp' -w -l /tmp/postgres.log start" >/dev/null
    su postgres -c "$PG_BIN/psql -h 127.0.0.1 -U postgres -tc \"SELECT 1 FROM pg_database WHERE datname = 'app'\" | grep -q 1 \
        || $PG_BIN/createdb -h 127.0.0.1 -U postgres app"
    export DATABASE_URL='postgresql://postgres@127.0.0.1:5432/app?charset=utf8'
fi

# Владелец календаря. Пароль без явного значения создаётся случайным и печатается в лог.
export APP_OWNER_EMAIL="${APP_OWNER_EMAIL:-owner@example.com}"
export APP_OWNER_NAME="${APP_OWNER_NAME:-Владелец}"
export APP_OWNER_SLUG="${APP_OWNER_SLUG:-owner}"
if [ -z "${APP_OWNER_PASSWORD:-}" ]; then
    APP_OWNER_PASSWORD="$(openssl rand -hex 8)"
    export APP_OWNER_PASSWORD
    echo "APP_OWNER_PASSWORD не задан, сгенерирован пароль владельца: $APP_OWNER_PASSWORD"
fi

php bin/console doctrine:migrations:migrate --no-interaction --allow-no-migration --all-or-nothing
php bin/console app:setup

exec frankenphp run --config /etc/frankenphp/Caddyfile

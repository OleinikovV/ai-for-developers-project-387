#!/bin/sh
set -e

# Подготовка выполняется только при запуске веб-сервера,
# а не для разовых команд вида `docker compose run app ...`.
if [ "$1" = 'frankenphp' ]; then
    composer install --no-interaction --prefer-dist
    php bin/console doctrine:migrations:migrate --no-interaction --allow-no-migration --all-or-nothing
    if [ "${APP_ENV:-dev}" = 'dev' ]; then
        php bin/console app:setup
    fi
fi

exec docker-php-entrypoint "$@"

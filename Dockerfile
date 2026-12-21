# Production-образ: фронтенд, бэкенд и встроенный PostgreSQL в одном контейнере.
# Запуск: docker run -p 8080:8080 -e PORT=8080 <образ>
# Без DATABASE_URL внутри контейнера поднимается собственный PostgreSQL;
# данные тогда живут в файловой системе контейнера и пропадают вместе с ним.

# --- Сборка фронтенда ---
FROM node:26.15.0-alpine3.25@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e AS frontend
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY contract/package.json contract/
COPY frontend/package.json frontend/
RUN npm ci --no-audit --no-fund
COPY contract contract
COPY frontend frontend
RUN npm run build -w frontend

# --- Приложение ---
FROM dunglas/frankenphp:1.14.1-php8.4.28@sha256:055ee96d7d3dc72e7017bdb0e538bb8f979420e166343528b11af6c53183dd2f

RUN install-php-extensions @composer intl opcache pdo_pgsql zip

RUN apt-get update \
    && apt-get install -y --no-install-recommends git unzip postgresql openssl \
    && rm -rf /var/lib/apt/lists/*

ENV APP_ENV=prod \
    APP_DEBUG=0 \
    COMPOSER_ALLOW_SUPERUSER=1 \
    MAILER_DSN=null://null \
    PORT=8080

WORKDIR /app

COPY backend/docker/php.ini $PHP_INI_DIR/conf.d/zz-app.ini

# Зависимости ставятся отдельным слоем: он пересобирается, только если изменились composer.json/lock.
COPY backend/composer.json backend/composer.lock backend/symfony.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --no-interaction --prefer-dist

COPY backend/ ./
RUN composer install --no-dev --classmap-authoritative --no-interaction \
    && APP_SECRET=build DATABASE_URL=postgresql://build@localhost/build bin/console cache:warmup \
    && mkdir -p var

COPY --from=frontend /workspace/frontend/dist /app/frontend
COPY docker/Caddyfile /etc/frankenphp/Caddyfile
COPY --chmod=755 docker/start.sh /usr/local/bin/start

EXPOSE 8080
CMD ["start"]

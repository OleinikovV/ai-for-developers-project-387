# Образ для локальной разработки: FrankenPHP (веб-сервер + PHP) и нужные расширения.
FROM dunglas/frankenphp:1.14.1-php8.4.28@sha256:055ee96d7d3dc72e7017bdb0e538bb8f979420e166343528b11af6c53183dd2f

RUN install-php-extensions @composer intl opcache pdo_pgsql zip

RUN apt-get update \
    && apt-get install -y --no-install-recommends git unzip \
    && rm -rf /var/lib/apt/lists/*

COPY docker/php.ini $PHP_INI_DIR/conf.d/zz-app.ini
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/app-entrypoint

# Приложение работает по обычному HTTP, порт наружу задаётся в compose.yaml.
ENV SERVER_NAME=:80
ENV COMPOSER_ALLOW_SUPERUSER=1

WORKDIR /app

ENTRYPOINT ["app-entrypoint"]
CMD ["frankenphp", "run", "--config", "/etc/frankenphp/Caddyfile"]

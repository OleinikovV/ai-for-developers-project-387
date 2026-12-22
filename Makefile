# Все команды выполняются в Docker: PHP и Node на машине не нужны.
PHP = docker compose run --rm app
NODE = docker compose run --rm --no-deps web
JACTIONLINT = docker run --rm --network none -v "$(CURDIR)":/repo:ro -w /repo \
	ghcr.io/jdx/jactionlint:2.7.2@sha256:9fe82187b1e90d2abe4b479546913ff6fbdf7efb7e7b3a83e2dd82c4cb2ad8ad
GENERATED = contract/openapi.yaml frontend/src/api/generated

.PHONY: up down logs generate check-generated check test lint lint-workflows e2e fix race reset

up: ## Запустить проект: http://localhost:8080
	docker compose up --build

down:
	docker compose down

logs:
	docker compose logs -f

generate: ## OpenAPI из TypeSpec и клиент фронтенда из OpenAPI
	$(NODE) sh -c 'npm ci --no-audit --no-fund && npm run generate'

check-generated: ## После make generate: упасть, если результат расходится с коммитом
	@changes="$$(git status --porcelain --untracked-files=all --ignored -- $(GENERATED))" || exit 1; \
	if [ -n "$$changes" ]; then \
		echo 'Сгенерированные файлы расходятся с закоммиченными. Выполните make generate и закоммитьте результат:'; \
		echo "$$changes"; \
		git --no-pager diff HEAD -- $(GENERATED); \
		exit 1; \
	fi

check: test lint e2e ## Все обязательные проверки локально и в CI

test:
	$(PHP) sh -c 'composer install -q \
		&& bin/console doctrine:database:create --env=test --if-not-exists \
		&& bin/console doctrine:migrations:migrate --env=test --no-interaction -q \
		&& bin/phpunit'
	$(NODE) sh -c 'npm ci --no-audit --no-fund && npm test -w frontend && npm run build -w frontend'

lint-workflows: ## Проверить GitHub Actions workflow (jactionlint)
	$(JACTIONLINT) --no-color

lint: lint-workflows ## Статический анализ, стиль и проверка типов
	$(PHP) sh -c 'composer install -q && bin/console cache:warmup -q \
		&& bin/console doctrine:database:create --env=test --if-not-exists \
		&& bin/console doctrine:migrations:migrate --env=test --no-interaction -q \
		&& vendor/bin/phpstan analyse --no-progress \
		&& vendor/bin/php-cs-fixer fix --dry-run --diff \
		&& bin/console doctrine:schema:validate --env=test'
	$(NODE) sh -c 'apk add -q --no-cache git && npm ci --no-audit --no-fund && npm run typecheck -w frontend \
		&& node --test scripts/ && node scripts/check-sdk-usage.mjs'

e2e: ## Браузерный сценарий гостя (Playwright) против запущенного проекта; поднимает его сам
	docker compose up --build --wait -d web
	docker compose run --rm e2e

fix:
	$(PHP) vendor/bin/php-cs-fixer fix

race: ## 20 одновременных записей на одно время против запущенного проекта
	docker compose exec web node scripts/race.mjs

reset: ## Остановить и удалить данные базы
	docker compose down -v

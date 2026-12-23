# Все команды выполняются в Docker: PHP и Node на машине не нужны.
PHP = docker compose run --rm app
NODE = docker compose run --rm --no-deps web
PHP_AUDIT = docker compose run --rm --no-deps -T app
NODE_AUDIT = docker compose run --rm --no-deps -T web
JACTIONLINT = docker run --rm --network none -v "$(CURDIR)":/repo:ro -w /repo \
	ghcr.io/jdx/jactionlint:2.7.2@sha256:9fe82187b1e90d2abe4b479546913ff6fbdf7efb7e7b3a83e2dd82c4cb2ad8ad
GENERATED = contract/openapi.yaml frontend/src/api/generated

.PHONY: up down logs generate check-generated check audit audit-json test lint lint-workflows e2e fix race reset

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

audit: ## Проверить зависимости из всех lock-файлов на известные уязвимости; нужен интернет
	@status=0; \
	echo '== composer: backend'; \
	$(PHP) composer audit --locked || status=1; \
	$(NODE) sh -c 'status=0; for dir in . e2e .github/opencode; do echo "== npm: $$dir"; \
		(cd "$$dir" && npm audit --package-lock-only) || status=1; done; exit $$status' || status=1; \
	exit $$status

AUDIT_DIR ?= .audit

audit-json: ## Тот же аудит в JSON-файлы для scripts/audit-issues.mjs; найденные уязвимости не роняют
	@mkdir -p "$(AUDIT_DIR)"
	docker compose build -q app >&2
	$(PHP_AUDIT) composer audit --locked --format=json > "$(AUDIT_DIR)/composer-backend.json" || true
	$(NODE_AUDIT) npm audit --package-lock-only --json > "$(AUDIT_DIR)/npm-root.json" || true
	$(NODE_AUDIT) sh -c 'cd e2e && npm audit --package-lock-only --json' > "$(AUDIT_DIR)/npm-e2e.json" || true
	$(NODE_AUDIT) sh -c 'cd .github/opencode && npm audit --package-lock-only --json' > "$(AUDIT_DIR)/npm-opencode.json" || true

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

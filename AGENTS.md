# AGENTS.md

## Устройство проекта

«Календарь звонков» — сервис записи гостей на встречи. Бэкенд в `backend/` — модульный монолит на Symfony и Doctrine; фронтенд в `frontend/` — React и TypeScript; контракт API в `contract/` — TypeSpec и OpenAPI.

В модулях бэкенда используются `Controller`, `Service`, `Entity`, `Repository`, `Dto` и `View`. Сгенерированный клиент фронтенда находится в `frontend/src/api/generated`.

## Команды

Для разработки нужны Docker и Docker Compose; PHP, Composer и Node.js на хосте не требуются.

```bash
make up        # Запустить проект: http://localhost:8080
make check     # Все обязательные проверки: test + lint + e2e
make test      # PHPUnit, миграции тестовой БД, unit-тесты frontend (vitest) и его сборка
make lint      # PHPStan, PHP CS Fixer, Doctrine schema, TypeScript, проверка SDK во frontend и jactionlint
make e2e       # Браузерные сценарии (Playwright); сам поднимает проект
make audit     # Уязвимости в зависимостях (composer audit, npm audit); в make check не входит
make fix       # Автоисправить стиль PHP
make generate  # Обновить OpenAPI и клиентский SDK из TypeSpec
make check-generated # После generate: совпадает ли результат с коммитом
make race      # Проверить 20 конкурентных записей на запущенном проекте
make down      # Остановить проект
make logs      # Смотреть логи
```

Перед завершением изменений запускать `make check`; при изменении логики записи — также `make race`. GitHub Actions выполняет те же команды на каждый `push`, а перед ними — `make generate` и `make check-generated`: прогон падает, если сгенерированное расходится с закоммиченным.

`make race` оставляет в локальной базе одну запись за запуск, `make e2e` (входит в `make check`) — три отменённые; `make e2e` к тому же оставляет запущенным web-стек. Не запускать `make check` одновременно с `npm ci` в работающем проекте: у них общий том `node_modules`. `make reset` безвозвратно удаляет данные PostgreSQL: не запускать без явного разрешения пользователя.

## Правила

- Источник истины API — `contract/main.tsp`. После его изменения выполнить `make generate` и включить результаты в изменения.
- Не редактировать вручную `contract/openapi.yaml` и `frontend/src/api/generated`; фронтенд обращается к API только через SDK.
- Для изменений бизнес-логики добавлять или обновлять тесты. Тесты API должны соответствовать OpenAPI.
- При изменении поведения записи проверить и обновить описания страниц в `docs/pages/`, а также `README.md`, `docs/spec.md` и `GLOSSARY.md`.
- Все интерактивные названия в интерфейсе (кнопки, ссылки, поля, подписи действий и вкладок) должны быть написаны на русском языке.
- Не удалять и не редактировать `.github/workflows/hexlet-check.yml`.

## Agent skills

Скилы проекта лежат в `.claude/skills`, версии закреплены в `skills-lock.json` (восстановить: `npx skills install`).

### Issue tracker

Задачи ведутся в GitHub Issues этого репозитория, работа с ними — через `gh`. См. `docs/agents/issue-tracker.md`.

Задачи первого проекта (исходная спецификация и принятые решения) остались в репозитории [ai-for-developers-project-386](https://github.com/OleinikovV/ai-for-developers-project-386/issues); на них ссылается `docs/spec.md`.

### Domain docs

Один контекст: термины в `GLOSSARY.md` в корне, решения — в `docs/adr/`. См. `docs/agents/domain.md`.

## Коммиты

Использовать [Conventional Commits](https://www.conventionalcommits.org/ru/): `type(optional-scope): description`.

```text
feat(booking): add booking cancellation
fix(api): reject overlapping bookings
docs: update local setup instructions
ci: run project checks on every push
```

Основные типы: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`. Для обратно несовместимых изменений добавить `!` после типа или scope и пояснение `BREAKING CHANGE:` в теле коммита.

Коммит ссылается на тикет — GitHub issue этого репозитория. Номер указывать в подвале сообщения: `Refs #2`, а если коммит завершает тикет — `Closes #2`.

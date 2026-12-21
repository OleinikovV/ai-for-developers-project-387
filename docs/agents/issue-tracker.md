# Трекер задач: GitHub Issues

Задачи и спецификации проекта — issues репозитория [OleinikovV/ai-for-developers-project-387](https://github.com/OleinikovV/ai-for-developers-project-387/issues). Все операции выполнять через CLI `gh` (нужны `brew install gh` и `gh auth login`); репозиторий `gh` берёт из `git remote -v`.

Задачи первого проекта («Календарь звонков») остались в [OleinikovV/ai-for-developers-project-386](https://github.com/OleinikovV/ai-for-developers-project-386/issues) и только читаются. Номера вида `#1`–`#4` в `docs/spec.md` относятся к нему, а во всех остальных местах и в коммитах — к этому репозиторию.

## Команды

- **Прочитать задачу**: `gh issue view <номер> --json number,title,body,labels,comments`.
- **Список задач**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` с фильтрами `--label` и `--state`.
- **Создать задачу**: `gh issue create --title "..." --body "..."`; многострочное тело — через heredoc.
- **Комментарий**: `gh issue comment <номер> --body "..."`.
- **Метки**: `gh issue edit <номер> --add-label "..."` / `--remove-label "..."`.
- **Закрыть**: сначала объяснение через `gh issue comment <номер> --body "..."`, затем `gh issue close <номер>`.

Номера issues и pull request на GitHub общие: `#42` может быть и тем и другим. Проверять через `gh pr view 42`, иначе `gh issue view 42`.

Создавать задачи только в этом репозитории, никогда — в `mattpocock/skills`. Перед первым `gh issue create` в сессии сверить цель с `gh repo view --json nameWithOwner`.

## Когда скил просит

- **«найти задачу» (fetch the relevant ticket)** — прочитать её, как в «Прочитать задачу». Ссылки на задачи искать в сообщениях коммитов: `#123`, `Closes #45`.
- **«опубликовать в трекер» (publish to the issue tracker)** — создать GitHub issue, только с согласия пользователя.

Pull request не считаются запросами на доработку.

## Wayfinding operations

Как скил `wayfinder` ведёт карту в GitHub Issues. Карта и тикеты — обычные issues этого репозитория; подзадачи и блокировки — встроенные связи GitHub, они видны в интерфейсе issue. Нужна версия `gh` с флагами `--parent`, `--add-blocked-by` и полями `parent`, `blockedBy` в `--json` (проверено на 2.108); если `gh issue create --help` их не показывает — обновить `gh`.

- **Метки** (один раз на репозиторий): `gh label create "wayfinder:map" --force`, затем так же `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling`, `wayfinder:task`. Других меток карта и тикеты не получают.
- **Создать карту**: `gh issue create --title "..." --label "wayfinder:map" --body-file <файл>`.
- **Создать тикет**: `gh issue create --title "..." --label "wayfinder:<тип>" --parent <карта> --body-file <файл>`.
- **Связать блокировки** — вторым проходом, когда у всех тикетов уже есть номера: `gh issue edit <тикет> --add-blocked-by <номер>,<номер>`. Убрать связь: `--remove-blocked-by`.
- **Занять тикет** — до любой работы: `gh issue edit <тикет> --add-assignee "@me"`.
- **Фронтир** — открытые, не занятые тикеты карты, у которых все блокирующие закрыты, по порядку номеров:

  ```bash
  gh issue list --state open --limit 200 --json number,title,labels,assignees,parent,blockedBy \
    --jq '[.[] | select(.parent.number == <карта> and (.assignees | length) == 0 and all(.blockedBy.nodes[]; .state == "CLOSED")) | {number, title, type: ([.labels[].name | select(startswith("wayfinder:"))] | first)}] | sort_by(.number)'
  ```

- **Все тикеты карты**: `gh issue view <карта> --json subIssues --jq '.subIssues.nodes[] | {number, title, state}'`.
- **Записать решение**: `gh issue comment <тикет> --body-file <файл>`, затем `gh issue close <тикет>`, затем обновить раздел «Decisions so far» в теле карты: `gh issue edit <карта> --body-file <файл>` (сначала прочитать текущее тело через `gh issue view <карта> --json body --jq .body` — карту могут менять параллельные сессии).
- **Вне области**: короткое объяснение комментарием, `gh issue close <тикет> --reason "not planned"`, строка в разделе «Out of scope» карты.

В тексте для человека называть карту и тикеты по заголовку со ссылкой, а не голым `#номер`.

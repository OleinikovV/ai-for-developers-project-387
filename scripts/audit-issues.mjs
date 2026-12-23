// Разбирает JSON от `make audit-json`, заводит по issue на каждую уязвимость без дублей и пишет отчёт.
// Запуск: GITHUB_REPOSITORY=владелец/репозиторий node scripts/audit-issues.mjs КАТАЛОГ [--dry-run]
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { ghJson, TRUSTED } from './agent-discussion.mjs';

const LABEL = 'dependency-audit';
const ACTIONS_BOT = 'github-actions[bot]';
const SEVERITIES = ['critical', 'high', 'medium', 'moderate', 'low'];

/** Файлы, которые пишет `make audit-json`, и lock-файлы, которые они описывают. */
export const SOURCES = [
  { file: 'composer-backend.json', ecosystem: 'composer', lock: 'backend/composer.lock' },
  { file: 'npm-root.json', ecosystem: 'npm', lock: 'package-lock.json' },
  { file: 'npm-e2e.json', ecosystem: 'npm', lock: 'e2e/package-lock.json' },
  { file: 'npm-opencode.json', ecosystem: 'npm', lock: '.github/opencode/package-lock.json' },
];

const unique = (values) => [...new Set(values.filter(Boolean))];

function parseComposer(report) {
  if (!report.advisories) throw new Error('в ответе composer нет списка advisories');
  const vulnerabilities = Object.values(report.advisories)
    .flatMap((list) => Object.values(list))
    .map((advisory) => {
      const ghsa = advisory.sources?.map((source) => source.remoteId).find((id) => id?.startsWith('GHSA-'));
      const ids = unique([advisory.cve, ghsa, advisory.advisoryId]);
      return {
        package: advisory.packageName,
        ids,
        title: advisory.title,
        severity: advisory.severity,
        url: advisory.link,
        range: advisory.affectedVersions,
      };
    });
  return { vulnerabilities, abandoned: Object.keys(report.abandoned ?? {}) };
}

function parseNpm(report) {
  if (!report.vulnerabilities) throw new Error(report.message ?? 'в ответе npm нет списка vulnerabilities');
  // Строки в `via` — транзитивные зависимости: сама уязвимость описана объектом у пакета-источника.
  const vulnerabilities = Object.values(report.vulnerabilities)
    .flatMap((entry) => entry.via)
    .filter((via) => typeof via === 'object')
    .map((via) => ({
      package: via.name,
      ids: unique([via.url?.match(/GHSA(-\w{4}){3}/)?.[0] ?? `npm-${via.source}`]),
      title: via.title,
      severity: via.severity,
      url: via.url,
      range: via.range,
    }));
  return { vulnerabilities, abandoned: [] };
}

/**
 * Читает результаты аудита: уязвимости (одна на пару «пакет + идентификатор», даже если она есть
 * в нескольких lock-файлах), заброшенные пакеты и то, какие источники не удалось проверить.
 */
export function collect(dir) {
  const found = new Map();
  const abandoned = [];
  const sources = SOURCES.map((source) => {
    try {
      const report = JSON.parse(readFileSync(join(dir, source.file), 'utf8'));
      const parsed = (source.ecosystem === 'composer' ? parseComposer : parseNpm)(report);
      abandoned.push(...parsed.abandoned);
      for (const item of parsed.vulnerabilities) {
        const key = `${source.ecosystem}:${item.package}:${item.ids[0]}`;
        const known = found.get(key) ?? { ...item, key, ecosystem: source.ecosystem, locks: [] };
        known.locks = unique([...known.locks, source.lock]);
        found.set(key, known);
      }
      return { ...source, count: parsed.vulnerabilities.length };
    } catch (error) {
      return { ...source, error: error.message.split('\n')[0] };
    }
  });
  const rank = (item) => (SEVERITIES.indexOf(item.severity) + SEVERITIES.length + 1) % (SEVERITIES.length + 1);
  const vulnerabilities = [...found.values()].sort((a, b) => rank(a) - rank(b) || a.key.localeCompare(b.key));
  return { sources, vulnerabilities, abandoned };
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (text, word) => new RegExp(`(?<![\\w-])${escape(word)}(?![\\w-]|/\\w)`, 'i').test(text);
const marker = (key) => `<!-- ${LABEL}:${key} -->`;

/** Репозиторий публичный: issue постороннего не должно отменять заведение задачи. */
const trusted = (issue) =>
  !issue.pull_request && (issue.user?.login === ACTIONS_BOT || TRUSTED.includes(issue.author_association));

/**
 * Задача об этой уязвимости среди открытых и закрытых: по скрытому маркеру или, для заведённых
 * вручную, по названию пакета и идентификатору уязвимости в тексте.
 */
export function findIssue(vulnerability, issues) {
  const candidates = issues.filter(trusted);
  return (
    candidates.find((issue) => issue.body?.includes(marker(vulnerability.key))) ??
    candidates.find((issue) => {
      const text = `${issue.title}\n${issue.body ?? ''}`;
      return hasWord(text, vulnerability.package) && vulnerability.ids.some((id) => hasWord(text, id));
    })
  );
}

// Текст из баз уязвимостей и имена вида @scope/name берутся в код, чтобы GitHub не упоминал людей.
const code = (text) => `\`${String(text).replace(/[`\r\n]+/g, ' ').replaceAll('|', '¦')}\``;

export function issueFor(vulnerability) {
  const { package: name, ids, title, severity, url, range, locks, key } = vulnerability;
  return {
    title: `Уязвимость в ${name}: ${ids[0]} (${severity})`,
    body: [
      `- Пакет: ${code(name)}`,
      `- Идентификаторы: ${ids.join(', ')}`,
      `- Критичность: ${severity}`,
      `- Описание: ${code(title)}`,
      `- Уязвимые версии: ${code(range)}`,
      `- Где найдено: ${locks.map(code).join(', ')}`,
      `- Подробности: ${url ?? 'нет ссылки'}`,
      '',
      'Заведено проверкой зависимостей (`dependency-audit`). Готово, когда `make audit` больше не сообщает об этой уязвимости.',
      '',
      marker(key),
    ].join('\n'),
  };
}

export function renderReport({ sources, vulnerabilities, abandoned }, { dryRun, problems }) {
  const count = (status) => vulnerabilities.filter((item) => item.status === status).length;
  const failed = sources.some((source) => source.error) || problems.length > 0;
  let verdict = 'Уязвимостей не найдено.';
  if (vulnerabilities.length > 0) verdict = `Найдено уязвимостей: ${vulnerabilities.length}.`;
  if (failed) verdict = `Проверка неполная. ${vulnerabilities.length > 0 ? verdict : ''}`.trim();

  const lines = ['# Отчёт проверки зависимостей', '', `**${verdict}**`, ''];
  if (dryRun) lines.push('Пробный запуск: issues не создавались.', '');
  lines.push('| Источник | Результат |', '|---|---|');
  for (const { lock, error, count: found } of sources) {
    lines.push(`| ${code(lock)} | ${error ? `не проверен: ${code(error)}` : `проверен, уязвимостей: ${found}`} |`);
  }
  if (vulnerabilities.length > 0) {
    lines.push(
      '',
      `${dryRun ? `Будет создано задач: ${count('будет создана')}` : `Создано задач: ${count('создана')}`}; уже были открыты: ${count('уже есть')}; закрыты, но уязвимость остаётся: ${count('закрыта, уязвимость остаётся')}; не созданы: ${count('не создана')}.`,
      '',
      '| Критичность | Пакет | Уязвимость | Задача |',
      '|---|---|---|---|',
      ...vulnerabilities.map((item) => {
        const issue = item.issue ? `#${item.issue}, ` : '';
        return `| ${item.severity} | ${code(item.package)} | ${item.ids[0]} | ${issue}${item.status} |`;
      }),
    );
  }
  if (abandoned.length > 0) lines.push('', `Заброшенные пакеты: ${abandoned.map(code).join(', ')}.`);
  if (problems.length > 0) lines.push('', '## Ошибки', '', ...problems.map((problem) => `- ${code(problem)}`));
  return `${lines.join('\n')}\n`;
}

const gh = (args, input) => execFileSync('gh', args, { encoding: 'utf8', input }).trim();

async function main(dir, { dryRun }) {
  const result = collect(dir);
  const problems = [];
  const repo = process.env.GITHUB_REPOSITORY;
  const pause = Number(process.env.AUDIT_PAUSE_MS ?? 2000);
  let issues = null;
  if (result.vulnerabilities.length > 0) {
    try {
      if (!repo) throw new Error('не задан GITHUB_REPOSITORY');
      issues = ghJson('api', '--paginate', '--slurp', `repos/${repo}/issues?state=all&per_page=100`).flat();
      if (!dryRun) gh(['label', 'create', LABEL, '--repo', repo, '--force', '--description', 'Уязвимости зависимостей']);
    } catch (error) {
      // Без списка задач нельзя отличить новую уязвимость от уже заведённой.
      issues = null;
      problems.push(`не удалось подготовить трекер: ${error.message.split('\n')[0]}`);
    }
  }

  let stopped = issues === null;
  for (const item of result.vulnerabilities) {
    const existing = issues && findIssue(item, issues);
    if (existing) {
      item.issue = existing.number;
      item.status = existing.state === 'closed' ? 'закрыта, уязвимость остаётся' : 'уже есть';
    } else if (stopped) {
      item.status = 'не создана';
    } else if (dryRun) {
      item.status = 'будет создана';
    } else {
      try {
        const { title, body } = issueFor(item);
        const url = gh(['issue', 'create', '--repo', repo, '--title', title, '--label', LABEL, '--body-file', '-'], body);
        item.issue = Number(url.split('/').pop());
        item.status = 'создана';
        await sleep(pause); // GitHub ограничивает частое создание issues.
      } catch (error) {
        // Обычно это лимит запросов: остальные задачи заведёт следующий запуск.
        stopped = true;
        item.status = 'не создана';
        problems.push(`не удалось создать issue: ${error.message.split('\n').slice(0, 2).join(' ')}`);
      }
    }
  }

  const report = renderReport(result, { dryRun, problems });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'report.md'), report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
  console.log(report);

  const clean = result.vulnerabilities.length === 0 && problems.length === 0 && result.sources.every((s) => !s.error);
  process.exitCode = clean ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir, flag] = process.argv.slice(2);
  if (!dir || (flag && flag !== '--dry-run')) throw new Error('использование: audit-issues.mjs КАТАЛОГ [--dry-run]');
  await main(dir, { dryRun: flag === '--dry-run' });
}

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { collect, findIssue, issueFor, SOURCES } from './audit-issues.mjs';
import { stubGh } from './stub-gh.mjs';

const SCRIPT = fileURLToPath(new URL('./audit-issues.mjs', import.meta.url));

const composer = {
  advisories: {
    'symfony/mime': [
      {
        advisoryId: 'PKSA-aaaa',
        packageName: 'symfony/mime',
        cve: 'CVE-2026-1',
        title: 'Header injection',
        severity: 'high',
        link: 'https://example.com/1',
        affectedVersions: '<7.4.1',
        sources: [{ remoteId: 'GHSA-aaaa-bbbb-cccc' }],
      },
    ],
  },
  abandoned: {},
};

const npm = {
  vulnerabilities: {
    wrapper: { via: ['semver'] },
    semver: {
      via: [
        { source: 1, name: 'semver', title: 'ReDoS', severity: 'moderate', url: 'https://github.com/advisories/GHSA-dddd-eeee-ffff', range: '<7.8.6' },
      ],
    },
  },
};

/** Каталог с результатами аудита; `overrides` заменяет содержимое файлов, `null` — файла нет. */
function auditDir(overrides = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'audit-'));
  for (const { file, ecosystem } of SOURCES) {
    const empty = ecosystem === 'composer' ? { advisories: [] } : { vulnerabilities: {} };
    const content = file in overrides ? overrides[file] : empty;
    if (content !== null) writeFileSync(join(dir, file), JSON.stringify(content));
  }
  return dir;
}

test('одна уязвимость из двух lock-файлов считается один раз, транзитивные записи не дублируют её', () => {
  const { vulnerabilities, sources } = collect(
    auditDir({ 'composer-backend.json': composer, 'npm-root.json': npm, 'npm-e2e.json': npm }),
  );

  assert.deepEqual(
    vulnerabilities.map((item) => item.key),
    ['composer:symfony/mime:CVE-2026-1', 'npm:semver:GHSA-dddd-eeee-ffff'],
  );
  assert.deepEqual(vulnerabilities[1].locks, ['package-lock.json', 'e2e/package-lock.json']);
  assert.ok(sources.every((source) => !source.error));
});

test('отсутствующий и ошибочный результат помечают источник непроверенным', () => {
  const { sources } = collect(auditDir({ 'npm-root.json': { message: 'network error' }, 'npm-e2e.json': null }));

  assert.equal(sources[1].error, 'network error');
  assert.match(sources[2].error, /ENOENT/);
});

test('существующая задача находится по маркеру или по пакету с идентификатором', () => {
  const [vulnerability] = collect(auditDir({ 'composer-backend.json': composer })).vulnerabilities;
  const bot = { user: { login: 'github-actions[bot]' }, title: '' };
  const owner = { user: { login: 'someone' }, author_association: 'OWNER' };

  assert.ok(findIssue(vulnerability, [{ ...bot, body: issueFor(vulnerability).body }]));
  assert.ok(findIssue(vulnerability, [{ ...owner, title: 'Обновить symfony/mime', body: 'См. GHSA-aaaa-bbbb-cccc.' }]));
  // Другой идентификатор, другой пакет, посторонний автор и pull request — не дубль.
  assert.equal(findIssue(vulnerability, [{ ...owner, title: 'symfony/mime', body: 'CVE-2026-10' }]), undefined);
  assert.equal(findIssue(vulnerability, [{ ...owner, title: 'symfony/mailer', body: 'CVE-2026-1' }]), undefined);
  assert.equal(
    findIssue(vulnerability, [{ user: { login: 'x' }, author_association: 'NONE', title: 'symfony/mime CVE-2026-1' }]),
    undefined,
  );
  assert.equal(findIssue(vulnerability, [{ ...bot, pull_request: {}, body: issueFor(vulnerability).body }]), undefined);
});

function run(dir, responses, ...flags) {
  const env = { ...stubGh(dir, responses), GITHUB_REPOSITORY: 'o/r', AUDIT_PAUSE_MS: '0', GITHUB_STEP_SUMMARY: '' };
  const result = spawnSync(process.execPath, [SCRIPT, dir, ...flags], { env, encoding: 'utf8' });
  return { ...result, report: readFileSync(join(dir, 'report.md'), 'utf8') };
}

test('создаёт только отсутствующие задачи и пишет отчёт', () => {
  const dir = auditDir({ 'composer-backend.json': composer, 'npm-root.json': npm });
  const existing = { number: 3, state: 'open', title: 'symfony/mime: CVE-2026-1', author_association: 'OWNER' };

  const { status, report } = run(dir, {
    'repos/o/r/issues?state=all&per_page=100': [[existing]],
    'label create': '',
    // Подмена печатает JSON, то есть ссылку в кавычках.
    'issue create': 7,
  });

  assert.equal(status, 1);
  assert.match(report, /CVE-2026-1 \| #3, уже есть/);
  assert.match(report, /GHSA-dddd-eeee-ffff \| #7, создана/);
});

test('без списка задач ничего не создаёт, но отчёт есть', () => {
  const { status, report } = run(auditDir({ 'composer-backend.json': composer }), {});

  assert.equal(status, 1);
  assert.match(report, /Проверка неполная/);
  assert.match(report, /CVE-2026-1 \| не создана/);
});

test('пробный запуск считает будущие задачи и ничего не создаёт', () => {
  const dir = auditDir({ 'composer-backend.json': composer, 'npm-root.json': npm });

  const { report } = run(dir, { 'repos/o/r/issues?state=all&per_page=100': [[]] }, '--dry-run');

  assert.match(report, /Будет создано задач: 2;.*не созданы: 0/);
});

test('чистый аудит даёт отчёт и успешный код', () => {
  const { status, report } = run(auditDir(), {});

  assert.equal(status, 0);
  assert.match(report, /Уязвимостей не найдено/);
});

// Тесты проверки «работа агента дошла до pull request». Запуск: node --test scripts/
// Git настоящий (клон и bare-репозиторий во временном каталоге), подменён только gh.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./check-agent-pr.mjs', import.meta.url));
const AGENT = 'opencode-agent@users.noreply.github.com';

function git(cwd, ...args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
  }).trim();
}

function commit(repo, email = AGENT) {
  git(repo, '-c', 'user.name=t', '-c', `user.email=${email}`, 'commit', '-q', '--allow-empty', '-m', 'x');
}

// Как actions/checkout: неглубокий клон master.
function checkout() {
  const root = mkdtempSync(join(tmpdir(), 'agent-pr-'));
  const origin = join(root, 'origin.git');
  const seed = join(root, 'seed');
  const work = join(root, 'work');
  git(root, 'init', '-q', '--bare', '-b', 'master', origin);
  git(root, 'init', '-q', '-b', 'master', seed);
  commit(seed, 'human@example.com');
  commit(seed, 'human@example.com');
  git(seed, 'push', '-q', origin, 'master');
  git(root, 'init', '-q', '-b', 'master', work);
  git(work, 'remote', 'add', 'origin', `file://${origin}`);
  git(work, 'fetch', '-q', '--depth=1', 'origin');
  git(work, 'checkout', '-q', 'master');
  return { root, origin, seed, work };
}

// Подмена gh: отдаёт то, что вернул бы `gh pr list --head <ветка> --json ...`.
function check({ root, work }, pullRequests = {}) {
  const bin = join(root, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(
    join(bin, 'gh'),
    `#!/usr/bin/env node
const args = process.argv.slice(2);
const head = args[args.indexOf('--head') + 1];
console.log(JSON.stringify((${JSON.stringify(pullRequests)})[head] ?? []));
`,
  );
  chmodSync(join(bin, 'gh'), 0o755);
  return spawnSync(process.execPath, [SCRIPT], {
    cwd: work,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` },
  });
}

const pr = (state = 'OPEN', headRefOid = '', isCrossRepository = false) => ({
  state,
  headRefOid,
  isCrossRepository,
});

test('запушенная ветка без pull request — ошибка с именем ветки', () => {
  const repo = checkout();
  git(repo.work, 'checkout', '-q', '-b', 'feat/x');
  commit(repo.work);
  git(repo.work, 'push', '-q', 'origin', 'feat/x');

  const result = check(repo);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /feat\/x.*без pull request/);
});

function pushedBranch(name = 'feat/x') {
  const repo = checkout();
  git(repo.work, 'checkout', '-q', '-b', name);
  commit(repo.work);
  git(repo.work, 'push', '-q', 'origin', name);
  return { ...repo, head: git(repo.work, 'rev-parse', 'HEAD') };
}

test('запушенная ветка с открытым pull request проходит', () => {
  const repo = pushedBranch();
  const result = check(repo, { 'feat/x': [pr('OPEN', repo.head)] });
  assert.equal(result.status, 0, result.stderr);
});

test('pull request с этим коммитом, уже слитый человеком, тоже считается', () => {
  const repo = pushedBranch();
  const result = check(repo, { 'feat/x': [pr('MERGED', repo.head)] });
  assert.equal(result.status, 0, result.stderr);
});

test('старый закрытый pull request той же ветки и pull request из форка не считаются', () => {
  const repo = pushedBranch();
  const result = check(repo, {
    'feat/x': [pr('CLOSED', '0'.repeat(40)), pr('OPEN', '1'.repeat(40), true)],
  });
  assert.equal(result.status, 1);
});

test('отклонённый сервером push — ошибка, ветка на сервере не появилась', () => {
  const repo = checkout();
  writeFileSync(join(repo.origin, 'hooks', 'pre-receive'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  git(repo.work, 'checkout', '-q', '-b', 'feat/x');
  commit(repo.work);
  assert.throws(() => git(repo.work, 'push', '-q', 'origin', 'feat/x'));

  const result = check(repo);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /не запушены.*feat\/x/s);
  assert.equal(git(repo.origin, 'branch', '--list', 'feat/x'), '');
});

test('коммит агента в detached HEAD без push — ошибка', () => {
  const repo = checkout();
  git(repo.work, 'checkout', '-q', '--detach');
  commit(repo.work);
  const result = check(repo);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /не запушены/);
});

test('агент только ответил комментарием: пустая локальная ветка и чужие коммиты не ошибка', () => {
  const repo = checkout();
  git(repo.work, 'branch', 'empty');
  git(repo.work, 'checkout', '-q', '-b', 'from-fork');
  commit(repo.work, 'human@example.com');
  const result = check(repo);
  assert.equal(result.status, 0, result.stderr);
});

test('ветка, полученная fetch, а не запушенная этим запуском, не проверяется', () => {
  const repo = checkout();
  git(repo.seed, 'checkout', '-q', '-b', 'someone-else');
  commit(repo.seed);
  git(repo.seed, 'push', '-q', repo.origin, 'someone-else');
  git(repo.work, 'fetch', '-q', 'origin');
  const result = check(repo);
  assert.equal(result.status, 0, result.stderr);
});

test('пустая ветка на сервере (без pull request) — ошибка', () => {
  const repo = checkout();
  git(repo.work, 'push', '-q', 'origin', 'master:empty');
  const result = check(repo);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /empty.*без pull request/);
});

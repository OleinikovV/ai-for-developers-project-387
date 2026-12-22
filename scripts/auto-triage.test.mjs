import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { selectIssue, verifyResult } from './auto-triage.mjs';

const START = '2026-12-24T09:00:00Z';

function opened(issue = {}) {
  return {
    action: 'opened',
    issue: {
      number: 12,
      body: 'Хочу отменять встречи',
      created_at: '2026-12-24T10:00:00Z',
      author_association: 'OWNER',
      user: { login: 'owner', type: 'User' },
      ...issue,
    },
  };
}

const select = (input = {}) => selectIssue({ event: opened(), start: START, comments: [], issues: [], ...input });
const createdAt = (created_at) => select({ event: opened({ created_at }) }).run;

test('обращение доверенного автора внутри суточного окна запускает автотриаж', () => {
  assert.equal(select().run, true);
});

test('суточное окно — [старт, старт + 24 часа)', () => {
  assert.equal(createdAt('2026-12-24T08:59:59Z'), false);
  assert.equal(createdAt('2026-12-24T09:00:00Z'), true);
  assert.equal(createdAt('2026-12-25T08:59:59Z'), true);
  assert.equal(createdAt('2026-12-25T09:00:00Z'), false);
  assert.equal(createdAt('2027-01-01T00:00:00Z'), false);
});

test('запускают только авторы OWNER, COLLABORATOR и MEMBER', () => {
  for (const author_association of ['OWNER', 'COLLABORATOR', 'MEMBER']) {
    assert.equal(select({ event: opened({ author_association }) }).run, true, author_association);
  }
  for (const author_association of ['CONTRIBUTOR', 'FIRST_TIME_CONTRIBUTOR', 'FIRST_TIMER', 'MANNEQUIN', 'NONE']) {
    assert.equal(select({ event: opened({ author_association }) }).run, false, author_association);
  }
});

test('обращение от бота не запускает автотриаж', () => {
  const user = { login: 'github-actions[bot]', type: 'Bot' };
  assert.equal(select({ event: opened({ user }) }).run, false);
});

test('обращение с маркером результата автотриажа не запускает его снова', () => {
  const body = 'Спецификация\n<!-- auto-triage:source=7 -->';
  assert.equal(select({ event: opened({ body }) }).run, false);
});

test('обращение без тела подходит', () => {
  assert.equal(select({ event: opened({ body: null }) }).run, true);
});

const botComment = { user: { login: 'github-actions[bot]' }, body: 'Спецификация: #13\n<!-- auto-triage:result -->' };

test('уже разобранное обращение не запускает автотриаж повторно', () => {
  assert.equal(select({ comments: [botComment] }).run, false);
});

test('маркер в комментарии человека и обычный комментарий бота не мешают запуску', () => {
  const quoted = { ...botComment, user: { login: 'owner' } };
  const unrelated = { ...botComment, body: 'Проверки прошли' };
  assert.equal(select({ comments: [quoted, unrelated] }).run, true);
});

test('без обязательных данных события автотриаж не запускается', () => {
  const broken = [
    {},
    { action: 'edited', issue: opened().issue },
    opened({ number: undefined }),
    opened({ created_at: undefined }),
    opened({ created_at: 'вчера' }),
    opened({ author_association: undefined }),
    opened({ user: null }),
    opened({ pull_request: {} }),
  ];
  for (const event of broken) assert.equal(select({ event }).run, false, JSON.stringify(event));
});

test('без момента старта автотриаж выключен', () => {
  assert.equal(select({ start: '' }).run, false);
  assert.equal(select({ start: undefined }).run, false);
});

test('момент старта не в UTC — ошибка настройки, а не тихий пропуск', () => {
  for (const start of ['2026-12-24T09:00:00', '2026-12-24T12:00:00+03:00', '2026-02-30T09:00:00Z', 'завтра']) {
    assert.throws(() => select({ start }), /AUTOTRIAGE_START/, start);
  }
});

const specIssue = (over = {}) => ({
  number: 13,
  body: 'Спецификация\n<!-- auto-triage:source=12 -->',
  user: { login: 'github-actions[bot]' },
  labels: [{ name: 'ready-for-agent' }],
  ...over,
});

test('спецификация, опубликованная до сбоя, переиспользуется при повторном прогоне', () => {
  assert.equal(select().spec, null);
  assert.equal(select({ issues: [specIssue()] }).spec, 13);
});

test('чужие спецификации и маркер от человека не считаются спецификацией обращения', () => {
  const issues = [
    specIssue({ body: '<!-- auto-triage:source=120 -->' }),
    specIssue({ user: { login: 'owner' } }),
    specIssue({ body: null }),
  ];
  assert.equal(select({ issues }).spec, null);
});

const verify = (input = {}) => verifyResult({ number: 12, comments: [botComment], issues: [specIssue()], ...input });

test('результат принят: одна спецификация с меткой и один комментарий со ссылкой на неё', () => {
  assert.equal(verify(), null);
  const linked = { ...botComment, body: 'https://github.com/o/r/issues/13\n<!-- auto-triage:result -->' };
  assert.equal(verify({ comments: [linked] }), null);
});

test('неполный или задвоенный результат — ошибка', () => {
  assert.match(verify({ issues: [] }), /спецификац/);
  assert.match(verify({ issues: [specIssue(), specIssue({ number: 14 })] }), /спецификац/);
  assert.match(verify({ issues: [specIssue({ labels: [] })] }), /ready-for-agent/);
  assert.match(verify({ comments: [] }), /комментари/);
  assert.match(verify({ comments: [botComment, botComment] }), /комментари/);
  assert.match(verify({ comments: [{ ...botComment, body: '#130\n<!-- auto-triage:result -->' }] }), /ссылк/);
});

test('CLI: select пишет решение в GITHUB_OUTPUT, verify падает без результата', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'auto-triage-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = (name, data) => {
    writeFileSync(join(dir, name), JSON.stringify(data));
    return join(dir, name);
  };
  const output = join(dir, 'output');
  const env = {
    AUTOTRIAGE_START: START,
    GITHUB_EVENT_PATH: file('event.json', opened()),
    GITHUB_OUTPUT: output,
  };
  const script = fileURLToPath(new URL('./auto-triage.mjs', import.meta.url));
  // gh api --paginate --slurp отдаёт массив страниц.
  const run = (command, comments, issues) =>
    spawnSync(process.execPath, [script, command, file('comments.json', [comments]), file('issues.json', [issues])], {
      env,
      encoding: 'utf8',
    });

  assert.equal(run('select', [], [specIssue()]).status, 0);
  assert.equal(readFileSync(output, 'utf8'), 'run=true\nspec=13\n');
  assert.equal(run('verify', [botComment], [specIssue()]).status, 0);
  const failed = run('verify', [], []);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /::error::/);
});

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { stubGh } from './stub-gh.mjs';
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

const select = (input = {}) =>
  selectIssue({ event: opened(), start: START, comments: [], issues: [], links: [], ...input });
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

const ticket = (number, position, after = 'none', over = {}) => ({
  number,
  body: `Тикет\n<!-- auto-triage:ticket of=12 n=${position} after=${after} -->`,
  user: { login: 'github-actions[bot]' },
  labels: [{ name: 'ready-for-agent' }],
  ...over,
});
// Форма `gh issue list --json number,parent,blockedBy`.
const link = (number, parent, blockers = []) => ({
  number,
  parent: parent ? { number: parent } : null,
  blockedBy: { nodes: blockers.map((n) => ({ number: n })), totalCount: blockers.length },
});
const comment = (body) => ({ ...botComment, id: 501, body: `${body}\n<!-- auto-triage:result -->` });

const published = [specIssue(), ticket(14, '1/2'), ticket(15, '2/2', '1')];
const linked = [link(14, 13), link(15, 13, [14])];
const summary = comment('Спецификация: #13, тикеты: #14, #15');

const verify = (input = {}) =>
  verifyResult({ number: 12, comments: [summary], issues: published, links: linked, ...input });

test('результат принят: спецификация, её тикеты-подзадачи с блокировками и комментарий со всеми ссылками', () => {
  assert.equal(verify(), null);
  const urls = comment('https://github.com/o/r/issues/13 https://github.com/o/r/issues/14 #15');
  assert.equal(verify({ comments: [urls] }), null);
});

test('неполный или задвоенный результат — ошибка', () => {
  assert.match(verify({ issues: published.slice(1) }), /спецификац/);
  assert.match(verify({ issues: [...published, specIssue({ number: 16 })] }), /спецификац/);
  assert.match(verify({ issues: [specIssue({ labels: [] }), ...published.slice(1)] }), /ready-for-agent/);
  assert.match(verify({ comments: [] }), /комментари/);
  assert.match(verify({ comments: [summary, summary] }), /комментари/);
  assert.match(verify({ comments: [comment('#130 #14 #15')] }), /ссылк.*#13/);
  assert.match(verify({ comments: [comment('#13 #14 #150')] }), /ссылк.*#15/);
});

test('тикеты должны покрывать разбиение целиком и без дублей', () => {
  const spec = specIssue();
  assert.match(verify({ issues: [spec] }), /тикет/);
  assert.match(verify({ issues: [spec, ticket(14, '1/2')] }), /тикет/);
  assert.match(verify({ issues: [...published, ticket(16, '2/2', '1')] }), /тикет/);
  assert.match(verify({ issues: [spec, ticket(14, '1/2'), ticket(15, '2/3', '1')] }), /тикет/);
  const unparsable = ticket(15, '2/2', '1', { body: '<!-- auto-triage:ticket of=12 -->' });
  assert.match(verify({ issues: [spec, ticket(14, '1/2'), unparsable] }), /маркер.*#15/);
});

test('тикет чужого обращения или от человека не считается тикетом', () => {
  const foreign = [
    ticket(16, '1/1', 'none', { body: '<!-- auto-triage:ticket of=120 n=1/1 after=none -->' }),
    ticket(17, '1/2', 'none', { user: { login: 'owner' } }),
  ];
  assert.equal(verify({ issues: [...published, ...foreign] }), null);
});

test('каждый тикет — подзадача спецификации с меткой ready-for-agent', () => {
  const unlabeled = [specIssue(), ticket(14, '1/2', 'none', { labels: [] }), ticket(15, '2/2', '1')];
  assert.match(verify({ issues: unlabeled }), /#14.*ready-for-agent/);
  assert.match(verify({ links: [link(14, 13), link(15, null, [14])] }), /#15.*подзадач/);
  assert.match(verify({ links: [link(14, 12), link(15, 13, [14])] }), /#14.*подзадач/);
  assert.match(verify({ links: [link(14, 13)] }), /#15.*подзадач/);
});

test('нативные блокировки совпадают с порядком выполнения', () => {
  assert.match(verify({ links: [link(14, 13), link(15, 13)] }), /#15.*блокиров/);
  assert.match(verify({ links: [link(14, 13, [15]), link(15, 13, [14])] }), /#14.*блокиров/);
  // Блокирующий тикет публикуется раньше: ссылка вперёд или на себя означает цикл.
  const cycle = [specIssue(), ticket(14, '1/2', '2'), ticket(15, '2/2', '1')];
  assert.match(verify({ issues: cycle, links: [link(14, 13, [15]), link(15, 13, [14])] }), /#14.*блокиров/);
});

test('тикеты, опубликованные до сбоя, передаются повторному прогону', () => {
  assert.deepEqual(select().tickets, []);
  // Комментария ещё нет: прогон упал между тикетами и комментарием.
  assert.deepEqual(select({ issues: [specIssue(), ticket(14, '1/3')] }), {
    run: true,
    reason: 'обращение подходит',
    spec: 13,
    tickets: [14],
    comment: null,
  });
});

test('уже разобранное обращение не запускает автотриаж повторно', () => {
  assert.equal(select({ comments: [summary], issues: published, links: linked }).run, false);
});

test('комментарий результата при непройденной проверке не делает повторный прогон зелёным', () => {
  // Агент оставил комментарий, но не выставил блокировку: проверка упала, повторный прогон чинит.
  const rerun = select({ comments: [summary], issues: published, links: [link(14, 13), link(15, 13)] });
  assert.equal(rerun.run, true);
  assert.equal(rerun.spec, 13);
  assert.deepEqual(rerun.tickets, [14, 15]);
  assert.equal(rerun.comment, summary.id);
});

test('созданный тикет не запускает автотриаж', () => {
  assert.equal(select({ event: opened({ body: ticket(14, '1/1').body }) }).run, false);
});

test('CLI: сам читает GitHub, select пишет решение в GITHUB_OUTPUT, verify падает без результата', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'auto-triage-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'event.json'), JSON.stringify(opened()));
  const output = join(dir, 'output');
  const script = fileURLToPath(new URL('./auto-triage.mjs', import.meta.url));
  const run = (command, comments, issues, links) => {
    // gh api --paginate --slurp отдаёт массив страниц, gh issue list --json — плоский массив.
    const env = stubGh(dir, {
      'repos/o/r/issues/12/comments': [comments],
      'repos/o/r/issues': [issues],
      'issue list': links,
    });
    rmSync(output, { force: true });
    return spawnSync(process.execPath, [script, command], {
      env: {
        ...env,
        AUTOTRIAGE_START: START,
        GITHUB_EVENT_PATH: join(dir, 'event.json'),
        GITHUB_OUTPUT: output,
        GITHUB_REPOSITORY: 'o/r',
      },
      encoding: 'utf8',
    });
  };

  assert.equal(run('select', [], published, linked).status, 0);
  assert.equal(readFileSync(output, 'utf8'), 'run=true\nspec=13\ntickets=14 15\ncomment=\n');
  assert.equal(run('select', [summary], published, []).status, 0);
  assert.equal(readFileSync(output, 'utf8'), 'run=true\nspec=13\ntickets=14 15\ncomment=501\n');
  assert.equal(run('verify', [summary], published, linked).status, 0);
  const failed = run('verify', [], [], []);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /::error::/);
});

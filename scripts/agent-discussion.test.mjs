import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { stubGh } from './stub-gh.mjs';

const SCRIPT = fileURLToPath(new URL('./agent-discussion.mjs', import.meta.url));

const by = (author_association, body, over = {}) => ({
  user: { login: author_association.toLowerCase() },
  author_association,
  body,
  ...over,
});

function discussion(t, responses) {
  const dir = mkdtempSync(join(tmpdir(), 'discussion-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = { ...stubGh(dir, responses), GITHUB_REPOSITORY: 'o/r', NUMBER: '12' };
  const result = spawnSync(process.execPath, [SCRIPT], { env, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

const issue = by('NONE', 'Не работает отмена', { title: 'Отмена встреч' });
const outsiders = ['NONE', 'CONTRIBUTOR', 'FIRST_TIME_CONTRIBUTOR', 'FIRST_TIMER', 'MANNEQUIN'];

test('в тексте для агента только комментарии OWNER, MEMBER и COLLABORATOR', (t) => {
  const text = discussion(t, {
    'repos/o/r/issues/12': issue,
    'repos/o/r/issues/12/comments': [
      [by('OWNER', 'от владельца'), ...outsiders.map((role) => by(role, `чужое ${role}`))],
      [by('MEMBER', 'от участника'), by('COLLABORATOR', 'от соавтора')],
    ],
  });
  assert.match(text, /Отмена встреч[\s\S]*Не работает отмена/);
  assert.match(text, /от владельца[\s\S]*от участника[\s\S]*от соавтора/);
  assert.doesNotMatch(text, /чужое/);
});

test('у pull request так же фильтруются ревью и комментарии к строкам', (t) => {
  const text = discussion(t, {
    'repos/o/r/issues/12': { ...issue, pull_request: {} },
    'repos/o/r/issues/12/comments': [[]],
    'repos/o/r/pulls/12/comments': [
      [by('OWNER', 'переименуй', { path: 'src/a.ts', line: 7 }), by('NONE', 'чужое', { path: 'src/a.ts', line: 7 })],
    ],
    'repos/o/r/pulls/12/reviews': [[by('MEMBER', 'в целом хорошо'), by('NONE', 'чужое'), by('OWNER', '')]],
  });
  assert.match(text, /src\/a\.ts:7[\s\S]*переименуй/);
  assert.match(text, /в целом хорошо/);
  assert.doesNotMatch(text, /чужое/);
});

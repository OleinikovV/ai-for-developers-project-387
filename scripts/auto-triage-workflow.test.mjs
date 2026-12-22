// Договорённости между промптом workflow и разбором результата в auto-triage.mjs.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { verifyResult } from './auto-triage.mjs';

const read = (name) => {
  const applied = new URL(`../.github/workflows/${name}`, import.meta.url);
  const pending = new URL(`../.github/pending-workflows/${name}`, import.meta.url);
  return readFileSync(existsSync(applied) ? applied : pending, 'utf8');
};
const workflow = read('auto-triage.yml');

test('маркеры и метка из промпта — те, что принимает проверка результата', () => {
  const marker = (kind) => {
    const found = workflow.match(new RegExp(`<!-- auto-triage:${kind}[^>]*-->`));
    assert.ok(found, `в workflow нет маркера ${kind}`);
    return found[0].replace('$NUMBER', '12').replace('POSITION/TOTAL', '1/1').replace('BLOCKERS', 'none');
  };
  const labels = [...workflow.matchAll(/--label ([\w-]+)/g)].map((match) => ({ name: match[1] }));
  assert.equal(labels.length, 2, 'метка нужна и спецификации, и тикету');

  const published = (number, body, label) => ({
    number,
    body,
    user: { login: 'github-actions[bot]' },
    labels: [label],
  });
  const problem = verifyResult({
    number: 12,
    issues: [published(13, marker('source'), labels[0]), published(14, marker('ticket'), labels[1])],
    links: [{ number: 14, parent: { number: 13 }, blockedBy: { nodes: [] } }],
    comments: [{ user: { login: 'github-actions[bot]' }, body: `#13 #14\n${marker('result')}` }],
  });
  assert.equal(problem, null);
});

test('gh issue create без терминала требует --title', () => {
  const commands = workflow.split('\n').filter((line) => line.includes('gh issue create'));
  assert.equal(commands.length, 2);
  for (const command of commands) assert.match(command, /--title /, command);
});

test('агент не читает обсуждение в обход фильтра авторов', () => {
  for (const name of ['auto-triage.yml', 'opencode.yml']) {
    // Этот pending-файл читается напрямую: применённый opencode.yml может отставать от него.
    const text = readFileSync(new URL(`../.github/pending-workflows/${name}`, import.meta.url), 'utf8');
    assert.match(text, /agent-discussion\.mjs/, name);
    assert.doesNotMatch(text, /view \$NUMBER --comments/, name);
  }
});

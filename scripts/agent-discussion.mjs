// Текст обсуждения обращения или pull request для агента: комментарии посторонних в него не попадают.
// Запуск: GITHUB_REPOSITORY=o/r NUMBER=12 node agent-discussion.mjs (нужен gh с GH_TOKEN).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Роли авторов, чьи обращения и комментарии может читать и выполнять агент. */
export const TRUSTED = ['OWNER', 'COLLABORATOR', 'MEMBER'];

export const ghJson = (...args) =>
  JSON.parse(execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));

const section = (title, item) => `## ${title} — ${item.user?.login} (${item.author_association})\n\n${item.body ?? ''}`;

function render(number) {
  const repo = process.env.GITHUB_REPOSITORY;
  const list = (path) => ghJson('api', '--paginate', '--slurp', `repos/${repo}/${path}`).flat();
  const trusted = (items) => items.filter((item) => TRUSTED.includes(item.author_association) && item.body);

  const issue = ghJson('api', `repos/${repo}/issues/${number}`);
  const sections = [
    section(`#${number} ${issue.title}`, issue),
    ...trusted(list(`issues/${number}/comments`)).map((c) => section('Comment', c)),
  ];
  if (issue.pull_request) {
    sections.push(
      ...trusted(list(`pulls/${number}/reviews`)).map((r) => section('Review', r)),
      ...trusted(list(`pulls/${number}/comments`)).map((c) =>
        section(`Review comment on ${c.path}:${c.line ?? c.original_line}`, c),
      ),
    );
  }
  return sections.join('\n\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(render(process.env.NUMBER));
}

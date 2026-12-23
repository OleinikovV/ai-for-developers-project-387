// Проверка после запуска агента: всё, что он закоммитил и запушил, дошло до pull request.
// Запуск в корне репозитория: node check-agent-pr.mjs (нужны git и gh с GH_TOKEN).
import { execFileSync } from 'node:child_process';

const run = (command, ...args) => execFileSync(command, args, { encoding: 'utf8' }).trim();
const lines = (text) => text.split('\n').filter(Boolean);

// Git записывает «update by push» в reflog remote-ветки только после принятого сервером push.
const pushedBranches = lines(run('git', 'for-each-ref', '--format=%(refname)', 'refs/remotes/origin'))
  .filter((ref) => run('git', 'reflog', 'show', '--format=%gs', ref).includes('update by push'))
  .map((ref) => ref.replace('refs/remotes/origin/', ''));

const errors = [];
for (const branch of pushedBranches) {
  const pullRequests = JSON.parse(
    run('gh', 'pr', 'list', '--head', branch, '--state', 'all', '--json', 'state,headRefOid,isCrossRepository'),
  );
  const head = run('git', 'rev-parse', `refs/remotes/origin/${branch}`);
  const delivered = pullRequests.some(
    (pr) => !pr.isCrossRepository && (pr.state === 'OPEN' || pr.headRefOid === head),
  );
  if (!delivered) {
    errors.push(`Ветка ${branch} ушла в репозиторий без pull request.`);
  }
}

// Коммиты самого агента, которых нет ни в одной remote-ветке: push отклонён или не выполнен.
const lost = lines(
  run(
    'git',
    'log',
    '--format=%h %s%d',
    '--committer=opencode-agent@users.noreply.github.com',
    'HEAD',
    '--branches',
    '--not',
    '--remotes',
  ),
);
if (lost.length > 0) {
  errors.push(`Коммиты агента не запушены (push отклонён или не выполнен):\n${lost.join('\n')}`);
}

if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}

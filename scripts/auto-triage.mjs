import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ghJson, TRUSTED } from './agent-discussion.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;
const UTC_MOMENT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const ACTIONS_BOT = 'github-actions[bot]';
const ANY_MARKER = '<!-- auto-triage:';
const RESULT_MARKER = '<!-- auto-triage:result -->';

const skip = (reason) => ({ run: false, reason });

function parseStart(start) {
  const time = UTC_MOMENT.test(start) ? Date.parse(start) : NaN;
  // Обратное преобразование отсекает даты вроде 30 февраля, которые Date сдвигает на март.
  if (Number.isNaN(time) || new Date(time).toISOString() !== start.replace('Z', '.000Z')) {
    throw new Error(`AUTOTRIAGE_START должен быть моментом UTC вида 2026-01-31T09:00:00Z, получено «${start}»`);
  }
  return time;
}

/** Обращение или комментарий, опубликованные автотриажем: от бота и со скрытым маркером. */
const botMarked = (item, marker) => item.user?.login === ACTIONS_BOT && Boolean(item.body?.includes(marker));
const isResult = (comment) => botMarked(comment, RESULT_MARKER);

/** Спецификации обращения `number`, опубликованные автотриажем. */
const specsOf = (number, issues) =>
  issues.filter((i) => botMarked(i, `<!-- auto-triage:source=${number} -->`));

/**
 * Нужно ли запускать автотриаж по событию `issues.opened`: { run, reason, spec, tickets, comment }.
 * `spec`, `tickets` и `comment` — номера спецификации и тикетов и id комментария результата,
 * уже опубликованных прошлым прогоном.
 */
export function selectIssue({ event, start, comments, issues, links }) {
  if (!start) return skip('автотриаж выключен: AUTOTRIAGE_START не задан');
  const windowStart = parseStart(start);

  const issue = event.issue;
  if (event.action !== 'opened' || !issue?.number || !issue.user || issue.pull_request) {
    return skip('событие не является созданием обращения');
  }
  const sinceStart = Date.parse(issue.created_at) - windowStart;
  if (!(sinceStart >= 0 && sinceStart < DAY_MS)) return skip('обращение создано вне суточного окна');
  if (issue.user.type === 'Bot') return skip('автор — бот');
  if (!TRUSTED.includes(issue.author_association)) return skip('автор не входит в число доверенных');
  if (issue.body?.includes(ANY_MARKER)) return skip('обращение само является результатом автотриажа');
  const result = comments.find(isResult);
  // Один комментарий ещё не означает успех: иначе повторный запуск позеленил бы упавший прогон.
  const problem = result && verifyResult({ number: issue.number, comments, issues, links });
  if (result && !problem) return skip('обращение уже разобрано');
  return {
    run: true,
    reason: problem ? `прошлый прогон не прошёл проверку: ${problem}` : 'обращение подходит',
    comment: result?.id ?? null,
    spec: specsOf(issue.number, issues)[0]?.number ?? null,
    tickets: ticketsOf(issue.number, issues).map((ticket) => ticket.number),
  };
}

const isReady = (issue) => issue.labels?.some((label) => label.name === 'ready-for-agent');
const mentions = (body, number) => new RegExp(`(#|/issues/)${number}(?!\\d)`).test(body);

/** Тикеты обращения `number`, опубликованные автотриажем. */
const ticketsOf = (number, issues) =>
  issues.filter((i) => botMarked(i, `<!-- auto-triage:ticket of=${number} `));

/** Место тикета в разбиении: `n=2/4 after=1` — второй из четырёх, после первого. */
function planOf(ticket) {
  const match = ticket.body.match(/<!-- auto-triage:ticket of=\d+ n=(\d+)\/(\d+) after=(none|\d+(?:,\d+)*) -->/);
  if (!match) return null;
  const [, position, total, after] = match;
  return { position: Number(position), total: Number(total), after: after === 'none' ? [] : after.split(',').map(Number) };
}

/** Чего не хватает тикетам спецификации `spec`; null, если всё на месте. */
function verifyTickets({ spec, tickets, links }) {
  if (tickets.length === 0) return `у спецификации #${spec.number} нет тикетов`;

  const byPosition = new Map();
  const plans = [];
  for (const ticket of tickets) {
    const plan = planOf(ticket);
    if (!plan) return `не разобран маркер тикета #${ticket.number}`;
    const entry = { ...plan, ticket };
    byPosition.set(plan.position, entry);
    plans.push(entry);
  }
  // Номера 1..total ровно по одному разу: ничего не пропущено и не задвоено.
  const complete = tickets.every((_, index) => byPosition.get(index + 1)?.total === tickets.length);
  if (!complete) {
    const found = plans.map((p) => `#${p.ticket.number} ${p.position}/${p.total}`).join(', ');
    return `тикеты не складываются в разбиение без пропусков и дублей: ${found}`;
  }

  for (const { position, after, ticket } of byPosition.values()) {
    const { number } = ticket;
    if (!isReady(ticket)) return `у тикета #${number} нет метки ready-for-agent`;
    const link = links.find((l) => l.number === number);
    if (link?.parent?.number !== spec.number) return `тикет #${number} не подзадача спецификации #${spec.number}`;
    if (after.some((blocker) => !(blocker >= 1 && blocker < position))) {
      return `тикет #${number}: блокировать его могут только тикеты раньше по порядку`;
    }
    const expected = after.map((blocker) => byPosition.get(blocker).ticket.number);
    const actual = link.blockedBy.nodes.map((node) => node.number);
    if (String(expected.sort((a, b) => a - b)) !== String(actual.sort((a, b) => a - b))) {
      return `у тикета #${number} нативные блокировки не совпадают с маркером: ожидались [${expected}], есть [${actual}]`;
    }
  }
  return null;
}

/** Чего не хватает в результате автотриажа обращения `number`; null, если всё на месте. */
export function verifyResult({ number, comments, issues, links }) {
  const specs = specsOf(number, issues);
  if (specs.length !== 1) return `ожидалась одна спецификация, найдено ${specs.length}`;
  const [spec] = specs;
  if (!isReady(spec)) return `у спецификации #${spec.number} нет метки ready-for-agent`;

  const tickets = ticketsOf(number, issues);
  const problem = verifyTickets({ spec, tickets, links });
  if (problem) return problem;

  const results = comments.filter(isResult);
  if (results.length !== 1) return `ожидался один комментарий автотриажа, найдено ${results.length}`;
  const unlinked = [spec, ...tickets].find((issue) => !mentions(results[0].body, issue.number));
  return unlinked ? `в комментарии нет ссылки на #${unlinked.number}` : null;
}

/** Комментарии обращения, issues от бота с момента его создания и их связи. */
function fetchState({ number, created_at }) {
  const repo = process.env.GITHUB_REPOSITORY;
  const pages = (...args) => ghJson('api', '--paginate', '--slurp', ...args).flat();
  return {
    comments: pages(`repos/${repo}/issues/${number}/comments`),
    issues: pages('-X', 'GET', `repos/${repo}/issues`, '-f', 'state=all', '-f', 'per_page=100',
      '-f', `creator=${ACTIONS_BOT}`, '-f', `since=${created_at}`),
    // Подзадачи и блокировки; новые issues идут первыми, поэтому созданные прогоном попадают в выборку.
    links: ghJson('issue', 'list', '--repo', repo, '--state', 'all', '--limit', '200',
      '--json', 'number,parent,blockedBy'),
  };
}

function main([command]) {
  if (command !== 'select' && command !== 'verify') {
    throw new Error(`Неизвестная команда «${command}»: ожидается select или verify`);
  }
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const state = fetchState(event.issue);

  if (command === 'select') {
    const { run, reason, spec, tickets, comment } = selectIssue({
      event,
      start: process.env.AUTOTRIAGE_START,
      ...state,
    });
    console.log(`Автотриаж: ${run ? 'запуск' : 'пропуск'} — ${reason}`);
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `run=${run}\nspec=${spec ?? ''}\ntickets=${tickets?.join(' ') ?? ''}\ncomment=${comment ?? ''}\n`,
    );
  } else {
    const problem = verifyResult({ number: event.issue.number, ...state });
    if (problem) throw new Error(`Автотриаж не довёл результат до конца: ${problem}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exit(1);
  }
}

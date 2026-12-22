// Подмена gh для тестов CLI: отвечает на `gh api <путь>` и `gh <команда> <подкоманда>` заданным JSON.
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';

/** Кладёт подмену в `dir/bin` и возвращает окружение, в котором `gh` — это она. */
export function stubGh(dir, responses) {
  const bin = join(dir, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(
    join(bin, 'gh'),
    `#!/usr/bin/env node
const args = process.argv.slice(2);
const key = args[0] === 'api' ? args.find((arg) => arg.startsWith('repos/')) : args.slice(0, 2).join(' ');
const responses = ${JSON.stringify(responses)};
if (!(key in responses)) throw new Error('неожиданный вызов gh ' + args.join(' '));
console.log(JSON.stringify(responses[key]));
`,
  );
  chmodSync(join(bin, 'gh'), 0o755);
  return { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` };
}

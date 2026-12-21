// Проверка: фронтенд ходит в API только через SDK (frontend/src/api).
// Вне frontend/src/api запрещены fetch, XMLHttpRequest, axios и строки /api/...
//
//   node scripts/check-sdk-usage.mjs [каталог-с-исходниками]
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ALLOWED_DIR = 'api';
const EXTENSIONS = /\.(ts|tsx|js|jsx|mjs)$/;
const FORBIDDEN = [
  { pattern: /\bfetch\s*\(/, what: 'прямой вызов fetch' },
  { pattern: /\bXMLHttpRequest\b/, what: 'XMLHttpRequest' },
  { pattern: /\baxios\b/, what: 'axios' },
  { pattern: /['"`](?:https?:\/\/[^'"`\s/]+|\$\{[^}]*\})?\/api(\/|['"`])/, what: 'строка с адресом /api/...' },
];

function* sourceFiles(root, dir = root) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const rel = relative(root, path);
    if (entry.isDirectory()) {
      if (rel !== ALLOWED_DIR) yield* sourceFiles(root, path);
    } else if (EXTENSIONS.test(entry.name)) {
      yield { path, rel };
    }
  }
}

/** Нарушения в исходниках `root` (обычно frontend/src): [{ file, line, what }]. */
export function findViolations(root) {
  const violations = [];
  for (const { path, rel } of sourceFiles(root)) {
    const text = readFileSync(path, 'utf8');
    for (const { pattern, what } of FORBIDDEN) {
      // По всему тексту, а не построчно: `fetch` и `(` могут быть на разных строках.
      for (const match of text.matchAll(new RegExp(pattern, 'g'))) {
        const line = text.slice(0, match.index).split('\n').length;
        if (!violations.some((v) => v.file === rel && v.line === line && v.what === what)) {
          violations.push({ file: rel, line, what });
        }
      }
    }
  }
  return violations;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '../frontend/src');
  const violations = findViolations(root);
  if (violations.length > 0) {
    console.error('Фронтенд обращается к API в обход SDK (разрешено только в frontend/src/api):');
    for (const v of violations) console.error(`  ${v.file}:${v.line}: ${v.what}`);
    console.error('Используйте функции из frontend/src/api/generated через call() из frontend/src/api/call.ts.');
    process.exit(1);
  }
  console.log('Проверка SDK пройдена: обращений к API в обход SDK нет.');
}

// Тесты проверки «фронтенд ходит в API только через SDK». Запуск: node --test scripts/
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { findViolations } from './check-sdk-usage.mjs';

function frontend(files) {
  const root = mkdtempSync(join(tmpdir(), 'sdk-usage-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

test('код, использующий только SDK, проходит проверку', () => {
  const root = frontend({
    'pages/Home.tsx': "import { call } from '../api/call';\nawait call(getCalendar());\n",
  });
  assert.deepEqual(findViolations(root), []);
});

test('прямой fetch вне src/api — нарушение с файлом и строкой', () => {
  const root = frontend({ 'pages/Home.tsx': "const a = 1;\nconst r = await fetch('/x');\n" });
  assert.deepEqual(
    findViolations(root).map((v) => `${v.file}:${v.line}`),
    ['pages/Home.tsx:2'],
  );
});

test('XMLHttpRequest, axios и строки /api/ вне src/api — нарушения', () => {
  const root = frontend({
    'a.ts': 'new XMLHttpRequest();\n',
    'b.ts': "import axios from 'axios';\n",
    'c.tsx': 'const u = `/api/calendar`;\n',
  });
  assert.deepEqual(findViolations(root).map((v) => v.file).sort(), ['a.ts', 'b.ts', 'c.tsx']);
});

test('внутри src/api (SDK и обёртка) обращения разрешены', () => {
  const root = frontend({
    'api/generated/client.ts': "fetch('/api/x');\n",
    'api/call.ts': 'await fetch(url);\n',
  });
  assert.deepEqual(findViolations(root), []);
});

test('полный адрес http://host/api/..., шаблон с ${base}/api/ и fetch с переводом строки — нарушения', () => {
  const root = frontend({
    'a.ts': "const u = 'http://localhost:8080/api/calendar';\n",
    'b.ts': 'const u = `${base}/api/calendar`;\n',
    'c.ts': 'const r = await fetch\n  (url);\n',
  });
  assert.deepEqual(findViolations(root).map((v) => v.file).sort(), ['a.ts', 'b.ts', 'c.ts']);
});

test('слова с api в середине пути и обычный текст не считаются нарушением', () => {
  const root = frontend({ 'a.ts': "const s = 'rapid/api-docs';\nconst t = 'therapist';\n" });
  assert.deepEqual(findViolations(root), []);
});

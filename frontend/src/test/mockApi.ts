import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import Ajv, { type ValidateFunction } from 'ajv';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';
import { vi } from 'vitest';

/**
 * Подмена сети для тестов страниц: SDK работает по-настоящему, а fetch отвечает по контракту.
 * Каждый ответ и тело запроса проверяются по contract/openapi.yaml: тест не может
 * вернуть странице то, чего API не отдаёт.
 */

type Operation = {
  responses: Record<string, { content?: { 'application/json'?: { schema: object } } }>;
  requestBody?: { content: { 'application/json': { schema: object } } };
};
type Spec = { paths: Record<string, Record<string, Operation>>; components: object };

const spec = parse(readFileSync(resolve(__dirname, '../../../contract/openapi.yaml'), 'utf8')) as Spec;
const ajv = addFormats(new Ajv({ strict: false, allErrors: true }));
const validators = new Map<object, ValidateFunction>();

function validate(schema: object, value: unknown, what: string) {
  let check = validators.get(schema);
  if (!check) {
    check = ajv.compile({ ...schema, components: spec.components });
    validators.set(schema, check);
  }
  if (!check(value)) {
    throw new Error(`${what} не соответствует OpenAPI: ${ajv.errorsText(check.errors)}`);
  }
}

/** Шаблон пути OpenAPI → регулярное выражение. */
function findOperation(method: string, pathname: string): Operation {
  for (const [template, operations] of Object.entries(spec.paths)) {
    const pattern = new RegExp(`^${template.replace(/\{[^}]+\}/g, '[^/]+')}$`);
    if (pattern.test(pathname) && operations[method]) return operations[method];
  }
  throw new Error(`В OpenAPI нет операции ${method.toUpperCase()} ${pathname}`);
}

export type Reply = { status: number; body?: unknown };
export type Handler = (request: { url: URL; body: unknown }) => Reply;
export type Routes = Record<string, Handler | Reply>;
export type Call = { route: string; url: URL; body: unknown };

/** routes: «GET /api/calendar» → ответ или функция, строящая ответ. Возвращает журнал вызовов. */
export function mockApi(routes: Routes): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const url = new URL(input.url);
      const method = input.method.toLowerCase();
      const route = `${input.method} ${url.pathname}`;
      const operation = findOperation(method, url.pathname);
      const text = await input.text();
      const body = text ? JSON.parse(text) : undefined;
      if (operation.requestBody) {
        validate(operation.requestBody.content['application/json'].schema, body, `Тело запроса ${route}`);
      }
      calls.push({ route, url, body });

      const handler = routes[route];
      if (!handler) throw new Error(`Нет заглушки для ${route}`);
      const reply = typeof handler === 'function' ? handler({ url, body }) : handler;
      const schema = operation.responses[String(reply.status)]?.content?.['application/json']?.schema;
      if (!operation.responses[String(reply.status)]) {
        throw new Error(`OpenAPI не описывает ответ ${reply.status} для ${route}`);
      }
      if (schema) validate(schema, reply.body, `Ответ ${reply.status} на ${route}`);
      return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
        status: reply.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  return calls;
}

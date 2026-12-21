// Сквозная проверка опубликованного приложения: гость записывается, владелец видит запись,
// пересекающаяся запись отклоняется. Пароль владельца берётся из окружения, в код не попадает.
//
//   BASE_URL=https://example.onrender.com OWNER_EMAIL=... OWNER_PASSWORD=... node scripts/smoke.mjs
//
// Внимание: успешная запись остаётся в базе проверяемого приложения.
const base = (process.env.BASE_URL ?? 'http://localhost:8080').replace(/\/$/, '');
const email = process.env.OWNER_EMAIL ?? 'owner@example.com';
const password = process.env.OWNER_PASSWORD;
if (!password) throw new Error('Задайте OWNER_PASSWORD.');

const api = `${base}/api`;
const fail = (message) => {
  console.error(`Ошибка: ${message}`);
  process.exit(1);
};
const json = async (response) => ({ status: response.status, body: await response.json().catch(() => null) });

const { slug } = (await json(await fetch(`${api}/calendar`))).body;
const [eventType] = (await json(await fetch(`${api}/calendars/${slug}/event-types`))).body;
const { days } = (await json(await fetch(`${api}/calendars/${slug}/event-types/${eventType.id}/slots`))).body;
const slot = days.flatMap((day) => day.slots).at(0);
if (!slot) fail('нет свободных слотов');

const book = async (name) =>
  json(
    await fetch(`${api}/calendars/${slug}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventTypeId: eventType.id, startsAt: slot.startsAt, guestName: name, guestEmail: 'smoke@example.com' }),
    }),
  );

const first = await book('Smoke Guest');
console.log(`Гость записался на ${slot.startsAt}: ${first.status}`);
if (first.status !== 201) fail('первая запись должна быть принята (201)');

const login = await fetch(`${api}/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
});
if (!login.ok) fail(`вход владельца: ${login.status}`);
const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

const list = (await json(await fetch(`${api}/owner/bookings`, { headers: { cookie } }))).body;
const found = list.some((b) => b.guestEmail === 'smoke@example.com' && b.startsAt === first.body.startsAt);
console.log(`Владелец видит запись в списке: ${found}`);
if (!found) fail('записи нет в списке владельца');

const second = await book('Smoke Duplicate');
console.log(`Повторная запись на то же время: ${second.status}`);
if (second.status !== 409) fail('пересекающаяся запись должна быть отклонена (409)');

console.log('OK');

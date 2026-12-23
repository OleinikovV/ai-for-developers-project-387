// Сквозной сценарий гостя в браузере против запущенного приложения и настоящей базы:
// тип встречи → календарь → слот → запись → подтверждение, затем отказ при пересечении
// через другой тип встречи и повторная запись на тот же слот того же типа. Ответы API не подменяются.
//
// В конце владелец отменяет созданную запись и время снова становится доступно гостям.
// Чтобы не мешать `make race` (он берёт самый ранний слот), тест занимает самый поздний
// свободный слот окна записи.
import { expect, test, type APIRequestContext } from '@playwright/test';

type Slot = { startsAt: string; endsAt: string };
type Day = { date: string; slots: Slot[] };

const SHORT = 1; // «Короткий звонок», 30 минут
const LONG = 2; // «Консультация», 60 минут
const STEP_MS = 30 * 60 * 1000;

async function slotsOf(request: APIRequestContext, slug: string, eventTypeId: number): Promise<Day[]> {
  const response = await request.get(`/api/calendars/${slug}/event-types/${eventTypeId}/slots`);
  expect(response.ok()).toBeTruthy();
  return (await response.json()).days;
}

/**
 * Самый поздний старт короткой встречи, при котором длинная встреча на шаг раньше
 * тоже свободна: она пересекается с короткой, хотя тип другой.
 */
async function pickSlots(request: APIRequestContext, slug: string) {
  const short = await slotsOf(request, slug, SHORT);
  const long = await slotsOf(request, slug, LONG);
  for (let d = short.length - 1; d >= 0; d--) {
    for (let s = short[d].slots.length - 1; s >= 0; s--) {
      const shortSlot = short[d].slots[s];
      const longStart = new Date(Date.parse(shortSlot.startsAt) - STEP_MS).toISOString();
      const longIndex = long[d].slots.findIndex((slot) => Date.parse(slot.startsAt) === Date.parse(longStart));
      if (longIndex >= 0) return { day: d, short: s, long: longIndex, shortSlot };
    }
  }
  throw new Error('В окне записи нет свободной пары слотов для проверки.');
}

test('гость записывается, а пересекающаяся запись и запись на тот же слот отклоняются', async ({
  browser,
  page,
  request,
}) => {
  const { slug } = await (await request.get('/api/calendar')).json();
  const picked = await pickSlots(request, slug);
  const run = Date.now();

  // Гость 2 заранее открывает «Консультацию» и выбирает слот, который скоро пересечётся.
  const other = await (await browser.newContext({ baseURL: test.info().project.use.baseURL })).newPage();
  await other.goto(`/book/${slug}`);
  await other.getByRole('link', { name: /Консультация/ }).click();
  await other.getByRole('list', { name: 'Дни для записи' }).getByRole('button').nth(picked.day).click();
  await other.locator('.slots button').nth(picked.long).click();

  // Гость 3 заранее открывает тот же «Короткий звонок» и тот же слот.
  const same = await (await browser.newContext({ baseURL: test.info().project.use.baseURL })).newPage();
  await same.goto(`/book/${slug}`);
  await same.getByRole('link', { name: /Короткий звонок/ }).click();
  await same.getByRole('list', { name: 'Дни для записи' }).getByRole('button').nth(picked.day).click();
  await same.locator('.slots button').nth(picked.short).click();

  // Гость 1: тип встречи → календарь → свободный слот → запись → подтверждение.
  await page.goto(`/book/${slug}`);
  await page.getByRole('link', { name: /Короткий звонок/ }).click();
  await page.getByRole('list', { name: 'Дни для записи' }).getByRole('button').nth(picked.day).click();
  await page.locator('.slots button').nth(picked.short).click();
  await page.getByLabel('Ваше имя').fill(`Браузер ${run}`);
  await page.getByLabel('Почта').fill(`e2e${run}@example.com`);
  await page.getByRole('button', { name: 'Записаться' }).click();
  await expect(page.getByRole('heading', { name: `Браузер ${run}, вы записаны` })).toBeVisible();
  await expect(page.getByText(/Короткий звонок:/)).toBeVisible();

  // Гость 2 пытается занять пересекающееся время: понятное сообщение и свежий список слотов.
  await other.getByLabel('Ваше имя').fill(`Опоздавший ${run}`);
  await other.getByLabel('Почта').fill(`late${run}@example.com`);
  await other.getByRole('button', { name: 'Записаться' }).click();
  await expect(other.getByRole('alert')).toHaveText('Это время уже занято или недоступно. Выберите другое.');
  await expect(other.getByRole('heading', { name: /вы записаны/ })).toHaveCount(0);

  // Гость 3 пытается занять тот же слот того же типа: то же понятное сообщение, новых записей нет.
  await same.getByLabel('Ваше имя').fill(`Дубль ${run}`);
  await same.getByLabel('Почта').fill(`same${run}@example.com`);
  await same.getByRole('button', { name: 'Записаться' }).click();
  await expect(same.getByRole('alert')).toHaveText('Это время уже занято или недоступно. Выберите другое.');
  await expect(same.getByRole('heading', { name: /вы записаны/ })).toHaveCount(0);

  // Владелец входит, видит запись и отменяет её: запись пропадает, а слот снова свободен.
  await page.goto('/login');
  await page.getByLabel('Почта').fill('owner@example.com');
  await page.getByLabel('Пароль').fill('local-owner-password');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/owner\/bookings$/);
  const row = page.locator('tr', { hasText: `e2e${run}@example.com` });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Отменить' }).click();
  await expect(row).toHaveCount(0);
  const freed = (await slotsOf(request, slug, SHORT)).flatMap((d) => d.slots.map((slot) => slot.startsAt));
  expect(freed).toContain(picked.shortSlot.startsAt);
});

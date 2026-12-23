// Минимальный срок записи в браузере: обычная и быстрая запись предлагают слот не раньше
// чем через 2 часа и принимают запись. Ответы API не подменяются.
//
// Часы сервера не подменяются, поэтому вечером и ночью первый рабочий слот и так дальше 2 часов:
// границу доказывают функциональные тесты API с замороженными часами.
//
// Оба сценария берут самый ранний свободный слот и отменяют запись, чтобы повторный запуск
// и `make race` видели то же свободное время.
import { expect, test, type Page } from '@playwright/test';

import { cancelAsOwner } from './owner';

const MIN_NOTICE_MS = 2 * 60 * 60 * 1000;

/** Заполняет имя и почту, записывается и возвращает старт принятой встречи. */
async function book(page: Page, name: string, email: string): Promise<string> {
  await page.getByLabel('Ваше имя').fill(name);
  await page.getByLabel('Почта').fill(email);
  const response = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/bookings'),
  );
  await page.getByRole('button', { name: 'Записаться' }).click();
  const booked = await response;
  expect(booked.status()).toBe(201);
  await expect(page.getByRole('heading', { name: `${name}, вы записаны` })).toBeVisible();
  return (await booked.json()).startsAt;
}

async function attachScreenshot(page: Page, name: string) {
  await test.info().attach(name, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
}

test('обычная запись: самый ранний слот не раньше чем через 2 часа, запись принята', async ({ page, request }) => {
  const { slug } = await (await request.get('/api/calendar')).json();
  const email = `notice${Date.now()}@example.com`;
  const openedAt = Date.now();

  await page.goto(`/book/${slug}`);
  await page.getByRole('link', { name: /Короткий звонок/ }).click();
  // Открыт первый день со свободным временем, первый слот в нём — самый ранний из предложенных.
  await page.locator('.slots button').first().click();
  const startsAt = await book(page, 'Заблаговременный гость', email);

  expect(Date.parse(startsAt)).toBeGreaterThanOrEqual(openedAt + MIN_NOTICE_MS);
  await attachScreenshot(page, 'обычная запись принята');

  await cancelAsOwner(page, email);
});

test('быстрая запись: предложен слот не раньше чем через 2 часа, запись принята', async ({ page }) => {
  const email = `quick${Date.now()}@example.com`;
  const openedAt = Date.now();
  const nearest = page.waitForResponse((r) => r.url().endsWith('/nearest-slot'));

  await page.goto('/');
  await page.getByRole('link', { name: /^Записаться:/ }).click();
  const offered: string = (await (await nearest).json()).slot.startsAt;
  expect(Date.parse(offered)).toBeGreaterThanOrEqual(openedAt + MIN_NOTICE_MS);
  // Ответ пришёл раньше, чем нарисована форма: снимаем, когда слот уже на экране.
  await expect(page.getByRole('button', { name: 'Записаться' })).toBeVisible();
  await attachScreenshot(page, 'быстрая запись предлагает слот');

  const startsAt = await book(page, 'Быстрый гость', email);
  expect(startsAt).toBe(offered);
  await attachScreenshot(page, 'быстрая запись принята');

  await cancelAsOwner(page, email);
});

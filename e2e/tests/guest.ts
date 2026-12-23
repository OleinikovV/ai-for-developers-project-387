import type { Page } from '@playwright/test';

/** Гость заполняет имя и почту в открытой форме записи и нажимает «Записаться». */
export async function submitBooking(page: Page, name: string, email: string) {
  await page.getByLabel('Ваше имя').fill(name);
  await page.getByLabel('Почта').fill(email);
  await page.getByRole('button', { name: 'Записаться' }).click();
}

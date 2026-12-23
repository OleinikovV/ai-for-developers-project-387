import { expect, type Page } from '@playwright/test';

/** Владелец входит и отменяет запись гостя с этой почтой: она пропадает из предстоящих. */
export async function cancelAsOwner(page: Page, guestEmail: string) {
  await page.goto('/login');
  await page.getByLabel('Почта').fill('owner@example.com');
  await page.getByLabel('Пароль').fill('local-owner-password');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/owner\/bookings$/);
  const row = page.locator('tr', { hasText: guestEmail });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Отменить' }).click();
  await expect(row).toHaveCount(0);
}

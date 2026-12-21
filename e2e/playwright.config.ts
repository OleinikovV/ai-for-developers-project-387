import { defineConfig } from '@playwright/test';

// Тесты идут против настоящего приложения: адрес задаёт compose, ответы API не подменяются.
export default defineConfig({
  testDir: 'tests',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080' },
});

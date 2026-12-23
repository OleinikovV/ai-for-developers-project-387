import { defineConfig } from '@playwright/test';

// Тесты идут против настоящего приложения: адрес задаёт compose, ответы API не подменяются.
export default defineConfig({
  testDir: 'tests',
  fullyParallel: false,
  workers: 1,
  // HTML-отчёт с трассой — браузерный артефакт прогона: в CI его сохраняет job trial.
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080', trace: 'on', screenshot: 'on' },
});

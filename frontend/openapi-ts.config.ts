import { defineConfig } from '@hey-api/openapi-ts';

// Клиент генерируется из контракта. Файлы в src/api/generated руками не правят.
export default defineConfig({
  input: '../contract/openapi.yaml',
  output: 'src/api/generated',
  plugins: ['@hey-api/client-fetch', '@hey-api/typescript', '@hey-api/sdk'],
});

import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

import { client } from '../api/generated/client.gen';

// В Node Request не принимает относительный адрес, поэтому SDK получает абсолютный.
client.setConfig({ baseUrl: 'http://localhost' });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

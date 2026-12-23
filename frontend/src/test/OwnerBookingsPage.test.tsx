import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App';
import { mockApi } from './mockApi';

const owner = {
  email: 'owner@example.com',
  name: 'Владелец',
  slug: 'owner',
  timeZone: 'Europe/Moscow',
};
const booking = {
  id: 1,
  eventTypeTitle: 'Короткий',
  startsAt: '2026-12-14T07:00:00Z',
  endsAt: '2026-12-14T07:30:00Z',
  guestName: 'Анна',
  guestEmail: 'anna@example.com',
};

describe('предстоящие звонки владельца', () => {
  it('отменяет встречу через API и убирает её из списка', async () => {
    let bookings = [booking];
    const calls = mockApi({
      'GET /api/auth/me': { status: 200, body: owner },
      'GET /api/owner/bookings': () => ({ status: 200, body: bookings }),
      'DELETE /api/owner/bookings/1': () => {
        bookings = [];
        return { status: 204 };
      },
    });

    render(
      <MemoryRouter initialEntries={['/owner/bookings']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Анна')).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Отменить' }));

    expect(await screen.findByText('Пока никто не записался.')).toBeInTheDocument();
    expect(screen.queryByText('Анна')).not.toBeInTheDocument();
    expect(calls.some((call) => call.route === 'DELETE /api/owner/bookings/1')).toBe(true);
  });
});

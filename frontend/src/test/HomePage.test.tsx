import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from '../App';
import { mockApi, type Routes } from './mockApi';

const calendar = {
  slug: 'owner',
  name: 'Анна',
  timeZone: 'Europe/Moscow',
  workdayStartsAt: '09:00',
  workdayEndsAt: '18:00',
  slotStepMinutes: 30,
  bookingWindowDays: 14,
};
const primary = { id: 7, title: 'Знакомство', description: 'Короткий звонок', durationMinutes: 30, primary: true };
const other = { id: 8, title: 'Консультация', description: 'Длинный звонок', durationMinutes: 60, primary: false };
// 14 декабря 2026, понедельник, 10:00–10:30 по Москве.
const slot = { startsAt: '2026-12-14T07:00:00Z', endsAt: '2026-12-14T07:30:00Z' };
const nextSlot = { startsAt: '2026-12-14T08:00:00Z', endsAt: '2026-12-14T08:30:00Z' };

const NEAREST = 'GET /api/calendars/owner/event-types/7/nearest-slot';
const BOOKINGS = 'POST /api/calendars/owner/bookings';

const baseRoutes: Routes = {
  'GET /api/auth/me': { status: 401, body: { code: 'unauthorized', message: 'Нужен вход' } },
  'GET /api/calendar': { status: 200, body: calendar },
  'GET /api/calendars/owner/event-types': { status: 200, body: [other, primary] },
};

function open(path: string, routes: Routes) {
  const calls = mockApi({ ...baseRoutes, ...routes });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  return calls;
}

async function fillGuest(name: string, email: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Ваше имя'), name);
  await user.type(screen.getByLabelText('Почта'), email);
  return user;
}

describe('главная страница', () => {
  it('ведёт к быстрой записи на основной тип встречи', async () => {
    open('/', {});

    const link = await screen.findByRole('link', { name: /Записаться: Знакомство, 30 мин/ });
    expect(link).toHaveAttribute('href', '/quick-booking');
  });
});

describe('быстрая запись', () => {
  it('показывает ближайший свободный слот основного типа', async () => {
    const calls = open('/quick-booking', { [NEAREST]: { status: 200, body: { timeZone: 'Europe/Moscow', slot } } });

    expect(await screen.findByRole('heading', { name: 'Знакомство, 30 мин' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'понедельник, 14 декабря, 10:00–10:30' })).toBeInTheDocument();
    expect(calls.some((call) => call.route === NEAREST)).toBe(true);
  });

  it('сообщает, что свободного времени нет', async () => {
    open('/quick-booking', { [NEAREST]: { status: 200, body: { timeZone: 'Europe/Moscow' } } });

    expect(await screen.findByText('Свободного времени в ближайшие дни нет.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Записаться' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Выбрать другое время' })).toHaveAttribute('href', '/book/owner');
  });

  it('отправляет имя и почту гостя через SDK и подтверждает запись', async () => {
    const calls = open('/quick-booking', {
      [NEAREST]: { status: 200, body: { timeZone: 'Europe/Moscow', slot } },
      [BOOKINGS]: {
        status: 201,
        body: {
          id: 1,
          eventTypeTitle: 'Знакомство',
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          guestName: 'Иван',
        },
      },
    });

    const user = await fillGuest('Иван', 'ivan@example.com');
    await user.click(screen.getByRole('button', { name: 'Записаться' }));

    expect(await screen.findByRole('heading', { name: 'Иван, вы записаны' })).toBeInTheDocument();
    expect(calls.find((call) => call.route === BOOKINGS)?.body).toEqual({
      eventTypeId: 7,
      startsAt: slot.startsAt,
      guestName: 'Иван',
      guestEmail: 'ivan@example.com',
    });
  });

  it('при конфликте 409 говорит, что время заняли, и подставляет следующий слот', async () => {
    const calls = open('/quick-booking', {
      [NEAREST]: ({ url }) => ({
        status: 200,
        body: { timeZone: 'Europe/Moscow', slot: url.searchParams.has('after') ? nextSlot : slot },
      }),
      [BOOKINGS]: { status: 409, body: { code: 'slot_taken', message: 'Время уже занято' } },
    });

    const user = await fillGuest('Иван', 'ivan@example.com');
    await user.click(screen.getByRole('button', { name: 'Записаться' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Это время уже заняли. Ближайшее свободное — понедельник, 14 декабря, 11:00–11:30.',
    );
    // Следующий слот ищется после занятого, гость подтверждает его сам.
    expect(calls.filter((call) => call.route === BOOKINGS)).toHaveLength(1);
    expect(calls.at(-1)?.url.searchParams.get('after')).toBe(slot.startsAt);
    expect(screen.queryByRole('heading', { name: /вы записаны/ })).not.toBeInTheDocument();
  });

  it('при конфликте 409 без других слотов сообщает об этом', async () => {
    open('/quick-booking', {
      [NEAREST]: ({ url }) => ({
        status: 200,
        body: url.searchParams.has('after') ? { timeZone: 'Europe/Moscow' } : { timeZone: 'Europe/Moscow', slot },
      }),
      [BOOKINGS]: { status: 409, body: { code: 'slot_taken', message: 'Время уже занято' } },
    });

    const user = await fillGuest('Иван', 'ivan@example.com');
    await user.click(screen.getByRole('button', { name: 'Записаться' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Это время уже заняли, а другого свободного времени в ближайшие дни нет.',
    );
  });
});

/** Время показывается в часовом поясе владельца, а не браузера гостя. */
function format(value: string | Date, timeZone: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('ru-RU', { timeZone, ...options }).format(new Date(value));
}

export const time = (value: string, timeZone: string) =>
  format(value, timeZone, { hour: '2-digit', minute: '2-digit' });

export const dateTime = (value: string, timeZone: string) =>
  format(value, timeZone, { day: 'numeric', month: 'long', weekday: 'long' });

/** «понедельник, 14 декабря, 10:00–11:00» */
export const timeRange = (startsAt: string, endsAt: string, timeZone: string) =>
  `${dateTime(startsAt, timeZone)}, ${time(startsAt, timeZone)}–${time(endsAt, timeZone)}`;

/** Дата без времени вида 2026-12-14: форматируем в UTC, чтобы день не сместился. */
export const day = (date: string, options: Intl.DateTimeFormatOptions) =>
  format(`${date}T12:00:00Z`, 'UTC', options);

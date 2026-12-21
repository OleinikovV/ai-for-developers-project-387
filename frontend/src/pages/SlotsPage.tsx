import { type FormEvent, useCallback, useState } from 'react';
import { Link, useParams } from 'react-router';

import { ApiFailure, asFailure, call } from '../api/call';
import { type BookingConfirmation, createBooking, listEventTypes, listSlots, type Slot } from '../api/generated';
import { BookingConfirmed } from '../components/BookingConfirmed';
import { GuestFields, guestFrom } from '../components/GuestFields';
import { day, time, timeRange } from '../lib/format';
import { useLoad } from '../lib/useLoad';

/** Выбор дня и времени, затем имя и почта гостя. */
export function SlotsPage() {
  const { slug = '', eventTypeId = '' } = useParams();
  const id = Number(eventTypeId);
  const { data, error, reload } = useLoad(
    useCallback(
      () =>
        Promise.all([
          call(listEventTypes({ path: { slug } })),
          call(listSlots({ path: { slug, eventTypeId: id } })),
        ]),
      [slug, id],
    ),
  );
  const [selectedDate, setSelectedDate] = useState<string>();
  const [slot, setSlot] = useState<Slot>();
  const [booking, setBooking] = useState<BookingConfirmation>();
  const [failure, setFailure] = useState<ApiFailure>();
  const [sending, setSending] = useState(false);

  if (error) return <p className="flash flash-error">{error.message}</p>;
  if (!data) return <p>Загрузка…</p>;

  const [eventTypes, calendar] = data;
  const eventType = eventTypes.find((type) => type.id === id);
  const { timeZone } = calendar;
  // По умолчанию открыт первый день, где есть свободное время.
  const current =
    calendar.days.find((d) => d.date === selectedDate) ??
    calendar.days.find((d) => d.slots.length > 0) ??
    calendar.days[0];
  const fields = failure?.fieldErrors() ?? {};

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!slot) return;
    const form = new FormData(event.currentTarget);
    setSending(true);
    setFailure(undefined);
    try {
      const confirmation = await call(
        createBooking({
          path: { slug },
          body: {
            eventTypeId: id,
            startsAt: slot.startsAt,
            ...guestFrom(form),
          },
        }),
      );
      setBooking(confirmation);
    } catch (reason) {
      const next = asFailure(reason);
      setFailure(next);
      if (next.status === 409) {
        // Время успели занять: показываем свежий список.
        setSlot(undefined);
        reload();
      }
    } finally {
      setSending(false);
    }
  };

  if (booking) return <BookingConfirmed booking={booking} timeZone={timeZone} slug={slug} />;

  return (
    <>
      <p>
        <Link to={`/book/${slug}`}>← Все типы встреч</Link>
      </p>
      <h1>{eventType?.title}</h1>
      <p>
        {calendar.durationMinutes} мин. Время указано по часовому поясу {timeZone}.
      </p>
      {failure && (
        <p className="flash flash-error" role="alert">
          {failure.message}
        </p>
      )}

      <ul className="days" aria-label="Дни для записи">
        {calendar.days.map((d) => (
          <li key={d.date}>
            <button
              type="button"
              className={`day${d.date === current.date ? ' selected' : ''}${d.slots.length ? '' : ' empty'}`}
              aria-pressed={d.date === current.date}
              onClick={() => {
                setSelectedDate(d.date);
                setSlot(undefined);
              }}
            >
              <span>{day(d.date, { weekday: 'short' })}</span>
              <strong>{day(d.date, { day: 'numeric', month: 'short' })}</strong>
            </button>
          </li>
        ))}
      </ul>

      <h2>{day(current.date, { day: 'numeric', month: 'long', weekday: 'long' })}</h2>
      {current.slots.length === 0 && <p>Свободного времени в этот день нет.</p>}
      <ul className="slots">
        {current.slots.map((s) => (
          <li key={s.startsAt}>
            <button
              type="button"
              className={`slot${slot?.startsAt === s.startsAt ? ' selected' : ''}`}
              aria-pressed={slot?.startsAt === s.startsAt}
              onClick={() => {
                setSlot(s);
                setFailure(undefined);
              }}
            >
              {time(s.startsAt, timeZone)}
            </button>
          </li>
        ))}
      </ul>

      {slot && (
        <form onSubmit={submit}>
          <h2>
            {timeRange(slot.startsAt, slot.endsAt, timeZone)}
          </h2>
          <GuestFields errors={fields} />
          <button type="submit" disabled={sending}>
            Записаться
          </button>
        </form>
      )}
    </>
  );
}

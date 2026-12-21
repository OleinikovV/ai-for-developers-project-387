import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';

import { ApiFailure, asFailure, call } from '../api/call';
import {
  type BookingConfirmation,
  createBooking,
  type EventType,
  getDefaultCalendar,
  getNearestSlot,
  listEventTypes,
  type Slot,
} from '../api/generated';
import { BookingConfirmed } from '../components/BookingConfirmed';
import { GuestFields, guestFrom } from '../components/GuestFields';
import { timeRange } from '../lib/format';
import { useLoad } from '../lib/useLoad';

/**
 * Быстрая запись: основной тип встречи на ближайший свободный слот.
 * Слот выбирает система, гость вводит только имя и почту.
 */
export function QuickBookingPage() {
  const { data, error } = useLoad(
    useCallback(async (): Promise<{ slug: string; eventType?: EventType; timeZone?: string; slot?: Slot }> => {
      const { slug } = await call(getDefaultCalendar());
      const eventType = (await call(listEventTypes({ path: { slug } }))).find((type) => type.primary);
      if (!eventType) return { slug };
      const nearest = await call(getNearestSlot({ path: { slug, eventTypeId: eventType.id } }));
      return { slug, eventType, ...nearest };
    }, []),
  );
  // Слот можно заменить, если его заняли, пока гость заполнял форму.
  const [slot, setSlot] = useState<Slot>();
  const [notice, setNotice] = useState<string>();
  const [booking, setBooking] = useState<BookingConfirmation>();
  const [failure, setFailure] = useState<ApiFailure>();
  const [sending, setSending] = useState(false);

  useEffect(() => setSlot(data?.slot), [data]);

  if (error) return <p className="flash flash-error">{error.message}</p>;
  if (!data) return <p>Загрузка…</p>;

  const { slug, eventType, timeZone = '' } = data;
  const otherTime = (
    <p>
      <Link to={`/book/${slug}`}>Выбрать другое время</Link>
    </p>
  );

  if (booking) return <BookingConfirmed booking={booking} timeZone={timeZone} slug={slug} />;
  if (!eventType) {
    return (
      <>
        <h1>Быстрая запись</h1>
        <p>Сейчас нет доступных типов встреч.</p>
        {otherTime}
      </>
    );
  }

  const fields = failure?.fieldErrors() ?? {};
  const when = (s: Slot) => timeRange(s.startsAt, s.endsAt, timeZone);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!slot) return;
    const form = new FormData(event.currentTarget);
    setSending(true);
    setFailure(undefined);
    setNotice(undefined);
    try {
      setBooking(
        await call(
          createBooking({
            path: { slug },
            body: {
              eventTypeId: eventType.id,
              startsAt: slot.startsAt,
              ...guestFrom(form),
            },
          }),
        ),
      );
    } catch (reason) {
      const next = asFailure(reason);
      if (next.status !== 409) {
        setFailure(next);
        return;
      }
      // Время заняли: подставляем следующий свободный слот, гость подтверждает его сам.
      try {
        const nearest = await call(
          getNearestSlot({ path: { slug, eventTypeId: eventType.id }, query: { after: slot.startsAt } }),
        );
        setSlot(nearest.slot);
        setNotice(
          nearest.slot
            ? `Это время уже заняли. Ближайшее свободное — ${when(nearest.slot)}.`
            : 'Это время уже заняли, а другого свободного времени в ближайшие дни нет.',
        );
      } catch (nearestReason) {
        setFailure(asFailure(nearestReason));
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <h1>
        {eventType.title}, {eventType.durationMinutes} мин
      </h1>
      {notice && (
        <p className="flash flash-error" role="alert">
          {notice}
        </p>
      )}
      {failure && (
        <p className="flash flash-error" role="alert">
          {failure.message}
        </p>
      )}
      {slot ? (
        <form onSubmit={submit}>
          <h2>{when(slot)}</h2>
          <p className="muted">Время указано по часовому поясу {timeZone}.</p>
          <GuestFields errors={fields} />
          <button type="submit" disabled={sending}>
            Записаться
          </button>
        </form>
      ) : (
        !notice && <p>Свободного времени в ближайшие дни нет.</p>
      )}
      {otherTime}
    </>
  );
}

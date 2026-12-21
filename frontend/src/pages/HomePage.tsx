import { useCallback } from 'react';
import { Link } from 'react-router';

import { call } from '../api/call';
import { getDefaultCalendar, listEventTypes } from '../api/generated';
import { useLoad } from '../lib/useLoad';

/** Главная страница: одинакова для гостя и владельца, ведёт к быстрой записи. */
export function HomePage() {
  const { data, error } = useLoad(
    useCallback(async () => {
      const calendar = await call(getDefaultCalendar());
      const eventTypes = await call(listEventTypes({ path: { slug: calendar.slug } }));
      return { calendar, primary: eventTypes.find((type) => type.primary) };
    }, []),
  );

  return (
    <>
      <h1>Календарь звонков</h1>
      {error && <p className="flash flash-error">{error.message}</p>}
      {!data && !error && <p>Загрузка…</p>}
      {data?.primary && (
        <p>
          <Link className="button" to="/quick-booking">
            Записаться: {data.primary.title}, {data.primary.durationMinutes} мин
          </Link>
        </p>
      )}
      <h2>Что может гость</h2>
      <ul>
        <li>Записаться без регистрации — нужны только имя и почта.</li>
        <li>Выбрать тип встречи с длительностью и описанием.</li>
        <li>Увидеть свободное время на {data?.calendar.bookingWindowDays ?? 14} дней вперёд по часовому поясу владельца.</li>
        <li>Сразу после записи получить подтверждение с датой и временем.</li>
      </ul>
    </>
  );
}

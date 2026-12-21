import { useCallback } from 'react';
import { Link, useParams } from 'react-router';

import { call } from '../api/call';
import { getCalendar, listEventTypes } from '../api/generated';
import { useLoad } from '../lib/useLoad';

/** Первый шаг гостя: выбор типа встречи. */
export function EventTypesPage() {
  const { slug = '' } = useParams();
  const { data, error } = useLoad(
    useCallback(
      () => Promise.all([call(getCalendar({ path: { slug } })), call(listEventTypes({ path: { slug } }))]),
      [slug],
    ),
  );

  if (error) return <p className="flash flash-error">{error.message}</p>;
  if (!data) return <p>Загрузка…</p>;
  const [calendar, eventTypes] = data;

  return (
    <>
      <h1>Запись на звонок</h1>
      <p>{calendar.name}. Выберите тип встречи.</p>
      <ul className="cards">
        {eventTypes.map((type) => (
          <li key={type.id}>
            <Link className="card" to={`/book/${slug}/${type.id}`}>
              <strong>{type.title}</strong>
              <span className="muted">{type.durationMinutes} мин</span>
              <span>{type.description}</span>
            </Link>
          </li>
        ))}
        {eventTypes.length === 0 && <li>Пока нет доступных типов встреч.</li>}
      </ul>
    </>
  );
}

import { useCallback, useState } from 'react';
import { Link } from 'react-router';

import { ApiFailure, asFailure, call } from '../api/call';
import { cancelBooking, listUpcomingBookings, type Me } from '../api/generated';
import { dateTime, time } from '../lib/format';
import { useLoad } from '../lib/useLoad';

export function OwnerBookingsPage({ me }: { me: Me }) {
  const { data, error, reload } = useLoad(useCallback(() => call(listUpcomingBookings()), []));
  const [failure, setFailure] = useState<ApiFailure>();
  const link = `/book/${me.slug}`;

  const cancel = async (id: number) => {
    setFailure(undefined);
    try {
      await call(cancelBooking({ path: { id } }));
      reload();
    } catch (reason) {
      setFailure(asFailure(reason));
    }
  };

  return (
    <>
      <h1>Предстоящие звонки</h1>
      <p>
        Ссылка для гостей: <Link to={link}>{window.location.origin + link}</Link>
      </p>
      {(error || failure) && <p className="flash flash-error">{(error ?? failure)?.message}</p>}
      {data?.length === 0 && <p>Пока никто не записался.</p>}
      {data && data.length > 0 && (
        <>
          <p className="muted">Время по часовому поясу {me.timeZone}.</p>
          <table>
            <thead>
              <tr>
                <th>Когда</th>
                <th>Тип встречи</th>
                <th>Гость</th>
                <th>Почта</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.map((booking) => (
                <tr key={booking.id}>
                  <td>
                    {dateTime(booking.startsAt, me.timeZone)}, {time(booking.startsAt, me.timeZone)}–
                    {time(booking.endsAt, me.timeZone)}
                  </td>
                  <td>{booking.eventTypeTitle}</td>
                  <td>{booking.guestName}</td>
                  <td>
                    <a href={`mailto:${booking.guestEmail}`}>{booking.guestEmail}</a>
                  </td>
                  <td>
                    <button type="button" className="link" onClick={() => cancel(booking.id)}>
                      Отменить
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}

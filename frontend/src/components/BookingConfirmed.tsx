import { Link } from 'react-router';

import type { BookingConfirmation } from '../api/generated';
import { timeRange } from '../lib/format';

/** Подтверждение после записи: обычной и быстрой. */
export function BookingConfirmed({
  booking,
  timeZone,
  slug,
}: {
  booking: BookingConfirmation;
  timeZone: string;
  slug: string;
}) {
  return (
    <>
      <h1>{booking.guestName}, вы записаны</h1>
      <p>
        {booking.eventTypeTitle}: {timeRange(booking.startsAt, booking.endsAt, timeZone)} ({timeZone}).
      </p>
      <p>
        <Link to={`/book/${slug}`}>Записаться ещё раз</Link>
      </p>
    </>
  );
}

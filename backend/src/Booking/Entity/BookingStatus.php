<?php

namespace App\Booking\Entity;

enum BookingStatus: string
{
    case Confirmed = 'confirmed';
    /** Отменённая встреча не занимает время и не мешает новой записи. */
    case Cancelled = 'cancelled';
}

<?php

namespace App\Booking\Entity;

enum BookingStatus: string
{
    case Confirmed = 'confirmed';
    /** Интерфейса отмены пока нет; отменённая встреча не занимает время. */
    case Cancelled = 'cancelled';
}

<?php

namespace App\Booking\Event;

use App\Booking\Entity\Booking;

/**
 * Встреча создана и сохранена. Подписчиков пока нет: сюда добавляются
 * письма-подтверждения, уведомления и интеграции, не меняя код записи.
 */
final readonly class BookingCreated
{
    public function __construct(public Booking $booking)
    {
    }
}

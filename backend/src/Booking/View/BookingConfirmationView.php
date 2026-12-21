<?php

namespace App\Booking\View;

use App\Booking\Entity\Booking;

/** Ответ гостю после записи (BookingConfirmation в контракте). Почту не повторяем. */
final readonly class BookingConfirmationView
{
    public function __construct(
        public int $id,
        public string $eventTypeTitle,
        public string $startsAt,
        public string $endsAt,
        public string $guestName,
    ) {
    }

    public static function of(Booking $booking): self
    {
        return new self(
            (int) $booking->getId(),
            $booking->getEventType()->getTitle(),
            $booking->getStartsAt()->format(\DateTimeInterface::ATOM),
            $booking->getEndsAt()->format(\DateTimeInterface::ATOM),
            $booking->getGuestName(),
        );
    }
}

<?php

namespace App\Booking\View;

use App\Shared\Model\TimeRange;

/** Свободный слот, время в UTC (Slot в контракте). */
final readonly class SlotView
{
    public function __construct(public string $startsAt, public string $endsAt)
    {
    }

    public static function of(TimeRange $slot): self
    {
        return new self($slot->start->format(\DateTimeInterface::ATOM), $slot->end->format(\DateTimeInterface::ATOM));
    }
}

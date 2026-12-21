<?php

namespace App\User\View;

use App\User\Entity\User;

/** Публичные сведения о календаре (CalendarProfile в контракте). */
final readonly class CalendarProfileView
{
    public function __construct(
        public string $slug,
        public string $name,
        public string $timeZone,
        public string $workdayStartsAt,
        public string $workdayEndsAt,
        public int $slotStepMinutes,
        public int $bookingWindowDays,
    ) {
    }

    public static function of(User $owner, int $dayStartsAt, int $dayEndsAt, int $stepMinutes, int $windowDays): self
    {
        return new self(
            $owner->getSlug(),
            $owner->getName(),
            $owner->getTimezone()->getName(),
            sprintf('%02d:00', $dayStartsAt),
            sprintf('%02d:00', $dayEndsAt),
            $stepMinutes,
            $windowDays,
        );
    }
}

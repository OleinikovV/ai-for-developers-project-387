<?php

namespace App\Availability\View;

use App\Availability\Entity\AvailabilityRule;

/** Правило доступности (AvailabilityRule в контракте). Пустые поля в ответ не попадают. */
final readonly class AvailabilityRuleView
{
    public function __construct(
        public int $id,
        public bool $system,
        public string $type,
        public string $comment,
        public ?string $startDate,
        public ?string $endDate,
        public ?string $startTime,
        public ?string $endTime,
        public ?int $weekday,
    ) {
    }

    public static function of(AvailabilityRule $rule): self
    {
        return new self(
            (int) $rule->getId(),
            $rule->isSystem(),
            $rule->getType()->value,
            $rule->getComment(),
            $rule->getStartDate()?->format('Y-m-d'),
            $rule->getEndDate()?->format('Y-m-d'),
            $rule->getStartTime()?->format('H:i'),
            $rule->getEndTime()?->format('H:i'),
            $rule->getWeekday(),
        );
    }
}

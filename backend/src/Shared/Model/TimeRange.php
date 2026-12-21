<?php

namespace App\Shared\Model;

/**
 * Полуинтервал времени [start, end): конец одной встречи может совпадать с началом другой.
 */
final readonly class TimeRange
{
    public function __construct(
        public \DateTimeImmutable $start,
        public \DateTimeImmutable $end,
    ) {
        if ($end <= $start) {
            throw new \InvalidArgumentException('Конец интервала должен быть позже начала.');
        }
    }

    public function overlaps(self $other): bool
    {
        return $this->start < $other->end && $other->start < $this->end;
    }
}

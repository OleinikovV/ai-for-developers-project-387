<?php

namespace App\Availability\Service;

use App\Availability\Entity\AvailabilityRule;
use App\Shared\Model\TimeRange;

/**
 * Считает свободные слоты одного дня. Слоты не хранятся в базе:
 * это сетка рабочих часов минус правила минус занятое время.
 *
 * Класс не обращается ни к базе, ни к часам: всё приходит аргументами.
 */
final class SlotCalculator
{
    public const DAY_STARTS_AT = 9;
    public const DAY_ENDS_AT = 18;
    public const STEP_MINUTES = 30;
    public const MIN_NOTICE_HOURS = 2;

    /**
     * @param \DateTimeImmutable         $day   день в часовом поясе владельца
     * @param iterable<AvailabilityRule> $rules
     * @param list<TimeRange>            $busy  занятое время (любые типы встреч)
     * @param \DateTimeImmutable         $now   слоты, до старта которых меньше минимального срока записи, не предлагаются
     *
     * @return list<TimeRange> свободные слоты в UTC
     */
    public function freeSlots(\DateTimeImmutable $day, int $durationMinutes, iterable $rules, array $busy, \DateTimeImmutable $now): array
    {
        if ($durationMinutes <= 0) {
            throw new \InvalidArgumentException('Длительность должна быть положительной.');
        }

        $unavailable = $busy;
        foreach ($rules as $rule) {
            $closed = $rule->closedRangeOn($day);
            if (null !== $closed) {
                $unavailable[] = $closed;
            }
        }

        $utc = new \DateTimeZone('UTC');
        $dayEnd = $day->setTime(self::DAY_ENDS_AT, 0);
        // В UTC прибавка часов не зависит от перевода стрелок.
        $earliestStart = $now->setTimezone($utc)->modify(sprintf('+%d hours', self::MIN_NOTICE_HOURS));
        $slots = [];

        for ($start = $day->setTime(self::DAY_STARTS_AT, 0);; $start = $start->modify(sprintf('+%d minutes', self::STEP_MINUTES))) {
            $end = $start->modify(sprintf('+%d minutes', $durationMinutes));
            // Встреча целиком помещается в рабочие часы.
            if ($end > $dayEnd) {
                break;
            }
            if ($start < $earliestStart) {
                continue;
            }

            $slot = new TimeRange($start->setTimezone($utc), $end->setTimezone($utc));
            foreach ($unavailable as $range) {
                if ($slot->overlaps($range)) {
                    continue 2;
                }
            }
            $slots[] = $slot;
        }

        return $slots;
    }
}

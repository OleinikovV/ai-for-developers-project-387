<?php

namespace App\Booking\Service;

use App\Availability\Repository\AvailabilityRuleRepository;
use App\Availability\Service\SlotCalculator;
use App\Booking\Repository\BookingRepository;
use App\EventType\Entity\EventType;
use App\Shared\Model\TimeRange;
use Psr\Clock\ClockInterface;

/**
 * Свободные слоты типа встречи на ближайшие дни.
 */
final class SlotProvider
{
    /** Сегодня и ещё 13 дней. */
    public const HORIZON_DAYS = 14;

    public function __construct(
        private readonly SlotCalculator $calculator,
        private readonly BookingRepository $bookings,
        private readonly AvailabilityRuleRepository $rules,
        private readonly ClockInterface $clock,
    ) {
    }

    /**
     * @return array<string, array{date: \DateTimeImmutable, slots: list<TimeRange>}> ключ — дата Y-m-d по часам владельца
     */
    public function calendar(EventType $eventType): array
    {
        $owner = $eventType->getOwner();
        $now = $this->clock->now()->setTimezone($owner->getTimezone());
        $today = $now->setTime(0, 0);

        $busy = $this->bookings->findBusyRanges($owner, new TimeRange($today, $today->modify('+'.self::HORIZON_DAYS.' days')));
        $rules = $this->rules->findApplicableTo($owner);

        $calendar = [];
        for ($offset = 0; $offset < self::HORIZON_DAYS; ++$offset) {
            $day = $today->modify(sprintf('+%d days', $offset));
            $calendar[$day->format('Y-m-d')] = [
                'date' => $day,
                'slots' => $this->calculator->freeSlots($day, $eventType->getDurationMinutes(), $rules, $busy, $now),
            ];
        }

        return $calendar;
    }

    /**
     * Ближайший свободный слот в окне записи, начинающийся позже $after
     * (без него — самый ранний из доступных для записи).
     */
    public function nearest(EventType $eventType, ?\DateTimeImmutable $after = null): ?TimeRange
    {
        foreach ($this->calendar($eventType) as $day) {
            foreach ($day['slots'] as $slot) {
                if (null === $after || $slot->start > $after) {
                    return $slot;
                }
            }
        }

        return null;
    }

    public function findFreeSlot(EventType $eventType, \DateTimeImmutable $startsAt): ?TimeRange
    {
        $day = $startsAt->setTimezone($eventType->getOwner()->getTimezone())->format('Y-m-d');

        foreach ($this->calendar($eventType)[$day]['slots'] ?? [] as $slot) {
            if ($slot->start->getTimestamp() === $startsAt->getTimestamp()) {
                return $slot;
            }
        }

        return null;
    }
}

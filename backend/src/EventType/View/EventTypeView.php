<?php

namespace App\EventType\View;

use App\EventType\Entity\EventType;

/** Тип встречи, каким его видит гость (EventType в контракте). */
final readonly class EventTypeView
{
    public function __construct(
        public int $id,
        public string $title,
        public string $description,
        public int $durationMinutes,
        public bool $primary,
    ) {
    }

    public static function of(EventType $eventType): self
    {
        return new self(
            (int) $eventType->getId(),
            $eventType->getTitle(),
            $eventType->getDescription(),
            $eventType->getDurationMinutes(),
            $eventType->isPrimary(),
        );
    }
}

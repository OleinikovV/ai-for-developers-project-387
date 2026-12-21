<?php

namespace App\EventType\View;

use App\EventType\Entity\EventType;

/** Тип встречи в кабинете владельца (OwnerEventType в контракте). */
final readonly class OwnerEventTypeView
{
    public function __construct(
        public int $id,
        public string $title,
        public string $description,
        public int $durationMinutes,
        public bool $active,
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
            $eventType->isActive(),
            $eventType->isPrimary(),
        );
    }
}

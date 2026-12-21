<?php

namespace App\EventType\Service;

use App\EventType\Dto\EventTypeData;
use App\EventType\Entity\EventType;
use App\EventType\Exception\PrimaryEventTypeException;
use App\EventType\Repository\EventTypeRepository;
use App\User\Entity\User;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Операции с типами встреч. Ожидает уже проверенные валидатором данные.
 */
final class EventTypeManager
{
    public function __construct(
        private readonly EntityManagerInterface $entityManager,
        private readonly EventTypeRepository $eventTypes,
    ) {
    }

    public function create(User $owner, EventTypeData $data): EventType
    {
        $eventType = new EventType($owner, trim((string) $data->title), trim((string) $data->description), (int) $data->durationMinutes);
        $eventType->setActive($data->active);
        $this->entityManager->persist($eventType);
        $this->markPrimaryIfMissing($eventType);
        $this->entityManager->flush();

        return $eventType;
    }

    /**
     * @throws PrimaryEventTypeException основной тип нельзя скрыть
     */
    public function update(EventType $eventType, EventTypeData $data): void
    {
        if ($eventType->isPrimary() && !$data->active) {
            throw PrimaryEventTypeException::cannotHide();
        }

        $eventType->update(trim((string) $data->title), trim((string) $data->description), (int) $data->durationMinutes);
        $eventType->setActive($data->active);
        $this->markPrimaryIfMissing($eventType);
        $this->entityManager->flush();
    }

    /**
     * Отметка с прежнего основного типа снимается: основной тип ровно один.
     *
     * @throws PrimaryEventTypeException скрытый тип нельзя сделать основным
     */
    public function makePrimary(EventType $eventType): void
    {
        if (!$eventType->isActive()) {
            throw PrimaryEventTypeException::cannotMakeHiddenPrimary();
        }

        // Уникальный индекс проверяется сразу, поэтому сначала снимаем прежнюю отметку.
        $this->entityManager->wrapInTransaction(function () use ($eventType): void {
            $previous = $this->eventTypes->findPrimary($eventType->getOwner());
            if ($previous === $eventType) {
                return;
            }
            if (null !== $previous) {
                $previous->setPrimary(false);
                $this->entityManager->flush();
            }
            $eventType->setPrimary(true);
            $this->entityManager->flush();
        });
    }

    /** Первый активный тип владельца становится основным автоматически. */
    private function markPrimaryIfMissing(EventType $eventType): void
    {
        if ($eventType->isActive() && null === $this->eventTypes->findPrimary($eventType->getOwner())) {
            $eventType->setPrimary(true);
        }
    }
}

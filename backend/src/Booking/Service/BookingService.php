<?php

namespace App\Booking\Service;

use App\Booking\Dto\BookingData;
use App\Booking\Entity\Booking;
use App\Booking\Event\BookingCreated;
use App\Booking\Exception\SlotUnavailableException;
use App\EventType\Entity\EventType;
use Doctrine\DBAL\Exception\DeadlockException;
use Doctrine\DBAL\Exception\DriverException;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;
use Psr\EventDispatcher\EventDispatcherInterface;

final class BookingService
{
    /** SQLSTATE exclusion_violation: сработало ограничение booking_no_overlap. */
    private const EXCLUSION_VIOLATION = '23P01';

    public function __construct(
        private readonly SlotProvider $slots,
        private readonly EntityManagerInterface $entityManager,
        private readonly EventDispatcherInterface $events,
        private readonly ClockInterface $clock,
    ) {
    }

    /**
     * @param BookingData $data уже проверенные валидатором данные гостя
     *
     * @throws SlotUnavailableException
     */
    public function book(EventType $eventType, \DateTimeImmutable $startsAt, BookingData $data): Booking
    {
        // Первая проверка: время на сетке, в пределах 14 дней, не закрыто и не занято.
        $slot = $eventType->isActive() ? $this->slots->findFreeSlot($eventType, $startsAt) : null;
        if (null === $slot) {
            throw new SlotUnavailableException();
        }

        $booking = new Booking(
            $eventType,
            $slot,
            trim((string) $data->guestName),
            (string) $data->guestEmail,
            $this->clock->now(),
        );

        // Вторая проверка — в базе: два гостя могли одновременно пройти первую.
        try {
            $this->entityManager->persist($booking);
            $this->entityManager->flush();
        } catch (DeadlockException $e) {
            throw new SlotUnavailableException($e);
        } catch (DriverException $e) {
            if (self::EXCLUSION_VIOLATION !== $e->getSQLState()) {
                throw $e;
            }
            throw new SlotUnavailableException($e);
        }

        $this->events->dispatch(new BookingCreated($booking));

        return $booking;
    }

    /** Отмена владельца: встреча остаётся в истории, но освобождает время. */
    public function cancel(Booking $booking): void
    {
        $booking->cancel();
        $this->entityManager->flush();
    }
}

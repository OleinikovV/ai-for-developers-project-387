<?php

namespace App\Booking\Entity;

use App\Booking\Repository\BookingRepository;
use App\EventType\Entity\EventType;
use App\Shared\Model\TimeRange;
use App\User\Entity\User;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Запись гостя на встречу. Время хранится в UTC.
 *
 * Пересечения подтверждённых встреч одного владельца запрещает ограничение
 * booking_no_overlap в базе (см. миграцию). Doctrine не умеет описывать
 * EXCLUDE-ограничения, поэтому здесь объявлен только одноимённый индекс,
 * чтобы генератор миграций не пытался его удалить.
 */
#[ORM\Entity(repositoryClass: BookingRepository::class)]
#[ORM\Table(name: 'booking')]
#[ORM\Index(name: 'booking_no_overlap', columns: ['owner_id'], options: ['where' => "((status)::text = 'confirmed'::text)"])]
#[ORM\Index(name: 'idx_booking_owner_starts_at', columns: ['owner_id', 'starts_at'])]
class Booking
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $owner;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $startsAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $endsAt;

    #[ORM\Column(length: 16, enumType: BookingStatus::class)]
    private BookingStatus $status = BookingStatus::Confirmed;

    public function __construct(
        #[ORM\ManyToOne]
        #[ORM\JoinColumn(nullable: false)]
        private EventType $eventType,
        TimeRange $slot,
        #[ORM\Column(length: 120)]
        private string $guestName,
        #[ORM\Column(length: 180)]
        private string $guestEmail,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        private \DateTimeImmutable $createdAt,
    ) {
        $utc = new \DateTimeZone('UTC');

        $this->owner = $eventType->getOwner();
        $this->startsAt = $slot->start->setTimezone($utc);
        $this->endsAt = $slot->end->setTimezone($utc);
        $this->createdAt = $createdAt->setTimezone($utc);
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getOwner(): User
    {
        return $this->owner;
    }

    public function getEventType(): EventType
    {
        return $this->eventType;
    }

    public function getStartsAt(): \DateTimeImmutable
    {
        return $this->startsAt;
    }

    public function getEndsAt(): \DateTimeImmutable
    {
        return $this->endsAt;
    }

    public function getGuestName(): string
    {
        return $this->guestName;
    }

    public function getGuestEmail(): string
    {
        return $this->guestEmail;
    }

    public function getStatus(): BookingStatus
    {
        return $this->status;
    }

    /** Отменённая встреча больше не занимает время и не мешает новой записи. */
    public function cancel(): void
    {
        $this->status = BookingStatus::Cancelled;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}

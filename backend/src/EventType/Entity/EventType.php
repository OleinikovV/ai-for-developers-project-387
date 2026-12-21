<?php

namespace App\EventType\Entity;

use App\EventType\Repository\EventTypeRepository;
use App\User\Entity\User;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Тип встречи: что гость выбирает перед записью. Длительность задаёт длину слота.
 */
#[ORM\Entity(repositoryClass: EventTypeRepository::class)]
#[ORM\Table(name: 'event_type')]
#[ORM\UniqueConstraint(name: 'uniq_event_type_primary', columns: ['owner_id'], options: ['where' => 'is_primary'])]
class EventType
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    /** Отключённые типы не показываются гостям, но их встречи сохраняются. */
    #[ORM\Column]
    private bool $active = true;

    /** Основной тип встречи владельца: ровно один, на него ведёт быстрая запись. */
    #[ORM\Column(name: 'is_primary', options: ['default' => false])]
    private bool $primary = false;

    public function __construct(
        #[ORM\ManyToOne]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private User $owner,
        #[ORM\Column(length: 120)]
        private string $title,
        #[ORM\Column(type: Types::TEXT)]
        private string $description,
        #[ORM\Column(type: Types::SMALLINT)]
        private int $durationMinutes,
    ) {
    }

    public function update(string $title, string $description, int $durationMinutes): void
    {
        // Уже созданные встречи хранят своё время окончания и не меняются.
        $this->title = $title;
        $this->description = $description;
        $this->durationMinutes = $durationMinutes;
    }

    public function setActive(bool $active): void
    {
        $this->active = $active;
    }

    public function setPrimary(bool $primary): void
    {
        $this->primary = $primary;
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getOwner(): User
    {
        return $this->owner;
    }

    public function getTitle(): string
    {
        return $this->title;
    }

    public function getDescription(): string
    {
        return $this->description;
    }

    public function getDurationMinutes(): int
    {
        return $this->durationMinutes;
    }

    public function isActive(): bool
    {
        return $this->active;
    }

    public function isPrimary(): bool
    {
        return $this->primary;
    }
}

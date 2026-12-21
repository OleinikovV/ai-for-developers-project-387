<?php

namespace App\Availability\Entity;

use App\Availability\Repository\AvailabilityRuleRepository;
use App\Shared\Model\TimeRange;
use App\User\Entity\User;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * Ограничение записи: закрывает время для гостей.
 *
 * Правило без владельца — системное и действует на все календари.
 * Даты и время заданы по часам владельца календаря.
 */
#[ORM\Entity(repositoryClass: AvailabilityRuleRepository::class)]
#[ORM\Table(name: 'availability_rule')]
class AvailabilityRule
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    public function __construct(
        #[ORM\ManyToOne]
        #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
        private ?User $owner,
        #[ORM\Column(length: 16, enumType: RuleType::class)]
        private RuleType $type,
        #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
        private ?\DateTimeImmutable $startDate = null,
        #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
        private ?\DateTimeImmutable $endDate = null,
        #[ORM\Column(type: Types::TIME_IMMUTABLE, nullable: true)]
        private ?\DateTimeImmutable $startTime = null,
        #[ORM\Column(type: Types::TIME_IMMUTABLE, nullable: true)]
        private ?\DateTimeImmutable $endTime = null,
        /** 1 — понедельник, 7 — воскресенье. */
        #[ORM\Column(type: Types::SMALLINT, nullable: true)]
        private ?int $weekday = null,
        #[ORM\Column(length: 255)]
        private string $comment = '',
    ) {
    }

    /**
     * Какое время правило закрывает в указанный день.
     *
     * @param \DateTimeImmutable $day любой момент этого дня в часовом поясе владельца
     */
    public function closedRangeOn(\DateTimeImmutable $day): ?TimeRange
    {
        $date = $day->format('Y-m-d');

        if (null !== $this->startDate && $date < $this->startDate->format('Y-m-d')) {
            return null;
        }
        if (null !== $this->endDate && $date > $this->endDate->format('Y-m-d')) {
            return null;
        }
        if (RuleType::Weekly === $this->type && (int) $day->format('N') !== $this->weekday) {
            return null;
        }

        $midnight = $day->setTime(0, 0);
        if (RuleType::Day === $this->type || null === $this->startTime || null === $this->endTime) {
            return new TimeRange($midnight, $midnight->modify('+1 day'));
        }

        return new TimeRange(
            $day->setTime((int) $this->startTime->format('H'), (int) $this->startTime->format('i')),
            $day->setTime((int) $this->endTime->format('H'), (int) $this->endTime->format('i')),
        );
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getOwner(): ?User
    {
        return $this->owner;
    }

    public function isSystem(): bool
    {
        return null === $this->owner;
    }

    public function getType(): RuleType
    {
        return $this->type;
    }

    public function getStartDate(): ?\DateTimeImmutable
    {
        return $this->startDate;
    }

    public function getEndDate(): ?\DateTimeImmutable
    {
        return $this->endDate;
    }

    public function getStartTime(): ?\DateTimeImmutable
    {
        return $this->startTime;
    }

    public function getEndTime(): ?\DateTimeImmutable
    {
        return $this->endTime;
    }

    public function getWeekday(): ?int
    {
        return $this->weekday;
    }

    public function getComment(): string
    {
        return $this->comment;
    }
}

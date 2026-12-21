<?php

namespace App\Availability\Service;

use App\Availability\Dto\AvailabilityRuleData;
use App\Availability\Entity\AvailabilityRule;
use App\Availability\Entity\RuleType;
use App\User\Entity\User;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Создаёт и удаляет правила. Ожидает уже проверенные валидатором данные.
 */
final class AvailabilityRuleManager
{
    public function __construct(private readonly EntityManagerInterface $entityManager)
    {
    }

    /**
     * @param User|null $owner null создаёт системное правило
     */
    public function create(?User $owner, AvailabilityRuleData $data): AvailabilityRule
    {
        $type = $data->type ?? throw new \InvalidArgumentException('Не задан тип правила.');
        $timed = RuleType::Day !== $type;

        $date = static fn (?string $value): ?\DateTimeImmutable => null === $value ? null : new \DateTimeImmutable($value);
        // Правило на даты без даты окончания действует один день.
        $endDate = $data->endDate ?? (RuleType::Weekly === $type ? null : $data->startDate);

        $rule = new AvailabilityRule(
            $owner,
            $type,
            $date($data->startDate),
            $date($endDate),
            $timed ? $date($data->startTime) : null,
            $timed ? $date($data->endTime) : null,
            RuleType::Weekly === $type ? $data->weekday : null,
            $data->comment,
        );

        $this->entityManager->persist($rule);
        $this->entityManager->flush();

        return $rule;
    }

    public function remove(AvailabilityRule $rule): void
    {
        $this->entityManager->remove($rule);
        $this->entityManager->flush();
    }
}

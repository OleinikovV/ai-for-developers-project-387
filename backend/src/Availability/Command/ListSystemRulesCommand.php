<?php

namespace App\Availability\Command;

use App\Availability\Entity\AvailabilityRule;
use App\Availability\Repository\AvailabilityRuleRepository;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:availability:list', description: 'Показывает системные правила доступности')]
final class ListSystemRulesCommand
{
    public function __construct(private readonly AvailabilityRuleRepository $rules)
    {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $rows = array_map(static fn (AvailabilityRule $rule): array => [
            $rule->getId(),
            $rule->getType()->value,
            $rule->getStartDate()?->format('Y-m-d'),
            $rule->getEndDate()?->format('Y-m-d'),
            $rule->getStartTime()?->format('H:i'),
            $rule->getEndTime()?->format('H:i'),
            $rule->getWeekday(),
            $rule->getComment(),
        ], $this->rules->findBy(['owner' => null], ['id' => 'ASC']));

        $io->table(['id', 'тип', 'с даты', 'по дату', 'с', 'до', 'день', 'комментарий'], $rows);

        return Command::SUCCESS;
    }
}

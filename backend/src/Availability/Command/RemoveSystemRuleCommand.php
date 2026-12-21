<?php

namespace App\Availability\Command;

use App\Availability\Repository\AvailabilityRuleRepository;
use App\Availability\Service\AvailabilityRuleManager;
use Symfony\Component\Console\Attribute\Argument;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:availability:remove', description: 'Удаляет системное правило доступности')]
final class RemoveSystemRuleCommand
{
    public function __construct(
        private readonly AvailabilityRuleRepository $rules,
        private readonly AvailabilityRuleManager $manager,
    ) {
    }

    public function __invoke(SymfonyStyle $io, #[Argument('Номер правила из app:availability:list')] int $id): int
    {
        $rule = $this->rules->findOneBy(['id' => $id, 'owner' => null]);
        if (null === $rule) {
            $io->error(sprintf('Системного правила #%d нет.', $id));

            return Command::FAILURE;
        }

        $this->manager->remove($rule);
        $io->success(sprintf('Правило #%d удалено.', $id));

        return Command::SUCCESS;
    }
}

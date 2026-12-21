<?php

namespace App\Availability\Command;

use App\Availability\Dto\AvailabilityRuleData;
use App\Availability\Entity\RuleType;
use App\Availability\Service\AvailabilityRuleManager;
use Symfony\Component\Console\Attribute\Argument;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\Validator\Validator\ValidatorInterface;

#[AsCommand(name: 'app:availability:add', description: 'Добавляет системное правило доступности (действует на все календари)')]
final class AddSystemRuleCommand
{
    public function __construct(
        private readonly AvailabilityRuleManager $manager,
        private readonly ValidatorInterface $validator,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Argument('Тип: day, interval или weekly')]
        string $type,
        #[Option('Первая дата, ГГГГ-ММ-ДД')]
        ?string $from = null,
        #[Option('Последняя дата, ГГГГ-ММ-ДД')]
        ?string $to = null,
        #[Option('Начало закрытого времени, ЧЧ:ММ')]
        ?string $start = null,
        #[Option('Конец закрытого времени, ЧЧ:ММ')]
        ?string $end = null,
        #[Option('День недели: 1 — понедельник, 7 — воскресенье')]
        ?string $weekday = null,
        #[Option('Комментарий')]
        string $comment = '',
    ): int {
        $ruleType = RuleType::tryFrom($type);
        if (null === $ruleType) {
            $io->error('Тип должен быть day, interval или weekly.');

            return Command::INVALID;
        }

        $data = new AvailabilityRuleData(
            $ruleType,
            $from,
            $to,
            $start,
            $end,
            null === $weekday ? null : (int) $weekday,
            $comment,
        );

        $violations = $this->validator->validate($data);
        if (\count($violations) > 0) {
            foreach ($violations as $violation) {
                $io->error(sprintf('%s: %s', $violation->getPropertyPath(), $violation->getMessage()));
            }

            return Command::INVALID;
        }

        $rule = $this->manager->create(null, $data);
        $io->success(sprintf('Системное правило #%d добавлено.', $rule->getId()));

        return Command::SUCCESS;
    }
}

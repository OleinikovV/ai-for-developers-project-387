<?php

namespace App\Shared\Command;

use App\EventType\Dto\EventTypeData;
use App\EventType\Service\EventTypeManager;
use App\User\Entity\User;
use App\User\Repository\UserRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;

#[AsCommand(name: 'app:setup', description: 'Создаёт владельца календаря и примеры типов встреч, если их ещё нет')]
final class SetupCommand
{
    public function __construct(
        private readonly UserRepository $users,
        private readonly EntityManagerInterface $entityManager,
        private readonly UserPasswordHasherInterface $passwordHasher,
        private readonly EventTypeManager $eventTypes,
        #[Autowire('%env(APP_OWNER_EMAIL)%')]
        private readonly string $email,
        #[Autowire('%env(APP_OWNER_PASSWORD)%')]
        private readonly string $password,
        #[Autowire('%env(APP_OWNER_NAME)%')]
        private readonly string $name,
        #[Autowire('%env(APP_OWNER_SLUG)%')]
        private readonly string $slug,
        #[Autowire('%env(APP_OWNER_TIMEZONE)%')]
        private readonly string $timezone,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        if (null !== $this->users->findOwner()) {
            $io->info('Владелец календаря уже есть, ничего не меняю.');

            return Command::SUCCESS;
        }

        if ('' === $this->email || '' === $this->password || '' === $this->name || '' === $this->slug) {
            $io->error('Задайте APP_OWNER_EMAIL, APP_OWNER_PASSWORD, APP_OWNER_NAME и APP_OWNER_SLUG.');

            return Command::FAILURE;
        }

        // Проверяем часовой пояс до записи в базу: неверное имя бросит исключение.
        new \DateTimeZone($this->timezone);

        $owner = new User($this->email, $this->name, $this->slug, $this->timezone);
        $owner->setPassword($this->passwordHasher->hashPassword($owner, $this->password));
        $this->entityManager->persist($owner);
        $this->entityManager->flush();

        $this->eventTypes->create($owner, new EventTypeData('Короткий звонок', 'Быстро обсудить один вопрос.', 30));
        $consultation = $this->eventTypes->create($owner, new EventTypeData('Консультация', 'Подробный разбор задачи.', 60));
        $this->eventTypes->makePrimary($consultation);

        $io->success(sprintf('Создан владелец %s. Ссылка для гостей: /book/%s', $this->email, $this->slug));

        return Command::SUCCESS;
    }
}

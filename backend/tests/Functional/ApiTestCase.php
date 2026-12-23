<?php

namespace App\Tests\Functional;

use App\EventType\Dto\EventTypeData;
use App\EventType\Entity\EventType;
use App\EventType\Service\EventTypeManager;
use App\User\Entity\User;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use League\OpenAPIValidation\PSR7\OperationAddress;
use League\OpenAPIValidation\PSR7\ValidatorBuilder;
use Nyholm\Psr7\Factory\Psr17Factory;
use Symfony\Bridge\PsrHttpMessage\Factory\PsrHttpFactory;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\Routing\RouterInterface;

/**
 * Основа тестов API: чистая база, замороженные часы и проверка каждого
 * ответа на соответствие contract/openapi.yaml.
 */
abstract class ApiTestCase extends WebTestCase
{
    use ClockSensitiveTrait;

    /** Понедельник, за 2 часа до начала рабочего дня по Москве: весь день доступен для записи. */
    protected const NOW = '2026-12-14 07:00:00 Europe/Moscow';
    protected const PASSWORD = 'test-password';

    protected KernelBrowser $client;
    protected User $owner;
    protected EventType $short;
    protected EventType $long;

    protected function setUp(): void
    {
        self::mockTime(new \DateTimeImmutable(self::NOW));
        $this->client = static::createClient();

        $this->connection()->executeStatement('TRUNCATE booking, event_type, availability_rule, app_user RESTART IDENTITY CASCADE');

        $this->owner = new User('owner@example.com', 'Владелец', 'owner', 'Europe/Moscow');
        $hasher = static::getContainer()->get(UserPasswordHasherInterface::class);
        $this->owner->setPassword($hasher->hashPassword($this->owner, self::PASSWORD));
        $this->entityManager()->persist($this->owner);
        $this->entityManager()->flush();

        $types = static::getContainer()->get(EventTypeManager::class);
        $this->short = $types->create($this->owner, new EventTypeData('Короткий', 'Полчаса', 30));
        $this->long = $types->create($this->owner, new EventTypeData('Длинный', 'Час', 60));
    }

    protected function entityManager(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    protected function connection(): Connection
    {
        return $this->entityManager()->getConnection();
    }

    protected function loginAsOwner(): void
    {
        $owner = $this->entityManager()->find(User::class, $this->owner->getId());
        self::assertNotNull($owner);
        $this->client->loginUser($owner);
    }

    /** Свежая копия типа встречи из текущего ядра. */
    protected function reload(EventType $type): EventType
    {
        $found = $this->entityManager()->find(EventType::class, $type->getId());
        self::assertNotNull($found);

        return $found;
    }

    /**
     * @param array<string, mixed>|string|null $body строка уходит как есть, чтобы проверять неразбираемый JSON
     *
     * @return array<mixed>
     */
    protected function api(string $method, string $path, array|string|null $body = null, int $expectedStatus = 200): array
    {
        $this->client->request(
            $method,
            $path,
            server: null === $body ? [] : ['CONTENT_TYPE' => 'application/json'],
            content: \is_array($body) ? json_encode($body, \JSON_THROW_ON_ERROR) : $body,
        );

        $response = $this->client->getResponse();
        self::assertSame($expectedStatus, $response->getStatusCode(), (string) $response->getContent());
        $this->assertMatchesContract($method, $path);

        $content = (string) $response->getContent();

        return '' === $content ? [] : json_decode($content, true, flags: \JSON_THROW_ON_ERROR);
    }

    /**
     * @return array<mixed>
     */
    protected function book(EventType $type, string $moscowTime, int $expectedStatus = 201): array
    {
        return $this->api('POST', '/api/calendars/owner/bookings', [
            'eventTypeId' => $type->getId(),
            'startsAt' => $this->utc($moscowTime),
            'guestName' => 'Гость',
            'guestEmail' => 'guest@example.com',
        ], $expectedStatus);
    }

    /**
     * @return list<string> начала свободных слотов дня по Москве
     */
    protected function freeStarts(EventType $type, string $date): array
    {
        $calendar = $this->api('GET', sprintf('/api/calendars/owner/event-types/%d/slots', $type->getId()));
        $days = array_column($calendar['days'], 'slots', 'date');

        return array_values(array_map(
            static fn (array $slot): string => (new \DateTimeImmutable($slot['startsAt']))->setTimezone(new \DateTimeZone('Europe/Moscow'))->format('H:i'),
            $days[$date],
        ));
    }

    protected function utc(string $moscowTime): string
    {
        return (new \DateTimeImmutable($moscowTime, new \DateTimeZone('Europe/Moscow')))
            ->setTimezone(new \DateTimeZone('UTC'))
            ->format(\DATE_ATOM);
    }

    private function assertMatchesContract(string $method, string $path): void
    {
        $router = static::getContainer()->get(RouterInterface::class);
        $router->getContext()->setMethod($method);
        $route = $router->getRouteCollection()->get($router->match((string) parse_url($path, \PHP_URL_PATH))['_route']);
        self::assertNotNull($route);

        $factory = new Psr17Factory();
        $psr = new PsrHttpFactory($factory, $factory, $factory, $factory);

        (new ValidatorBuilder())
            ->fromYamlFile(static::getContainer()->getParameter('kernel.project_dir').'/../contract/openapi.yaml')
            ->getResponseValidator()
            ->validate(
                new OperationAddress($route->getPath(), strtolower($method)),
                $psr->createResponse($this->client->getResponse()),
            );

        $this->addToAssertionCount(1);
    }
}

<?php

namespace App\Tests\Functional;

use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Tester\CommandTester;

/**
 * Основной тип встречи: ровно один среди активных, на него ведёт быстрая запись.
 */
final class PrimaryEventTypeApiTest extends ApiTestCase
{
    public function testFirstCreatedActiveTypeBecomesPrimary(): void
    {
        $this->loginAsOwner();

        self::assertSame([true, false], array_column($this->api('GET', '/api/owner/event-types'), 'primary'));
        self::assertSame([true, false], array_column($this->api('GET', '/api/calendars/owner/event-types'), 'primary'));
    }

    public function testConsultationIsPrimaryAfterFirstSetup(): void
    {
        $this->connection()->executeStatement('TRUNCATE booking, event_type, availability_rule, app_user RESTART IDENTITY CASCADE');
        $this->entityManager()->clear();
        self::assertNotNull(self::$kernel);
        $command = new CommandTester((new Application(self::$kernel))->find('app:setup'));
        $command->execute([]);
        $command->assertCommandIsSuccessful();

        $types = $this->api('GET', '/api/calendars/setup-owner/event-types');

        self::assertSame(['Консультация'], array_column(array_filter($types, static fn (array $type): bool => $type['primary']), 'title'));
    }

    public function testMakingAnotherTypePrimaryMovesTheMark(): void
    {
        $this->loginAsOwner();

        $long = $this->api('PUT', '/api/owner/event-types/'.$this->long->getId().'/primary');

        self::assertTrue($long['primary']);
        self::assertSame([false, true], array_column($this->api('GET', '/api/owner/event-types'), 'primary'));
    }

    public function testPrimaryTypeCannotBeHidden(): void
    {
        $this->loginAsOwner();

        $error = $this->api('PUT', '/api/owner/event-types/'.$this->short->getId(), [
            'title' => 'Короткий', 'description' => 'Полчаса', 'durationMinutes' => 30, 'active' => false,
        ], 409);

        self::assertSame('primary_event_type_required', $error['code']);
        self::assertSame(['Короткий', 'Длинный'], array_column($this->api('GET', '/api/calendars/owner/event-types'), 'title'));
    }

    public function testHiddenTypeCannotBeMadePrimary(): void
    {
        $this->loginAsOwner();
        $this->api('PUT', '/api/owner/event-types/'.$this->long->getId(), [
            'title' => 'Длинный', 'description' => 'Час', 'durationMinutes' => 60, 'active' => false,
        ]);

        $error = $this->api('PUT', '/api/owner/event-types/'.$this->long->getId().'/primary', expectedStatus: 409);

        self::assertSame('event_type_hidden', $error['code']);
        $this->api('PUT', '/api/owner/event-types/999/primary', expectedStatus: 404);
    }
}

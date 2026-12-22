<?php

namespace App\Tests\Functional;

use App\Availability\Repository\AvailabilityRuleRepository;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Tester\CommandTester;

final class OwnerApiTest extends ApiTestCase
{
    public function testOwnerAreaRequiresLogin(): void
    {
        foreach (['/api/owner/bookings', '/api/owner/event-types', '/api/owner/availability-rules', '/api/auth/me'] as $path) {
            self::assertSame('unauthorized', $this->api('GET', $path, expectedStatus: 401)['code']);
        }
    }

    public function testLoginAndLogout(): void
    {
        $wrong = ['email' => 'owner@example.com', 'password' => 'wrong'];
        self::assertSame('invalid_credentials', $this->api('POST', '/api/auth/login', $wrong, 401)['code']);

        $me = $this->api('POST', '/api/auth/login', ['email' => 'owner@example.com', 'password' => self::PASSWORD]);
        self::assertSame('owner', $me['slug']);
        $this->api('GET', '/api/auth/me');

        $this->api('POST', '/api/auth/logout', expectedStatus: 204);
        $this->api('GET', '/api/auth/me', expectedStatus: 401);
    }

    public function testLoginWithMalformedRequestIsRejected(): void
    {
        foreach (['{"email":', '{"email":"owner@example.com"}'] as $body) {
            self::assertSame('bad_request', $this->api('POST', '/api/auth/login', $body, 400)['code']);
        }
    }

    public function testMalformedJsonFromOwnerIsRejected(): void
    {
        $this->loginAsOwner();

        foreach ([
            ['POST', '/api/owner/event-types'],
            ['PUT', '/api/owner/event-types/'.$this->short->getId()],
            ['POST', '/api/owner/availability-rules'],
        ] as [$method, $path]) {
            self::assertSame('bad_request', $this->api($method, $path, '{"title":', 400)['code']);
        }
    }

    public function testInvalidEventTypeUpdateIsRejected(): void
    {
        $this->loginAsOwner();

        $error = $this->api('PUT', '/api/owner/event-types/'.$this->short->getId(), [
            'title' => 'Короткий', 'description' => 'Семь минут', 'durationMinutes' => 7,
        ], 422);

        self::assertSame(['durationMinutes'], array_column($error['violations'], 'field'));
    }

    public function testUpcomingBookingsOfAllTypesAreSorted(): void
    {
        $this->book($this->long, '2026-12-16 10:00');
        $this->book($this->short, '2026-12-14 09:00');
        $this->book($this->short, '2026-12-15 09:00');
        $this->loginAsOwner();

        // Первая встреча к этому моменту уже закончилась.
        self::mockTime(new \DateTimeImmutable('2026-12-14 10:00:00 Europe/Moscow'));
        $bookings = $this->api('GET', '/api/owner/bookings');

        self::assertSame(['Короткий', 'Длинный'], array_column($bookings, 'eventTypeTitle'));
        self::assertSame('guest@example.com', $bookings[0]['guestEmail']);
    }

    public function testOwnerCancelsBookingAndFreesTime(): void
    {
        $booking = $this->book($this->short, '2026-12-14 10:00');
        $this->loginAsOwner();

        self::assertCount(1, $this->api('GET', '/api/owner/bookings'));
        $this->api('DELETE', '/api/owner/bookings/'.$booking['id'], expectedStatus: 204);

        self::assertSame([], $this->api('GET', '/api/owner/bookings'));
        self::assertSame(
            'cancelled',
            $this->connection()->fetchOne('SELECT status FROM booking WHERE id = ?', [$booking['id']]),
        );
        // Повторная отмена уже отменённой встречи ничего не меняет.
        $this->api('DELETE', '/api/owner/bookings/'.$booking['id'], expectedStatus: 204);
        // Освободившееся время снова доступно гостю.
        $this->book($this->short, '2026-12-14 10:00');
    }

    public function testBookingCancellationRequiresLoginAndExistingBooking(): void
    {
        $booking = $this->book($this->short, '2026-12-14 10:00');

        self::assertSame(
            'unauthorized',
            $this->api('DELETE', '/api/owner/bookings/'.$booking['id'], expectedStatus: 401)['code'],
        );

        $this->loginAsOwner();
        self::assertSame('not_found', $this->api('DELETE', '/api/owner/bookings/999999', expectedStatus: 404)['code']);
    }

    public function testOwnerManagesEventTypes(): void
    {
        $this->book($this->short, '2026-12-14 10:00');
        $this->loginAsOwner();

        $input = ['title' => 'Разбор', 'description' => 'Полтора часа', 'durationMinutes' => 90];
        $created = $this->api('POST', '/api/owner/event-types', $input, 201);
        self::assertTrue($created['active']);

        // Основной тип скрыть нельзя, поэтому сначала основным становится другой.
        $this->api('PUT', '/api/owner/event-types/'.$this->long->getId().'/primary');

        $this->api('PUT', '/api/owner/event-types/'.$this->short->getId(), [
            'title' => 'Короткий', 'description' => 'Теперь 45 минут', 'durationMinutes' => 45, 'active' => false,
        ]);

        self::assertSame(['Длинный', 'Разбор'], array_column($this->api('GET', '/api/calendars/owner/event-types'), 'title'));
        // Уже созданная встреча не изменилась.
        self::assertSame('2026-12-14T07:30:00+00:00', $this->api('GET', '/api/owner/bookings')[0]['endsAt']);

        $this->api('POST', '/api/owner/event-types', ['durationMinutes' => 7] + $input, 422);
    }

    public function testOwnerRulesCloseTimeForGuests(): void
    {
        $this->loginAsOwner();

        $rule = $this->api('POST', '/api/owner/availability-rules', [
            'type' => 'interval', 'startDate' => '2026-12-15', 'startTime' => '12:00', 'endTime' => '13:00', 'comment' => 'обед',
        ], 201);

        self::assertFalse($rule['system']);
        self::assertNotContains('12:00', $this->freeStarts($this->short, '2026-12-15'));
        $this->book($this->short, '2026-12-15 12:30', 409);

        $this->api('DELETE', '/api/owner/availability-rules/'.$rule['id'], expectedStatus: 204);
        $this->book($this->short, '2026-12-15 12:30');

        $error = $this->api('POST', '/api/owner/availability-rules', ['type' => 'weekly'], 422);
        self::assertSame(['weekday'], array_column($error['violations'], 'field'));
    }

    public function testSystemRuleIsAddedFromConsoleAndCannotBeDeletedByApi(): void
    {
        self::assertNotNull(self::$kernel);
        $command = new CommandTester((new Application(self::$kernel))->find('app:availability:add'));
        $command->execute(['type' => 'day', '--from' => '2026-12-31', '--comment' => 'Новый год']);
        $command->assertCommandIsSuccessful();

        self::mockTime(new \DateTimeImmutable('2026-12-20 08:00:00 Europe/Moscow'));
        self::assertSame([], $this->freeStarts($this->short, '2026-12-31'), 'Системное правило закрыло день.');
        self::mockTime(new \DateTimeImmutable(self::NOW));
        $this->loginAsOwner();
        $rules = $this->api('GET', '/api/owner/availability-rules');
        self::assertTrue($rules[0]['system']);
        self::assertSame('2026-12-31', $rules[0]['endDate']);

        $this->api('DELETE', '/api/owner/availability-rules/'.$rules[0]['id'], expectedStatus: 404);
        self::assertCount(1, static::getContainer()->get(AvailabilityRuleRepository::class)->findAll());
    }
}

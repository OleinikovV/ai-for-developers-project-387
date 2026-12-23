<?php

namespace App\Tests\Functional;

use App\Booking\Dto\BookingData;
use App\Booking\Event\BookingCreated;
use App\Booking\Exception\SlotUnavailableException;
use App\Booking\Service\BookingService;
use Doctrine\DBAL\Exception\DriverException;
use Doctrine\ORM\Events;

final class BookingApiTest extends ApiTestCase
{
    public function testGuestSeesProfileAndEventTypesWithoutLogin(): void
    {
        self::assertSame('owner', $this->api('GET', '/api/calendar')['slug']);
        self::assertSame(14, $this->api('GET', '/api/calendars/owner')['bookingWindowDays']);
        self::assertSame(['Короткий', 'Длинный'], array_column($this->api('GET', '/api/calendars/owner/event-types'), 'title'));
    }

    /** Каждый следующий шаг берёт данные из ответа предыдущего, как это делает фронтенд. */
    public function testGuestGoesFromEventTypesToConfirmationWithoutLogin(): void
    {
        $slug = $this->api('GET', '/api/calendar')['slug'];
        [$eventType] = $this->api('GET', "/api/calendars/{$slug}/event-types");
        $slotsUrl = "/api/calendars/{$slug}/event-types/{$eventType['id']}/slots";

        $slot = $this->api('GET', $slotsUrl)['days'][0]['slots'][0];
        $confirmation = $this->api('POST', "/api/calendars/{$slug}/bookings", [
            'eventTypeId' => $eventType['id'],
            'startsAt' => $slot['startsAt'],
            'guestName' => 'Анна',
            'guestEmail' => 'anna@example.com',
        ], 201);

        self::assertSame('Короткий', $confirmation['eventTypeTitle']);
        self::assertSame('Анна', $confirmation['guestName']);
        self::assertSame($slot['startsAt'], $confirmation['startsAt']);
        self::assertSame('2026-12-14T06:30:00+00:00', $confirmation['endsAt']);
        self::assertNotContains(
            $slot['startsAt'],
            array_column($this->api('GET', $slotsUrl)['days'][0]['slots'], 'startsAt'),
        );
    }

    public function testBookingWithMalformedJsonIsRejected(): void
    {
        $error = $this->api('POST', '/api/calendars/owner/bookings', '{"eventTypeId":', 400);

        self::assertSame('bad_request', $error['code']);
    }

    public function testBookedTimeIsClosedForAllEventTypes(): void
    {
        $confirmation = $this->book($this->long, '2026-12-14 10:00');

        self::assertSame('2026-12-14T07:00:00+00:00', $confirmation['startsAt']);
        self::assertSame('2026-12-14T08:00:00+00:00', $confirmation['endsAt']);
        self::assertNotContains('10:00', $this->freeStarts($this->long, '2026-12-14'));
        self::assertNotContains('10:30', $this->freeStarts($this->short, '2026-12-14'));
    }

    public function testPartialOverlapOfDifferentTypesIsRejected(): void
    {
        $this->book($this->long, '2026-12-14 10:00');

        self::assertSame('slot_unavailable', $this->book($this->short, '2026-12-14 10:30', 409)['code']);
        $this->book($this->long, '2026-12-14 09:30', 409);
    }

    public function testNextMeetingMayStartWhenPreviousEnds(): void
    {
        $this->book($this->long, '2026-12-14 10:00');

        $this->book($this->short, '2026-12-14 11:00');
        $this->book($this->short, '2026-12-14 09:30');
    }

    public function testWindowIsFourteenDaysAndMovesWithTime(): void
    {
        $url = sprintf('/api/calendars/owner/event-types/%d/slots', $this->short->getId());

        $days = array_column($this->api('GET', $url)['days'], 'date');
        self::assertCount(14, $days);
        self::assertSame('2026-12-14', $days[0]);
        self::assertSame('2026-12-27', $days[13]);
        $this->book($this->short, '2026-12-27 09:00');
        $this->book($this->short, '2026-12-28 09:00', 409);

        self::mockTime(new \DateTimeImmutable('2026-12-15 08:00:00 Europe/Moscow'));

        self::assertSame('2026-12-15', $this->api('GET', $url)['days'][0]['date']);
        $this->book($this->short, '2026-12-28 09:00');
    }

    public function testTimeOutsideTheRulesCannotBeBooked(): void
    {
        $this->book($this->short, '2026-12-14 10:10', 409); // не на шаге 30 минут
        $this->book($this->short, '2026-12-14 08:30', 409); // до начала рабочего дня
        $this->book($this->long, '2026-12-14 17:30', 409);  // не помещается до 18:00

        self::mockTime(new \DateTimeImmutable('2026-12-14 12:00:00 Europe/Moscow'));
        $this->book($this->short, '2026-12-14 12:00', 409); // уже началось
        $this->book($this->short, '2026-12-14 13:30', 409); // меньше 2 часов до старта
        self::assertSame('14:00', $this->freeStarts($this->short, '2026-12-14')[0]);
    }

    public function testInvalidInputIsReportedByField(): void
    {
        $error = $this->api('POST', '/api/calendars/owner/bookings', [
            'eventTypeId' => $this->short->getId(),
            'startsAt' => $this->utc('2026-12-14 10:00'),
            'guestName' => '   ',
            'guestEmail' => 'не почта',
        ], 422);

        self::assertSame('validation_failed', $error['code']);
        self::assertSame(['guestName', 'guestEmail'], array_column($error['violations'], 'field'));
    }

    public function testUnknownCalendarAndHiddenTypeAreNotFound(): void
    {
        $this->api('GET', '/api/calendars/nobody', expectedStatus: 404);

        $this->reload($this->short)->setActive(false);
        $this->entityManager()->flush();

        $this->book($this->short, '2026-12-14 10:00', 404);
    }

    public function testBookingCreatedEventIsDispatched(): void
    {
        $events = [];
        $this->client->disableReboot();
        static::getContainer()->get('event_dispatcher')->addListener(
            BookingCreated::class,
            static function (BookingCreated $event) use (&$events): void {
                $events[] = $event;
            },
        );

        $this->book($this->short, '2026-12-14 10:00');

        self::assertCount(1, $events);
        self::assertSame('guest@example.com', $events[0]->booking->getGuestEmail());
    }

    /**
     * Соперник занимает время уже после проверки в сервисе, но до записи —
     * так выглядят два одновременных запроса.
     */
    public function testConcurrentBookingIsStoppedByTheDatabase(): void
    {
        $this->entityManager()->getEventManager()->addEventListener(Events::prePersist, new class($this) {
            public function __construct(private readonly BookingApiTest $test)
            {
            }

            public function prePersist(): void
            {
                $this->test->insertBooking('2026-12-14 09:30', '2026-12-14 10:30');
            }
        });

        try {
            static::getContainer()->get(BookingService::class)->book(
                $this->reload($this->short),
                new \DateTimeImmutable($this->utc('2026-12-14 10:00')),
                new BookingData($this->short->getId(), null, 'Гость', 'guest@example.com'),
            );
            self::fail('Ожидалось SlotUnavailableException.');
        } catch (SlotUnavailableException) {
            self::assertSame(1, (int) $this->connection()->fetchOne('SELECT count(*) FROM booking'));
        }
    }

    public function testDatabaseAllowsAdjacentAndCancelledButNotOverlapping(): void
    {
        $this->insertBooking('2026-12-14 10:00', '2026-12-14 11:00');
        $this->insertBooking('2026-12-14 11:00', '2026-12-14 12:00');
        $this->insertBooking('2026-12-14 10:00', '2026-12-14 11:00', 'cancelled');

        $this->expectException(DriverException::class);
        $this->expectExceptionMessage('booking_no_overlap');
        $this->insertBooking('2026-12-14 10:59', '2026-12-14 11:01');
    }

    public function insertBooking(string $from, string $to, string $status = 'confirmed'): void
    {
        $this->connection()->insert('booking', [
            'owner_id' => $this->owner->getId(),
            'event_type_id' => $this->short->getId(),
            'starts_at' => $this->utc($from),
            'ends_at' => $this->utc($to),
            'status' => $status,
            'guest_name' => 'Соперник',
            'guest_email' => 'rival@example.com',
            'created_at' => $this->utc('2026-12-14 08:00'),
        ]);
    }
}

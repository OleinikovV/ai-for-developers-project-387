<?php

namespace App\Tests\Functional;

/**
 * Минимальный срок записи: занять слот можно не позже чем за 2 часа до старта.
 * Во всех сценариях «сейчас» — понедельник, 10:00 по Москве, весь день свободен.
 */
final class MinBookingNoticeApiTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        self::mockTime(new \DateTimeImmutable('2026-12-14 10:00:00 Europe/Moscow'));
    }

    public function testGuestSeesSlotsFromTwoHoursAheadAndBooksOne(): void
    {
        self::assertSame('12:00', $this->freeStarts($this->short, '2026-12-14')[0]);

        $confirmation = $this->book($this->short, '2026-12-14 12:00');

        self::assertSame($this->utc('2026-12-14 12:00'), $confirmation['startsAt']);
    }

    public function testBookingWithLessThanTwoHoursNoticeIsRejected(): void
    {
        self::assertSame('slot_unavailable', $this->book($this->short, '2026-12-14 11:30', 409)['code']);
        self::assertSame(0, (int) $this->connection()->fetchOne('SELECT count(*) FROM booking'));
    }

    public function testExistingBookingStaysAndCanBeCancelledShortlyBeforeStart(): void
    {
        $booking = $this->book($this->short, '2026-12-14 12:00');
        self::mockTime(new \DateTimeImmutable('2026-12-14 11:30:00 Europe/Moscow'));
        $this->loginAsOwner();

        self::assertSame([$booking['id']], array_column($this->api('GET', '/api/owner/bookings'), 'id'));
        $this->api('DELETE', '/api/owner/bookings/'.$booking['id'], expectedStatus: 204);
        self::assertSame([], $this->api('GET', '/api/owner/bookings'));
    }

    public function testSlotIsUnavailableOneSecondPastTheTwoHourBoundary(): void
    {
        self::mockTime(new \DateTimeImmutable('2026-12-14 10:00:01 Europe/Moscow'));

        self::assertSame('slot_unavailable', $this->book($this->short, '2026-12-14 12:00', 409)['code']);
        self::assertSame('12:30', $this->freeStarts($this->short, '2026-12-14')[0]);
    }

    public function testNearestSlotForQuickBookingIsTwoHoursAhead(): void
    {
        $nearest = $this->api('GET', sprintf('/api/calendars/owner/event-types/%d/nearest-slot', $this->long->getId()));

        self::assertSame($this->utc('2026-12-14 12:00'), $nearest['slot']['startsAt']);
        $this->book($this->long, '2026-12-14 12:00');
    }
}

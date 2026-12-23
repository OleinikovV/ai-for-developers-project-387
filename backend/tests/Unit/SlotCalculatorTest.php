<?php

namespace App\Tests\Unit;

use App\Availability\Entity\AvailabilityRule;
use App\Availability\Entity\RuleType;
use App\Availability\Service\SlotCalculator;
use App\Shared\Model\TimeRange;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class SlotCalculatorTest extends TestCase
{
    public function testHalfHourSlotsFillTheWorkday(): void
    {
        $slots = $this->startsOn('2026-12-14', 30);

        self::assertCount(18, $slots);
        self::assertSame('09:00', $slots[0]);
        self::assertSame('17:30', $slots[17]);
    }

    public function testLongMeetingMustEndWithinTheWorkday(): void
    {
        $slots = $this->startsOn('2026-12-14', 60);

        self::assertCount(17, $slots);
        self::assertSame('17:00', $slots[16]);
    }

    public function testSlotsAreReturnedInUtc(): void
    {
        $slot = (new SlotCalculator())->freeSlots($this->moscow('2026-12-14'), 30, [], [], $this->moscow('2026-12-01'))[0];

        self::assertSame('2026-12-14T06:00:00+00:00', $slot->start->format(\DATE_ATOM));
        self::assertSame('2026-12-14T06:30:00+00:00', $slot->end->format(\DATE_ATOM));
    }

    public function testSlotExactlyTwoHoursAheadIsTheFirstOffered(): void
    {
        $slots = $this->startsOn('2026-12-14', 30, now: '2026-12-14 10:00');

        self::assertSame('12:00', $slots[0]);
    }

    public function testSlotLessThanTwoHoursAheadIsHidden(): void
    {
        $slots = $this->startsOn('2026-12-14', 30, now: '2026-12-14 10:00:00.000001');

        self::assertSame('12:30', $slots[0]);
    }

    public function testNoticeIsMeasuredBetweenMomentsNotWallClocks(): void
    {
        // 07:00 UTC — это 10:00 по Москве.
        $slots = $this->startsOn('2026-12-14', 30, now: '2026-12-14 07:00 UTC');

        self::assertSame('12:00', $slots[0]);
    }

    public function testPartialOverlapIsHiddenButAdjacentSlotsStay(): void
    {
        $busy = [new TimeRange($this->moscow('2026-12-14 10:00'), $this->moscow('2026-12-14 11:00'))];

        $slots = $this->startsOn('2026-12-14', 60, busy: $busy);

        self::assertContains('09:00', $slots, 'Заканчивается ровно в начале занятого времени.');
        self::assertNotContains('09:30', $slots);
        self::assertNotContains('10:00', $slots);
        self::assertNotContains('10:30', $slots);
        self::assertContains('11:00', $slots, 'Начинается ровно в конце занятого времени.');
    }

    /**
     * @param list<string> $hidden
     * @param list<string> $visible
     */
    #[DataProvider('rules')]
    public function testRulesCloseTime(AvailabilityRule $rule, string $day, array $hidden, array $visible): void
    {
        $slots = $this->startsOn($day, 30, rules: [$rule]);

        self::assertSame([], array_intersect($hidden, $slots));
        self::assertSame($visible, array_values(array_intersect($visible, $slots)));
    }

    /**
     * @return iterable<string, array{AvailabilityRule, string, list<string>, list<string>}>
     */
    public static function rules(): iterable
    {
        $date = static fn (string $value): \DateTimeImmutable => new \DateTimeImmutable($value);

        yield 'закрытый день' => [
            new AvailabilityRule(null, RuleType::Day, $date('2026-12-31'), $date('2027-01-08')),
            '2027-01-04', ['09:00', '17:30'], [],
        ];
        yield 'день вне периода' => [
            new AvailabilityRule(null, RuleType::Day, $date('2026-12-31'), $date('2027-01-08')),
            '2027-01-09', [], ['09:00', '17:30'],
        ];
        yield 'обеденный интервал' => [
            new AvailabilityRule(null, RuleType::Interval, $date('2026-12-14'), $date('2026-12-14'), $date('13:00'), $date('14:00')),
            '2026-12-14', ['13:00', '13:30'], ['12:30', '14:00'],
        ];
        // 2026-12-19 — суббота.
        yield 'суббота целиком' => [
            new AvailabilityRule(null, RuleType::Weekly, weekday: 6),
            '2026-12-19', ['09:00', '17:30'], [],
        ];
        yield 'суббота не трогает пятницу' => [
            new AvailabilityRule(null, RuleType::Weekly, weekday: 6),
            '2026-12-18', [], ['09:00', '17:30'],
        ];
        yield 'пятницы после обеда' => [
            new AvailabilityRule(null, RuleType::Weekly, startTime: $date('15:00'), endTime: $date('18:00'), weekday: 5),
            '2026-12-18', ['15:00', '17:30'], ['14:30'],
        ];
    }

    /**
     * @param list<AvailabilityRule> $rules
     * @param list<TimeRange>        $busy
     *
     * @return list<string> начала свободных слотов по московскому времени
     */
    private function startsOn(string $day, int $duration, array $rules = [], array $busy = [], string $now = '2026-12-01 00:00'): array
    {
        $slots = (new SlotCalculator())->freeSlots($this->moscow($day), $duration, $rules, $busy, $this->moscow($now));

        return array_map(
            fn (TimeRange $slot): string => $slot->start->setTimezone(new \DateTimeZone('Europe/Moscow'))->format('H:i'),
            $slots,
        );
    }

    private function moscow(string $time): \DateTimeImmutable
    {
        return new \DateTimeImmutable($time, new \DateTimeZone('Europe/Moscow'));
    }
}

<?php

namespace App\Booking\Repository;

use App\Booking\Entity\Booking;
use App\Booking\Entity\BookingStatus;
use App\Shared\Model\TimeRange;
use App\User\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<Booking>
 */
class BookingRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Booking::class);
    }

    /**
     * Занятое время владельца по всем типам встреч.
     *
     * @return list<TimeRange>
     */
    public function findBusyRanges(User $owner, TimeRange $period): array
    {
        $utc = new \DateTimeZone('UTC');

        /** @var list<Booking> $bookings */
        $bookings = $this->createQueryBuilder('b')
            ->where('b.owner = :owner AND b.status = :status')
            ->andWhere('b.startsAt < :to AND b.endsAt > :from')
            ->setParameter('owner', $owner)
            ->setParameter('status', BookingStatus::Confirmed)
            ->setParameter('from', $period->start->setTimezone($utc), Types::DATETIME_IMMUTABLE)
            ->setParameter('to', $period->end->setTimezone($utc), Types::DATETIME_IMMUTABLE)
            ->getQuery()
            ->getResult();

        return array_map(static fn (Booking $b): TimeRange => new TimeRange($b->getStartsAt(), $b->getEndsAt()), $bookings);
    }

    /**
     * Предстоящие и идущие сейчас встречи всех типов, ближайшие первыми.
     *
     * @return list<Booking>
     */
    public function findUpcoming(User $owner, \DateTimeImmutable $now): array
    {
        /** @var list<Booking> $bookings */
        $bookings = $this->createQueryBuilder('b')
            ->addSelect('t')
            ->join('b.eventType', 't')
            ->where('b.owner = :owner AND b.status = :status AND b.endsAt > :now')
            ->setParameter('owner', $owner)
            ->setParameter('status', BookingStatus::Confirmed)
            ->setParameter('now', $now->setTimezone(new \DateTimeZone('UTC')), Types::DATETIME_IMMUTABLE)
            ->orderBy('b.startsAt', 'ASC')
            ->getQuery()
            ->getResult();

        return $bookings;
    }
}

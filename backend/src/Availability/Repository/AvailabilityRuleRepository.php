<?php

namespace App\Availability\Repository;

use App\Availability\Entity\AvailabilityRule;
use App\User\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<AvailabilityRule>
 */
class AvailabilityRuleRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, AvailabilityRule::class);
    }

    /**
     * Системные правила вместе с правилами владельца.
     *
     * @return list<AvailabilityRule>
     */
    public function findApplicableTo(User $owner): array
    {
        /** @var list<AvailabilityRule> $rules */
        $rules = $this->createQueryBuilder('r')
            ->where('r.owner = :owner OR r.owner IS NULL')
            ->setParameter('owner', $owner)
            ->orderBy('r.id', 'ASC')
            ->getQuery()
            ->getResult();

        return $rules;
    }
}

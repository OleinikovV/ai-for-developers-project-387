<?php

namespace App\Booking\Controller;

use App\Booking\Repository\BookingRepository;
use App\Booking\View\OwnerBookingView;
use App\User\Entity\User;
use Psr\Clock\ClockInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

class OwnerBookingController extends AbstractController
{
    /** Предстоящие встречи всех типов. */
    #[Route('/api/owner/bookings', name: 'api_owner_bookings', methods: ['GET'], format: 'json')]
    public function __invoke(BookingRepository $bookings, ClockInterface $clock, #[CurrentUser] User $user): JsonResponse
    {
        return $this->json(array_map(OwnerBookingView::of(...), $bookings->findUpcoming($user, $clock->now())));
    }
}

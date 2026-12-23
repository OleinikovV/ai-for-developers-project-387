<?php

namespace App\Booking\Controller;

use App\Booking\Repository\BookingRepository;
use App\Booking\Service\BookingService;
use App\Booking\View\OwnerBookingView;
use App\User\Entity\User;
use Psr\Clock\ClockInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

class OwnerBookingController extends AbstractController
{
    /** Предстоящие встречи всех типов. */
    #[Route('/api/owner/bookings', name: 'api_owner_bookings', methods: ['GET'], format: 'json')]
    public function upcoming(BookingRepository $bookings, ClockInterface $clock, #[CurrentUser] User $user): JsonResponse
    {
        return $this->json(array_map(OwnerBookingView::of(...), $bookings->findUpcoming($user, $clock->now())));
    }

    /** Отмена встречи владельца; повторная отмена уже отменённой ничего не меняет. */
    #[Route('/api/owner/bookings/{id}', name: 'api_owner_booking_cancel', requirements: ['id' => '\d{1,9}'], methods: ['DELETE'], format: 'json')]
    public function cancel(int $id, BookingRepository $bookings, BookingService $service, #[CurrentUser] User $user): Response
    {
        $booking = $bookings->findOneBy(['id' => $id, 'owner' => $user]) ?? throw $this->createNotFoundException();
        $service->cancel($booking);

        return new Response(status: Response::HTTP_NO_CONTENT);
    }
}

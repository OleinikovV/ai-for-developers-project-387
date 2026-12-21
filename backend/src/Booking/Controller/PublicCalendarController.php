<?php

namespace App\Booking\Controller;

use App\Availability\Service\SlotCalculator;
use App\Booking\Dto\BookingData;
use App\Booking\Service\BookingService;
use App\Booking\Service\SlotProvider;
use App\Booking\View\BookingConfirmationView;
use App\Booking\View\SlotView;
use App\EventType\Entity\EventType;
use App\EventType\Repository\EventTypeRepository;
use App\EventType\View\EventTypeView;
use App\User\Entity\User;
use App\User\Repository\UserRepository;
use App\User\View\CalendarProfileView;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Attribute\MapQueryParameter;
use Symfony\Component\HttpKernel\Attribute\MapRequestPayload;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Гостевая часть API: регистрация и вход не нужны.
 */
#[Route('/api', format: 'json')]
class PublicCalendarController extends AbstractController
{
    public function __construct(
        private readonly UserRepository $users,
        private readonly EventTypeRepository $eventTypes,
        private readonly SlotProvider $slots,
    ) {
    }

    /** Календарь по умолчанию: владелец в приложении один. */
    #[Route('/calendar', name: 'api_calendar_default', methods: ['GET'])]
    public function defaultCalendar(): JsonResponse
    {
        return $this->profile($this->users->findOwner() ?? throw $this->createNotFoundException());
    }

    #[Route('/calendars/{slug}', name: 'api_calendar', methods: ['GET'])]
    public function calendar(string $slug): JsonResponse
    {
        return $this->profile($this->owner($slug));
    }

    #[Route('/calendars/{slug}/event-types', name: 'api_calendar_event_types', methods: ['GET'])]
    public function eventTypes(string $slug): JsonResponse
    {
        return $this->json(array_map(EventTypeView::of(...), $this->eventTypes->findActiveByOwner($this->owner($slug))));
    }

    #[Route('/calendars/{slug}/event-types/{eventTypeId}/slots', name: 'api_calendar_slots', requirements: ['eventTypeId' => '\d{1,9}'], methods: ['GET'])]
    public function slots(string $slug, int $eventTypeId): JsonResponse
    {
        $eventType = $this->eventType($this->owner($slug), $eventTypeId);

        $days = [];
        foreach ($this->slots->calendar($eventType) as $date => $day) {
            $days[] = ['date' => $date, 'slots' => array_map(SlotView::of(...), $day['slots'])];
        }

        return $this->json([
            'timeZone' => $eventType->getOwner()->getTimezone()->getName(),
            'durationMinutes' => $eventType->getDurationMinutes(),
            'days' => $days,
        ]);
    }

    /** Для быстрой записи: слот выбирает система, гость его не меняет. */
    #[Route('/calendars/{slug}/event-types/{eventTypeId}/nearest-slot', name: 'api_calendar_nearest_slot', requirements: ['eventTypeId' => '\d{1,9}'], methods: ['GET'])]
    public function nearestSlot(string $slug, int $eventTypeId, #[MapQueryParameter] ?string $after = null): JsonResponse
    {
        $eventType = $this->eventType($this->owner($slug), $eventTypeId);
        $slot = $this->slots->nearest($eventType, null === $after ? null : self::moment($after));

        $body = ['timeZone' => $eventType->getOwner()->getTimezone()->getName()];
        if (null !== $slot) {
            $body['slot'] = SlotView::of($slot);
        }

        return $this->json($body);
    }

    #[Route('/calendars/{slug}/bookings', name: 'api_calendar_book', methods: ['POST'])]
    public function book(
        string $slug,
        #[MapRequestPayload(acceptFormat: 'json')] BookingData $data,
        BookingService $bookingService,
    ): JsonResponse {
        $eventType = $this->eventType($this->owner($slug), (int) $data->eventTypeId);
        $booking = $bookingService->book($eventType, new \DateTimeImmutable((string) $data->startsAt), $data);

        return $this->json(BookingConfirmationView::of($booking), Response::HTTP_CREATED);
    }

    private function profile(User $owner): JsonResponse
    {
        return $this->json(CalendarProfileView::of(
            $owner,
            SlotCalculator::DAY_STARTS_AT,
            SlotCalculator::DAY_ENDS_AT,
            SlotCalculator::STEP_MINUTES,
            SlotProvider::HORIZON_DAYS,
        ));
    }

    /** Момент времени в формате RFC 3339, например 2026-12-14T07:00:00Z. */
    private static function moment(string $value): \DateTimeImmutable
    {
        if (1 !== preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/i', $value)) {
            throw new BadRequestHttpException('Параметр after должен быть в формате RFC 3339.');
        }

        return new \DateTimeImmutable($value);
    }

    private function owner(string $slug): User
    {
        return $this->users->findOneBySlug($slug) ?? throw $this->createNotFoundException();
    }

    private function eventType(User $owner, int $id): EventType
    {
        return $this->eventTypes->findOneBy(['id' => $id, 'owner' => $owner, 'active' => true])
            ?? throw $this->createNotFoundException();
    }
}

<?php

namespace App\EventType\Controller;

use App\EventType\Dto\EventTypeData;
use App\EventType\Entity\EventType;
use App\EventType\Repository\EventTypeRepository;
use App\EventType\Service\EventTypeManager;
use App\EventType\View\OwnerEventTypeView;
use App\User\Entity\User;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Attribute\MapRequestPayload;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

#[Route('/api/owner/event-types', format: 'json')]
class OwnerEventTypeController extends AbstractController
{
    public function __construct(
        private readonly EventTypeManager $manager,
        private readonly EventTypeRepository $eventTypes,
    ) {
    }

    #[Route('', name: 'api_owner_event_types_list', methods: ['GET'])]
    public function list(#[CurrentUser] User $user): JsonResponse
    {
        return $this->json(array_map(OwnerEventTypeView::of(...), $this->eventTypes->findByOwner($user)));
    }

    #[Route('', name: 'api_owner_event_types_create', methods: ['POST'])]
    public function create(#[MapRequestPayload(acceptFormat: 'json')] EventTypeData $data, #[CurrentUser] User $user): JsonResponse
    {
        return $this->json(OwnerEventTypeView::of($this->manager->create($user, $data)), Response::HTTP_CREATED);
    }

    #[Route('/{id}', name: 'api_owner_event_types_update', requirements: ['id' => '\d{1,9}'], methods: ['PUT'])]
    public function update(int $id, #[MapRequestPayload(acceptFormat: 'json')] EventTypeData $data, #[CurrentUser] User $user): JsonResponse
    {
        $eventType = $this->find($id, $user);
        $this->manager->update($eventType, $data);

        return $this->json(OwnerEventTypeView::of($eventType));
    }

    #[Route('/{id}/primary', name: 'api_owner_event_types_primary', requirements: ['id' => '\d{1,9}'], methods: ['PUT'])]
    public function makePrimary(int $id, #[CurrentUser] User $user): JsonResponse
    {
        $eventType = $this->find($id, $user);
        $this->manager->makePrimary($eventType);

        return $this->json(OwnerEventTypeView::of($eventType));
    }

    private function find(int $id, User $owner): EventType
    {
        return $this->eventTypes->findOneBy(['id' => $id, 'owner' => $owner]) ?? throw $this->createNotFoundException();
    }
}

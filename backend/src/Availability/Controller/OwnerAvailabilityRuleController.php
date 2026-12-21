<?php

namespace App\Availability\Controller;

use App\Availability\Dto\AvailabilityRuleData;
use App\Availability\Repository\AvailabilityRuleRepository;
use App\Availability\Service\AvailabilityRuleManager;
use App\Availability\View\AvailabilityRuleView;
use App\User\Entity\User;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Attribute\MapRequestPayload;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;
use Symfony\Component\Serializer\Normalizer\AbstractObjectNormalizer;

#[Route('/api/owner/availability-rules', format: 'json')]
class OwnerAvailabilityRuleController extends AbstractController
{
    private const CONTEXT = [AbstractObjectNormalizer::SKIP_NULL_VALUES => true];

    public function __construct(
        private readonly AvailabilityRuleManager $manager,
        private readonly AvailabilityRuleRepository $rules,
    ) {
    }

    #[Route('', name: 'api_owner_rules_list', methods: ['GET'])]
    public function list(#[CurrentUser] User $user): JsonResponse
    {
        return $this->json(array_map(AvailabilityRuleView::of(...), $this->rules->findApplicableTo($user)), context: self::CONTEXT);
    }

    #[Route('', name: 'api_owner_rules_create', methods: ['POST'])]
    public function create(#[MapRequestPayload(acceptFormat: 'json')] AvailabilityRuleData $data, #[CurrentUser] User $user): JsonResponse
    {
        $rule = $this->manager->create($user, $data);

        return $this->json(AvailabilityRuleView::of($rule), Response::HTTP_CREATED, context: self::CONTEXT);
    }

    #[Route('/{id}', name: 'api_owner_rules_delete', requirements: ['id' => '\d{1,9}'], methods: ['DELETE'])]
    public function delete(int $id, #[CurrentUser] User $user): Response
    {
        // Системные и чужие правила через API удалить нельзя.
        $rule = $this->rules->findOneBy(['id' => $id, 'owner' => $user]) ?? throw $this->createNotFoundException();
        $this->manager->remove($rule);

        return new Response(status: Response::HTTP_NO_CONTENT);
    }
}

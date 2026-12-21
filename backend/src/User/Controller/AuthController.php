<?php

namespace App\User\Controller;

use App\User\Entity\User;
use App\User\View\MeView;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Exception\UnsupportedMediaTypeHttpException;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * Вход владельца по почте и паролю, сессия в cookie.
 */
#[Route('/api/auth', format: 'json')]
class AuthController extends AbstractController
{
    /** Пароль проверяет json_login до вызова этого метода. */
    #[Route('/login', name: 'api_login', methods: ['POST'])]
    public function login(#[CurrentUser] ?User $user): JsonResponse
    {
        // json_login срабатывает только на JSON: без него пользователя нет.
        if (null === $user) {
            throw new UnsupportedMediaTypeHttpException();
        }

        return $this->json(MeView::of($user));
    }

    #[Route('/me', name: 'api_me', methods: ['GET'])]
    public function me(#[CurrentUser] User $user): JsonResponse
    {
        return $this->json(MeView::of($user));
    }

    #[Route('/logout', name: 'api_logout', methods: ['POST'])]
    public function logout(): never
    {
        throw new \LogicException('Выход обрабатывает firewall.');
    }
}

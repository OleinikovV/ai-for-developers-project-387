<?php

namespace App\User\Security;

use App\Shared\Http\ApiError;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Security\Core\Exception\AuthenticationException;
use Symfony\Component\Security\Http\Authentication\AuthenticationFailureHandlerInterface;
use Symfony\Component\Security\Http\EntryPoint\AuthenticationEntryPointInterface;

/**
 * Ответы 401 в формате ApiError вместо перенаправления на страницу входа.
 */
final class ApiAuthenticationHandler implements AuthenticationEntryPointInterface, AuthenticationFailureHandlerInterface
{
    public function start(Request $request, ?AuthenticationException $authException = null): Response
    {
        return ApiError::response(Response::HTTP_UNAUTHORIZED, 'unauthorized', 'Нужно войти.');
    }

    public function onAuthenticationFailure(Request $request, AuthenticationException $exception): Response
    {
        return ApiError::response(Response::HTTP_UNAUTHORIZED, 'invalid_credentials', 'Неверная почта или пароль.');
    }
}

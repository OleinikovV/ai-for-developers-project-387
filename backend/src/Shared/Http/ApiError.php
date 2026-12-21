<?php

namespace App\Shared\Http;

use Symfony\Component\HttpFoundation\JsonResponse;

/** Единый формат ошибок API (ApiError в контракте). */
final class ApiError
{
    /**
     * @param list<array{field: string, message: string}> $violations
     */
    public static function response(int $status, string $code, string $message, array $violations = []): JsonResponse
    {
        $body = ['code' => $code, 'message' => $message];
        if ([] !== $violations) {
            $body['violations'] = $violations;
        }

        return new JsonResponse($body, $status);
    }
}

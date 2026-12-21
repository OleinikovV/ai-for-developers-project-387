<?php

namespace App\Shared\Http;

use App\Booking\Exception\SlotUnavailableException;
use App\EventType\Exception\PrimaryEventTypeException;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\Validator\Exception\ValidationFailedException;

/**
 * Превращает ожидаемые исключения в ответы ApiError. Неожиданные (500)
 * обрабатывает Symfony, чтобы они попали в лог и отладчик.
 */
#[AsEventListener]
final class ApiExceptionListener
{
    private const ERRORS = [
        400 => ['bad_request', 'Неверный запрос.'],
        403 => ['forbidden', 'Доступ запрещён.'],
        404 => ['not_found', 'Не найдено.'],
        405 => ['method_not_allowed', 'Метод не поддерживается.'],
        415 => ['unsupported_media_type', 'Ожидается application/json.'],
        422 => ['validation_failed', 'Проверьте введённые данные.'],
    ];

    public function __invoke(ExceptionEvent $event): void
    {
        if (!str_starts_with($event->getRequest()->getPathInfo(), '/api/')) {
            return;
        }

        $exception = $event->getThrowable();

        if ($exception instanceof SlotUnavailableException) {
            $event->setResponse(ApiError::response(409, 'slot_unavailable', $exception->getMessage()));

            return;
        }

        if ($exception instanceof PrimaryEventTypeException) {
            $event->setResponse(ApiError::response(409, $exception->errorCode, $exception->getMessage()));

            return;
        }

        if (!$exception instanceof HttpExceptionInterface) {
            return;
        }

        $status = $exception->getStatusCode();
        $violations = [];
        $previous = $exception->getPrevious();
        if ($previous instanceof ValidationFailedException) {
            $status = 422;
            foreach ($previous->getViolations() as $violation) {
                $violations[] = ['field' => $violation->getPropertyPath(), 'message' => (string) $violation->getMessage()];
            }
        }

        [$code, $message] = self::ERRORS[$status] ?? ['error', 'Ошибка запроса.'];
        $response = ApiError::response($status, $code, $message, $violations);
        $response->headers->add($exception->getHeaders());
        $event->setResponse($response);
    }
}

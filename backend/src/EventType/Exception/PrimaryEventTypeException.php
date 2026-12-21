<?php

namespace App\EventType\Exception;

use Psr\Log\LogLevel;
use Symfony\Component\HttpKernel\Attribute\WithLogLevel;

/**
 * Действие нарушило правило основного типа встречи: он ровно один и активен.
 */
#[WithLogLevel(LogLevel::INFO)]
final class PrimaryEventTypeException extends \RuntimeException
{
    private function __construct(public readonly string $errorCode, string $message)
    {
        parent::__construct($message);
    }

    public static function cannotHide(): self
    {
        return new self('primary_event_type_required', 'Основной тип встречи нельзя скрыть. Сначала сделайте основным другой тип.');
    }

    public static function cannotMakeHiddenPrimary(): self
    {
        return new self('event_type_hidden', 'Скрытый тип встречи нельзя сделать основным.');
    }
}

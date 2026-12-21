<?php

namespace App\Booking\Exception;

use Psr\Log\LogLevel;
use Symfony\Component\HttpKernel\Attribute\WithLogLevel;

// Занятый слот — обычная ситуация, а не сбой: в лог пишется как информация.
#[WithLogLevel(LogLevel::INFO)]
final class SlotUnavailableException extends \RuntimeException
{
    public function __construct(?\Throwable $previous = null)
    {
        parent::__construct('Это время уже занято или недоступно. Выберите другое.', previous: $previous);
    }
}

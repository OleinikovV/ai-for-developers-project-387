<?php

namespace App\Booking\Dto;

use Symfony\Component\Validator\Constraints as Assert;

/**
 * Запрос гостя на запись (BookingInput в контракте).
 */
final class BookingData
{
    public function __construct(
        #[Assert\NotNull(message: 'Выберите тип встречи.')]
        #[Assert\Positive]
        public ?int $eventTypeId = null,
        /** Начало слота в формате RFC 3339, как его отдал список слотов. */
        #[Assert\NotBlank(message: 'Выберите время.')]
        #[Assert\Regex(pattern: '/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/', message: 'Время в формате RFC 3339.')]
        public ?string $startsAt = null,
        #[Assert\NotBlank(message: 'Введите имя.', normalizer: 'trim')]
        #[Assert\Length(max: 120)]
        public ?string $guestName = null,
        #[Assert\NotBlank(message: 'Введите почту.')]
        #[Assert\Email(message: 'Проверьте адрес почты.')]
        #[Assert\Length(max: 180)]
        public ?string $guestEmail = null,
    ) {
    }
}

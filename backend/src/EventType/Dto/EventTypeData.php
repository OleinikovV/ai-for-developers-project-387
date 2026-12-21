<?php

namespace App\EventType\Dto;

use Symfony\Component\Validator\Constraints as Assert;

/**
 * Тело запроса на создание и изменение типа встречи (EventTypeInput в контракте).
 */
final class EventTypeData
{
    public function __construct(
        #[Assert\NotBlank(message: 'Введите название.', normalizer: 'trim')]
        #[Assert\Length(max: 120)]
        public ?string $title = null,
        #[Assert\NotBlank(message: 'Введите описание.', normalizer: 'trim')]
        #[Assert\Length(max: 2000)]
        public ?string $description = null,
        #[Assert\NotNull(message: 'Укажите длительность.')]
        #[Assert\Range(notInRangeMessage: 'Длительность — от {{ min }} до {{ max }} минут.', min: 5, max: 540)]
        #[Assert\DivisibleBy(value: 5, message: 'Длительность должна быть кратна 5 минутам.')]
        public ?int $durationMinutes = null,
        public bool $active = true,
    ) {
    }
}

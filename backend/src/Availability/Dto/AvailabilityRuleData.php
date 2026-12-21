<?php

namespace App\Availability\Dto;

use App\Availability\Entity\RuleType;
use Symfony\Component\Validator\Constraints as Assert;
use Symfony\Component\Validator\Context\ExecutionContextInterface;

/**
 * Данные правила доступности (AvailabilityRuleInput в контракте).
 * Используется и API, и консольной командой.
 */
final class AvailabilityRuleData
{
    private const TIME = '/^([01]\d|2[0-3]):[0-5]\d$/';

    public function __construct(
        #[Assert\NotNull(message: 'Выберите тип правила.')]
        public ?RuleType $type = null,
        #[Assert\Date(message: 'Дата в формате ГГГГ-ММ-ДД.')]
        public ?string $startDate = null,
        #[Assert\Date(message: 'Дата в формате ГГГГ-ММ-ДД.')]
        public ?string $endDate = null,
        #[Assert\Regex(pattern: self::TIME, message: 'Время в формате ЧЧ:ММ.')]
        public ?string $startTime = null,
        #[Assert\Regex(pattern: self::TIME, message: 'Время в формате ЧЧ:ММ.')]
        public ?string $endTime = null,
        #[Assert\Range(min: 1, max: 7)]
        public ?int $weekday = null,
        #[Assert\Length(max: 255)]
        public string $comment = '',
    ) {
    }

    #[Assert\Callback]
    public function validate(ExecutionContextInterface $context): void
    {
        $error = static function (string $field, string $message) use ($context): void {
            $context->buildViolation($message)->atPath($field)->addViolation();
        };

        // Даты ГГГГ-ММ-ДД и время ЧЧ:ММ корректно сравниваются как строки.
        if (null !== $this->startDate && null !== $this->endDate && $this->endDate < $this->startDate) {
            $error('endDate', 'Дата окончания раньше даты начала.');
        }

        if (RuleType::Weekly === $this->type) {
            if (null === $this->weekday) {
                $error('weekday', 'Выберите день недели.');
            }
            if ((null === $this->startTime) !== (null === $this->endTime)) {
                $error('endTime', 'Укажите и начало, и конец, либо оставьте оба поля пустыми.');
            }
        } elseif (null === $this->startDate) {
            $error('startDate', 'Укажите дату.');
        }

        if (RuleType::Interval === $this->type && (null === $this->startTime || null === $this->endTime)) {
            $error('startTime', 'Укажите время начала и конца.');
        }

        if (RuleType::Day !== $this->type && null !== $this->startTime && null !== $this->endTime
            && $this->endTime <= $this->startTime) {
            $error('endTime', 'Конец должен быть позже начала.');
        }
    }
}

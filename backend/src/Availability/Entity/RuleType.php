<?php

namespace App\Availability\Entity;

enum RuleType: string
{
    /** Закрыты целые дни. */
    case Day = 'day';
    /** Закрыт интервал времени в заданные дни. */
    case Interval = 'interval';
    /** Повтор по дню недели. */
    case Weekly = 'weekly';

    public function label(): string
    {
        return match ($this) {
            self::Day => 'Закрыть день',
            self::Interval => 'Закрыть время',
            self::Weekly => 'По дню недели',
        };
    }
}

<?php

namespace App\User\View;

use App\User\Entity\User;

/** Вошедший владелец (Me в контракте). */
final readonly class MeView
{
    public function __construct(
        public string $email,
        public string $name,
        public string $slug,
        public string $timeZone,
    ) {
    }

    public static function of(User $user): self
    {
        return new self($user->getEmail(), $user->getName(), $user->getSlug(), $user->getTimezone()->getName());
    }
}

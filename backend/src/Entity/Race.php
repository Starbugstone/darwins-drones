<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Uid\Uuid;

/** One official course, for a month or for a test. Its cave is never in the database. */
#[ORM\Entity]
class Race
{
    #[ORM\Id, ORM\Column(type: UuidType::NAME)]
    public readonly Uuid $id;

    public function __construct(
        #[ORM\Column] public readonly \DateTimeImmutable $opensAt,
        /** The first moment at which nobody can enter anymore. */
        #[ORM\Column] public readonly \DateTimeImmutable $closesAt,
        /** What a brain must be like to fly here, such as its inputs and its size. It stays the same for the whole race. */
        #[ORM\Column(length: 40)] public readonly string $brainKind,
    ) {
        $this->id = Uuid::v4();
    }
}

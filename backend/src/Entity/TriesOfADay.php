<?php

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/**
 * How many tries a mailbox has used on one day of a race. Only Tries changes it, straight in the database.
 *
 * It doesn't belong to a player, and it says whose it is only in scrambled form. So it stays when the account goes, for
 * at most two days, and a new account with the same mailbox has no new tries.
 */
#[ORM\Entity]
#[ORM\Table(name: 'tries_of_a_day')]
class TriesOfADay
{
    public function __construct(
        /** The race, the day and the mailbox, scrambled together. */
        #[ORM\Id, ORM\Column(length: 64)] public readonly string $whose,
        #[ORM\Column(type: Types::DATE_IMMUTABLE)] public readonly \DateTimeImmutable $day,
        #[ORM\Column(type: Types::SMALLINT)] public readonly int $used,
        /** Brains that the engine didn't take. They cost no try, but their number is limited too. */
        #[ORM\Column(type: Types::SMALLINT)] public readonly int $refused,
        /** How many of those nobody may notice before that minute. See State::seen(). Another account of the mailbox sees the count too. */
        #[ORM\Column(type: Types::SMALLINT)] public readonly int $unseen,
        #[ORM\Column(nullable: true)] public readonly ?\DateTimeImmutable $unseenUntil,
    ) {
    }
}

<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/** Private. The nickname is never the name on a leaderboard. */
#[ORM\Entity]
class PlayerProfile
{
    #[ORM\Id, ORM\OneToOne, ORM\JoinColumn(name: 'id', nullable: false, onDelete: 'CASCADE')]
    public readonly Player $player;

    #[ORM\Column(length: 24)]
    public readonly string $nickname;
}

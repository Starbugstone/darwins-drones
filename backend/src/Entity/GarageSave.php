<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

/** A complete save or its proposed replacement. Garage writes the parts in separate transactions. */
#[ORM\Entity]
#[ORM\UniqueConstraint(name: 'garage_slot', columns: ['player_id', 'slot', 'pending'])]
#[ORM\Index(name: 'garage_cleanup', columns: ['pending', 'updated_at'])]
class GarageSave
{
    /** A fresh random ID for every upload, including when a player reuses an empty slot. */
    #[ORM\Id, ORM\Column(length: 32)]
    public readonly string $id;

    #[ORM\ManyToOne, ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    public readonly Player $player;

    #[ORM\Column(type: 'smallint')]
    public readonly int $slot;

    #[ORM\Column]
    public readonly bool $pending;

    #[ORM\Column(length: 24)]
    public readonly string $name;

    #[ORM\Column]
    public readonly int $size;

    #[ORM\Column(name: 'sha256', length: 64)]
    public readonly string $sha256;

    #[ORM\Column]
    public readonly \DateTimeImmutable $updatedAt;
}

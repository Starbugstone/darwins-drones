<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

#[ORM\Entity]
class GarageChunk
{
    #[ORM\Id, ORM\ManyToOne, ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    public readonly GarageSave $save;

    #[ORM\Id, ORM\Column(type: 'smallint')]
    public readonly int $part;

    #[ORM\Column(type: 'blob', length: 16_777_215)]
    public readonly mixed $bytes;
}

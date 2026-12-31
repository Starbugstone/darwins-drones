<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Uid\Uuid;

/**
 * A sign-up that waits for its email address to be confirmed. Nobody can sign in with it.
 *
 * One address can have several, because anyone can type someone else's. Each keeps its own
 * password, so confirming one never lets in the person who made another.
 */
#[ORM\Entity]
#[ORM\Index(name: 'sign_up_email', columns: ['email'])]
#[ORM\Index(name: 'sign_up_created_at', columns: ['created_at'])]
class SignUp
{
    #[ORM\Id, ORM\Column(type: UuidType::NAME)]
    public readonly Uuid $id;

    #[ORM\Column(length: 180)]
    public readonly string $email;

    #[ORM\Column]
    public readonly \DateTimeImmutable $createdAt;

    public function __construct(
        string $email,
        /** Already hashed. */
        #[ORM\Column] public readonly string $password,
    ) {
        $this->id = Uuid::v4();
        $this->email = Player::normalizeEmail($email);
        $this->createdAt = new \DateTimeImmutable();
    }
}

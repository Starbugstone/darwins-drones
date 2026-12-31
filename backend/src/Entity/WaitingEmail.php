<?php

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Uid\Uuid;

/**
 * An email that still has to be sent. A request only adds it. Outbox sends it, and then it goes.
 *
 * It holds no text and no link, only what they are made from. An older release may find a kind here that it doesn't
 * know, and must leave it alone. So ask the database for the kinds that you can send.
 */
#[ORM\Entity]
#[ORM\Index(name: 'waiting_email_next_try_at', columns: ['next_try_at'])]
class WaitingEmail
{
    public const SIGN_UP = 'sign_up';
    public const NEW_PASSWORD = 'new_password';
    public const PASSWORD_CHANGED = 'password_changed';
    public const FOR_PLAYERS = [self::NEW_PASSWORD, self::PASSWORD_CHANGED];

    #[ORM\Id, ORM\Column(type: UuidType::NAME)]
    public readonly Uuid $id;

    #[ORM\Column]
    public readonly \DateTimeImmutable $createdAt;

    #[ORM\Column]
    public readonly \DateTimeImmutable $nextTryAt;

    /** How often the mail server refused it. So it certainly hasn't arrived. */
    #[ORM\Column(type: 'smallint', options: ['default' => 0])]
    public readonly int $refusals;

    /** How many tries had no known end, for example because the host stopped the job. Each of them may have arrived. */
    #[ORM\Column(type: 'smallint', options: ['default' => 0])]
    public readonly int $unfinished;

    public function __construct(
        /** One of the above. */
        #[ORM\Column(length: 20)] public readonly string $kind,
        #[ORM\Column(length: 180)] public readonly string $recipient,
        /** en or fr. */
        #[ORM\Column(length: 2)] public readonly string $lang,
        /** Only SIGN_UP has one. If it goes, its emails go too. */
        #[ORM\ManyToOne, ORM\JoinColumn(onDelete: 'CASCADE')] public readonly ?SignUp $signUp = null,
    ) {
        $this->id = Uuid::v4();
        $this->createdAt = $this->nextTryAt = new \DateTimeImmutable();
        $this->refusals = $this->unfinished = 0;
    }
}

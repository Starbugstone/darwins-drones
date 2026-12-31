<?php

namespace App\Entity;

use App\Account\Role;
use App\Repository\PlayerRepository;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Security\Core\User\PasswordAuthenticatedUserInterface;
use Symfony\Component\Security\Core\User\UserInterface;
use Symfony\Component\Uid\Uuid;

/** An account whose email address is confirmed. A new sign-up waits as a SignUp until then. */
#[ORM\Entity(repositoryClass: PlayerRepository::class)]
class Player implements UserInterface, PasswordAuthenticatedUserInterface
{
    #[ORM\Id, ORM\Column(type: UuidType::NAME)]
    private Uuid $id;

    #[ORM\Column(length: 180, unique: true)]
    private string $email;

    #[ORM\Column]
    private string $password;

    #[ORM\Column(length: 20, options: ['default' => 'player'])]
    private Role $role = Role::Player;

    /** An admin can see the cave, so the races have to know whether someone was one during the month. */
    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $roleChangedAt = null;

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    public function __construct(SignUp $signUp)
    {
        $this->id = Uuid::v4();
        $this->email = $signUp->email;
        $this->password = $signUp->password;
        $this->createdAt = new \DateTimeImmutable();
    }

    public static function normalizeEmail(string $email): string
    {
        return strtolower(trim($email));
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getUserIdentifier(): string
    {
        return $this->email;
    }

    public function getPassword(): string
    {
        return $this->password;
    }

    public function getRoles(): array
    {
        // An admin is a player with more rights.
        return Role::Admin === $this->role ? ['ROLE_PLAYER', 'ROLE_ADMIN'] : ['ROLE_PLAYER'];
    }

    /** Only app:player:role may call this, on the host. No request can change a role. */
    public function setRole(Role $role): void
    {
        if ($role !== $this->role) {
            $this->role = $role;
            $this->roleChangedAt = new \DateTimeImmutable();
        }
    }

    #[\Deprecated]
    public function eraseCredentials(): void
    {
    }

    /** Keeps the password hash out of the session. Symfony compares this checksum to detect a changed password. */
    public function __serialize(): array
    {
        $data = (array) $this;
        $data["\0".self::class."\0password"] = hash('crc32c', $this->password);

        return $data;
    }
}

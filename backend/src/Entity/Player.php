<?php

namespace App\Entity;

use App\Account\Role;
use App\Repository\PlayerRepository;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Security\Core\User\EquatableInterface;
use Symfony\Component\Security\Core\User\PasswordAuthenticatedUserInterface;
use Symfony\Component\Security\Core\User\UserInterface;
use Symfony\Component\Uid\Uuid;

/** An account whose email address is confirmed. A new sign-up waits as a SignUp until then. */
#[ORM\Entity(repositoryClass: PlayerRepository::class)]
class Player implements UserInterface, PasswordAuthenticatedUserInterface, EquatableInterface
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

    public function getRole(): Role
    {
        return $this->role;
    }

    public function getRoleChangedAt(): ?\DateTimeImmutable
    {
        return $this->roleChangedAt;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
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

    /**
     * What a session keeps. It can outlive a deleted account by some hours, so it holds neither the email address nor the
     * password hash. An earlier release that finds the empty address signs the player out.
     */
    public function __serialize(): array
    {
        $data = (array) $this;
        $data["\0".self::class."\0email"] = '';
        $data["\0".self::class."\0password"] = self::checksum($this->password);

        return $data;
    }

    /** Symfony asks the player from the session about the one in the database, for every request. If not, the session ends. */
    public function isEqualTo(UserInterface $user): bool
    {
        return $user instanceof self && $user->id->equals($this->id) && self::checksum($user->password) === $this->password && $user->getRoles() === $this->getRoles();
    }

    private static function checksum(#[\SensitiveParameter] string $hash): string
    {
        return hash('crc32c', $hash);
    }
}

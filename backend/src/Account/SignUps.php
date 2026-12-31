<?php

namespace App\Account;

use App\Entity\Player;
use App\Entity\SignUp;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\PasswordHasher\Hasher\PasswordHasherFactoryInterface;

final class SignUps
{
    private const KEPT_FOR = '1 day';

    public function __construct(
        private readonly EntityManagerInterface $entities,
        private readonly PasswordHasherFactoryInterface $hashers,
    ) {
    }

    /**
     * Never look up the address here. The same work for every address is what keeps the answer,
     * and the time it takes, from telling whether someone has an account.
     *
     * @param bool $keep false if this address has had too many. Everything else stays the same.
     */
    public function add(string $email, #[\SensitiveParameter] string $password, bool $keep = true): void
    {
        $this->entities->createQuery('DELETE FROM App\Entity\SignUp s WHERE s.createdAt < :oldest')
            ->execute(['oldest' => self::oldest()]);
        $signUp = new SignUp($email, $this->hashers->getPasswordHasher(Player::class)->hash($password));
        if ($keep) {
            $this->entities->persist($signUp);
            $this->entities->flush();
        }
    }

    /** Call this only for the sign-up whose own link was opened. The other ones for its address go. */
    public function confirm(SignUp $signUp): Player
    {
        // It may still be there, because old ones only go when the next one arrives.
        if ($signUp->createdAt < self::oldest()) {
            throw new \DomainException('This sign-up is too old. The player has to sign up again.');
        }

        return $this->entities->wrapInTransaction(function () use ($signUp): Player {
            $player = new Player($signUp);
            $this->entities->persist($player);
            $this->entities->createQuery('DELETE FROM App\Entity\SignUp s WHERE s.email = :email')->execute(['email' => $signUp->email]);

            return $player;
        });
    }

    private static function oldest(): \DateTimeImmutable
    {
        return new \DateTimeImmutable('-'.self::KEPT_FOR);
    }
}

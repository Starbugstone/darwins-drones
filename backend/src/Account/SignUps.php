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
     */
    public function add(string $email, #[\SensitiveParameter] string $password): void
    {
        $this->entities->createQuery('DELETE FROM App\Entity\SignUp s WHERE s.createdAt < :oldest')
            ->execute(['oldest' => new \DateTimeImmutable('-'.self::KEPT_FOR)]);
        $this->entities->persist(new SignUp($email, $this->hashers->getPasswordHasher(Player::class)->hash($password)));
        $this->entities->flush();
    }

    /** Call this only for the sign-up whose own link was opened. The other ones for its address go. */
    public function confirm(SignUp $signUp): Player
    {
        return $this->entities->wrapInTransaction(function () use ($signUp): Player {
            $player = new Player($signUp);
            $this->entities->persist($player);
            $this->entities->createQuery('DELETE FROM App\Entity\SignUp s WHERE s.email = :email')->execute(['email' => $signUp->email]);

            return $player;
        });
    }
}

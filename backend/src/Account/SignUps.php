<?php

namespace App\Account;

use App\Database\Deadlock;
use App\Entity\Player;
use App\Entity\SignUp;
use App\Entity\WaitingEmail;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\PasswordHasher\Hasher\PasswordHasherFactoryInterface;
use Symfony\Component\Uid\Uuid;

final class SignUps
{
    private const KEPT_FOR = '1 day';

    public function __construct(
        private readonly EntityManagerInterface $entities,
        private readonly PasswordHasherFactoryInterface $hashers,
    ) {
    }

    /**
     * Never look up the address here, and never send anything. The same work for every address is what keeps the
     * answer, and the time it takes, from telling whether someone has an account. Outbox looks it up later.
     *
     * @param bool $keep false if this address has had too many. The database does the same work then, down to the
     *                   write to the disk. A rollback would leave that out, and answer sooner.
     */
    public function add(string $email, #[\SensitiveParameter] string $password, string $lang, bool $keep = true): void
    {
        $signUp = new SignUp($email, $this->hashers->getPasswordHasher(Player::class)->hash($password));
        $this->entities->wrapInTransaction(function () use ($signUp, $lang, $keep): void {
            $this->entities->persist($signUp);
            $this->entities->persist(new WaitingEmail(WaitingEmail::SIGN_UP, $signUp->email, $lang, $signUp));
            $this->entities->flush();
            $keep || $this->entities->createQuery('DELETE FROM App\Entity\SignUp s WHERE s.id = :id')->setParameter('id', $signUp->id, UuidType::NAME)->execute();
        });
    }

    /**
     * Its emails go as well. One by one, because a DELETE for a range of times also locks what lies beside it. It would
     * wait for visitors who sign up at that moment, and they for it.
     */
    public function removeOld(): void
    {
        $old = $this->entities->createQuery('SELECT s.id FROM App\Entity\SignUp s WHERE s.createdAt < :oldest')->execute(['oldest' => self::oldest()]);
        foreach ($old as ['id' => $id]) {
            Deadlock::retry(fn () => $this->entities->createQuery('DELETE FROM App\Entity\SignUp s WHERE s.id = :id')->setParameter('id', $id, UuidType::NAME)->execute());
        }
    }

    /** Null if it was confirmed, or if it's too old. An old one may still be there, because only app:work removes it. */
    public function find(Uuid $id): ?SignUp
    {
        $signUp = $this->entities->find(SignUp::class, $id);

        return $signUp?->createdAt >= self::oldest() ? $signUp : null;
    }

    /** Call this only for the sign-up whose own link was opened. The other ones for its address go. */
    public function confirm(SignUp $signUp): Player
    {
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

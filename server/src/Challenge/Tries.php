<?php

namespace App\Challenge;

use App\Database\Deadlock;
use App\Entity\TriesOfADay;
use App\Http\Typed;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;

/**
 * The five tries of a day, from midnight to midnight UTC. They count for the mailbox and not for the account. Otherwise
 * someone could delete the account and sign up again, or sign up as pip+1@example.com, for five more looks at the cave.
 */
final class Tries
{
    private const A_DAY = 5;
    /** A brain that the engine doesn't take costs no try. The game never sends one, so this is enough. */
    private const REFUSED_A_DAY = 5;

    public function __construct(
        private readonly EntityManagerInterface $entities,
        #[Autowire('%kernel.secret%')] #[\SensitiveParameter] private readonly string $secret,
    ) {
    }

    /**
     * Uses one. Call this in the transaction that keeps the attempt. A second request for the same mailbox then waits
     * for the first, even if it comes from another account.
     *
     * @return bool false if none is left. Nothing has changed then.
     */
    public function take(Uuid $race, string $email, \DateTimeImmutable $now): bool
    {
        return 0 < $this->entities->getConnection()->executeStatement(<<<'SQL'
            INSERT INTO tries_of_a_day (whose, day, used, refused, unseen) VALUES (:whose, :day, 1, 0, 0)
            ON DUPLICATE KEY UPDATE used = used + IF(used + IF(unseen_until > :now, unseen, 0) < :most AND refused - IF(unseen_until > :now, unseen, 0) < :most_refused, 1, 0)
            SQL, ['whose' => $this->whose($race, $email, $now), 'day' => $now, 'now' => $now, 'most' => self::A_DAY, 'most_refused' => self::REFUSED_A_DAY], ['day' => Types::DATE_IMMUTABLE, 'now' => Types::DATETIME_IMMUTABLE]);
    }

    /** The engine didn't take the brain, so the player has this try again from that minute on. See State::seen(). */
    public function giveBack(Uuid $race, string $email, \DateTimeImmutable $sentAt, \DateTimeImmutable $shownAt, \DateTimeImmutable $now): void
    {
        // If an earlier one is still unseen, both wait for the later minute.
        $this->entities->getConnection()->executeStatement(
            'UPDATE tries_of_a_day SET used = used - 1, refused = refused + 1, unseen = IF(unseen_until > :now, unseen, 0) + 1, unseen_until = :shown_at WHERE whose = :whose AND used > 0',
            ['whose' => $this->whose($race, $email, $sentAt), 'shown_at' => $shownAt, 'now' => $now],
            ['shown_at' => Types::DATETIME_IMMUTABLE, 'now' => Types::DATETIME_IMMUTABLE],
        );
    }

    public function left(Uuid $race, string $email, \DateTimeImmutable $now): int
    {
        $row = $this->entities->createQuery('SELECT t.used, t.refused, t.unseen, t.unseenUntil FROM App\Entity\TriesOfADay t WHERE t.whose = :whose')
            ->setParameter('whose', $this->whose($race, $email, $now))->getOneOrNullResult();
        if (null === $row) {
            return self::A_DAY;
        }
        $unseen = $row['unseenUntil'] > $now ? $row['unseen'] : 0;

        return $row['refused'] - $unseen < self::REFUSED_A_DAY ? self::A_DAY - $row['used'] - $unseen : 0;
    }

    public function removeOld(\DateTimeImmutable $now): void
    {
        // One by one, for the same reason as in SignUps::removeOld().
        $old = $this->entities->createQuery('SELECT t.whose FROM App\Entity\TriesOfADay t WHERE t.day < :yesterday')
            ->setParameter('yesterday', $now->modify('-1 day'), Types::DATE_IMMUTABLE)->getSingleColumnResult();
        foreach ($old as $whose) {
            Deadlock::retry(fn () => $this->entities->createQuery('DELETE FROM App\Entity\TriesOfADay t WHERE t.whose = :whose')->execute(['whose' => $whose]));
        }
    }

    private function whose(Uuid $race, string $email, \DateTimeImmutable $day): string
    {
        return hash_hmac('sha256', "$race {$day->format('Y-m-d')} ".Typed::mailbox($email), $this->secret);
    }
}

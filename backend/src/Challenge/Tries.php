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
            INSERT INTO tries_of_a_day (whose, day, used, refused) VALUES (:whose, :day, 1, 0)
            ON DUPLICATE KEY UPDATE used = used + IF(used < :most AND refused < :most_refused, 1, 0)
            SQL, ['whose' => $this->whose($race, $email, $now), 'day' => $now, 'most' => self::A_DAY, 'most_refused' => self::REFUSED_A_DAY], ['day' => Types::DATE_IMMUTABLE]);
    }

    /** The engine didn't take the brain, so the player has this try again. */
    public function giveBack(Uuid $race, string $email, \DateTimeImmutable $sentAt): void
    {
        $this->entities->getConnection()->executeStatement(
            'UPDATE tries_of_a_day SET used = used - 1, refused = refused + 1 WHERE whose = :whose AND used > 0',
            ['whose' => $this->whose($race, $email, $sentAt)],
        );
    }

    /** @param bool $hidden whether the player may not know yet that the last brain was refused, so that its try has come back */
    public function left(Uuid $race, string $email, \DateTimeImmutable $now, bool $hidden = false): int
    {
        $row = $this->entities->createQuery('SELECT t.used, t.refused FROM App\Entity\TriesOfADay t WHERE t.whose = :whose')
            ->setParameter('whose', $this->whose($race, $email, $now))->getOneOrNullResult() ?? ['used' => 0, 'refused' => 0];
        // A refused one from before midnight isn't in today's row.
        $hidden = $hidden && 0 < $row['refused'] ? 1 : 0;

        return $row['refused'] - $hidden < self::REFUSED_A_DAY ? self::A_DAY - $row['used'] - $hidden : 0;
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

<?php

namespace App\Account;

use App\Database\Deadlock;
use App\Email\LinkToken;
use App\Entity\Player;
use App\Entity\WaitingEmail;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\PasswordHasher\Hasher\PasswordHasherFactoryInterface;
use Symfony\Component\Uid\Uuid;

/**
 * For players who have forgotten their password, or want another one. The first get a link by email.
 *
 * Nothing is kept about that link. It holds the player and the time of the request, signed together with the present
 * address and password. So it ends after an hour, and at once when one of the two changes. That is why it works only once.
 */
final class NewPasswords
{
    /** Seconds. */
    private const LINK_WORKS_FOR = 3600;
    private const WARNING_KEPT_FOR = '1 day';

    public function __construct(
        private readonly EntityManagerInterface $entities,
        private readonly PasswordHasherFactoryInterface $hashers,
        private readonly LinkToken $tokens,
    ) {
    }

    /**
     * Never look up the address here, for the reasons in SignUps::add(). Outbox looks it up later.
     *
     * @param bool $keep false if this address has had too many. The database does the same work then.
     */
    public function request(string $email, string $lang, bool $keep = true): void
    {
        $waiting = new WaitingEmail(WaitingEmail::NEW_PASSWORD, $email, $lang);
        $this->entities->wrapInTransaction(function () use ($waiting, $keep): void {
            $this->entities->persist($waiting);
            $this->entities->flush();
            $keep || $this->remove($waiting->id);
        });
    }

    /** The part of the link that may never get into a log. The same request always gives the same one. */
    public function token(Player $player, \DateTimeImmutable $requested): string
    {
        $time = $requested->getTimestamp();

        // The time has eight digits until the year 2106.
        return $this->tokens->make(LinkToken::NEW_PASSWORD, $player->getId(), self::state($player, $time)).dechex($time);
    }

    /** Null if the link is too old, was used, or isn't one of ours. */
    public function find(#[\SensitiveParameter] string $token): ?Player
    {
        if (!preg_match('/^([A-Za-z0-9_-]{43})([0-9a-f]{8})$/D', $token, $parts)) {
            return null;
        }
        [, $signed, $time] = [$parts[0], $parts[1], hexdec($parts[2])];
        $id = LinkToken::id($signed);
        $player = $id ? $this->entities->find(Player::class, $id) : null;

        return $player && $time >= time() - self::LINK_WORKS_FOR && $this->tokens->read(LinkToken::NEW_PASSWORD, $signed, self::state($player, $time)) ? $player : null;
    }

    /**
     * Ends every session of this player, because each request compares the password. Tells the mailbox.
     *
     * @return bool false if the password has changed since the player was read, for example with the same link
     */
    public function change(Player $player, #[\SensitiveParameter] string $password, string $lang): bool
    {
        $new = $this->hashers->getPasswordHasher(Player::class)->hash($password);
        $changed = $this->entities->wrapInTransaction(function () use ($player, $new, $lang): bool {
            $changed = $this->entities->createQuery('UPDATE App\Entity\Player p SET p.password = :new WHERE p.id = :id AND p.password = :old')
                ->setParameter('id', $player->getId(), UuidType::NAME)->setParameter('new', $new)->setParameter('old', $player->getPassword())->execute();
            if ($changed) {
                $this->entities->persist(new WaitingEmail(WaitingEmail::PASSWORD_CHANGED, $player->getUserIdentifier(), $lang));
            }

            return (bool) $changed;
        });
        if ($changed) {
            // The player has asked twice, and no longer needs the second link.
            $this->removeAll('WHERE e.kind = :kind AND e.recipient = :email', ['kind' => WaitingEmail::NEW_PASSWORD, 'email' => $player->getUserIdentifier()]);
        }

        return $changed;
    }

    /** Requests for an address without an account, which get no email, and emails that are too old to be of use. */
    public function removeUseless(): void
    {
        $this->removeAll('LEFT JOIN App\Entity\Player p WITH p.email = e.recipient WHERE e.kind = :kind AND (p.id IS NULL OR e.createdAt < :oldest)', ['kind' => WaitingEmail::NEW_PASSWORD, 'oldest' => new \DateTimeImmutable('-'.self::LINK_WORKS_FOR.' seconds')]);
        $this->removeAll('WHERE e.kind = :kind AND e.createdAt < :oldest', ['kind' => WaitingEmail::PASSWORD_CHANGED, 'oldest' => new \DateTimeImmutable('-'.self::WARNING_KEPT_FOR)]);
    }

    /**
     * One by one, for the same reason as in SignUps::removeOld().
     *
     * @param array<string, mixed> $values
     */
    private function removeAll(string $which, array $values): void
    {
        foreach ($this->entities->createQuery("SELECT e.id FROM App\Entity\WaitingEmail e $which")->execute($values) as ['id' => $id]) {
            Deadlock::retry(fn () => $this->remove($id));
        }
    }

    private function remove(Uuid $id): void
    {
        $this->entities->createQuery('DELETE FROM App\Entity\WaitingEmail e WHERE e.id = :id')->setParameter('id', $id, UuidType::NAME)->execute();
    }

    /** What must be the same when the link is opened. */
    private static function state(Player $player, int $time): string
    {
        return "$time:{$player->getUserIdentifier()}:{$player->getPassword()}";
    }
}

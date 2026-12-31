<?php

namespace App\Email;

use App\Account\NewPasswords;
use App\Database\Deadlock;
use App\Entity\Player;
use App\Entity\WaitingEmail;
use App\Http\LimitCounts;
use App\Http\NotCounted;
use App\MailAccount;
use App\MailConnection;
use App\Settings;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\DependencyInjection\Attribute\Target;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;
use Symfony\Component\Mime\Email;
use Symfony\Component\Mime\Exception\ExceptionInterface as UnusableAddress;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;

/**
 * Sends the emails that wait. Requests only add them, so the mail server can't keep a visitor waiting, and the time
 * that an answer takes tells nobody whether an address has an account.
 *
 * An exception of the mailer can quote an address, a link or the password. So none may leave this class.
 */
final class Outbox
{
    /**
     * Minutes until the next try after each refusal. The last one repeats. No refusal deletes an email, because none
     * proves that the address is wrong: the host may have stopped this account. The email goes with its sign-up.
     */
    private const WAIT = [1, 5, 30, 120];
    /** Minutes. It has to be longer than a run can take. */
    private const UNTIL_UNFINISHED = 10;
    /** One repeat, because it's better to send an email twice than never. After that, nobody gets it again. */
    private const UNFINISHED_AT_MOST = 2;
    /** Seconds after which a run starts no other email. A mail server that hangs costs ten of them for each turn, or a minute at the end of an email. */
    private const RUN = 30;
    /** After so many, the mail server may be taking none at all. This run tries no other, so that the others don't wait longer because of it. */
    private const REFUSED_IN_A_ROW = 5;
    private const BROKEN = 'The connection to the mail server broke while it took an email.';
    private const NO_CONNECTION = 'No email can leave. The mail server gives no answer, or it refuses the sign-in. "control server check" says which.';

    public function __construct(
        private readonly EntityManagerInterface $entities,
        private readonly MailAccount $account,
        private readonly Settings $settings,
        private readonly LinkToken $tokens,
        private readonly NewPasswords $newPasswords,
        #[Target('emails')] private readonly RateLimiterFactoryInterface $limit,
        private readonly LimitCounts $counts,
    ) {
    }

    /** @return ?string what keeps emails from leaving, or null. It holds no address, and no value of a setting. */
    public function sendWaiting(): ?string
    {
        // One by one, for the same reason as in SignUps::removeOld().
        array_map($this->remove(...), $this->entities->createQuery('SELECT e FROM App\Entity\WaitingEmail e WHERE e.unfinished >= :most AND e.nextTryAt <= :now')
            ->setParameters(['most' => self::UNFINISHED_AT_MOST, 'now' => self::in(0)])->getResult());
        // Players come first, so that no number of sign-ups can keep them waiting.
        $emails = [...$this->due(WaitingEmail::FOR_PLAYERS), ...$this->due([WaitingEmail::SIGN_UP])];
        if (!$emails) {
            return null;
        }
        if (!$this->counts->work()) {
            throw new NotCounted(); // An email counts only after it was sent. That would be too late to find out.
        }
        $connection = $this->account->connection();
        $limit = $this->limit->create();
        $end = time() + self::RUN;
        $refused = $senderFault = null;
        $taken = false; // whether the mail server has taken any recipient in this run
        // Neither the players nor the sign-ups may end the turn of the other.
        $inARow = ['players' => 0, 'sign-ups' => 0];
        $broken = [];
        foreach ($emails as $email) {
            if (time() >= $end) {
                break;
            }
            $whose = $email->signUp ? 'sign-ups' : 'players';
            if (isset($broken[$whose]) || $inARow[$whose] >= self::REFUSED_IN_A_ROW) {
                continue;
            }
            // The last fifth is for players. Many false sign-ups must not use it up.
            $rest = $limit->consume(0);
            if ($rest->getRemainingTokens() <= ($email->signUp ? intdiv($rest->getLimit(), 5) : 0)) {
                return 'The site has sent as many emails'.($email->signUp ? ' for sign-ups' : '').' as it may in an hour. The others wait. See EMAILS_PER_HOUR.';
            }
            try {
                $connection->start(); // It does nothing if the connection is still there.
            } catch (TransportExceptionInterface) {
                return self::NO_CONNECTION;
            }
            $player = $this->entities->getRepository(Player::class)->findOneBy(['email' => $email->recipient]);
            if (!$letter = $this->letter($email, $player)) {
                $this->remove($email);
                continue;
            }
            if (!$this->claim($email)) {
                continue; // Another run has it.
            }
            try {
                $connection->send($this->address($letter, $email)->from($this->account->sender()));
            } catch (UnusableAddress) {
                $this->remove($email);
                continue;
            } catch (TransportExceptionInterface $failure) {
                $step = $connection->step();
                $number = self::number($failure);
                if (null === $step || MailConnection::SENDER === $step) {
                    // The mail server doesn't know yet for whom this email is, so any other would have failed too.
                    $this->putBack($email);

                    return $step && $number ? self::noSender($number) : self::NO_CONNECTION;
                }
                $taken = $taken || MailConnection::RECIPIENT !== $step;
                if (!$number) {
                    // At the end, it may have arrived. So it counts, and the claim stays.
                    MailConnection::END === $step ? $limit->consume() : $this->tryLater($email);
                    $broken[$whose] = true;
                    continue;
                }
                $refused = $number;
                if (MailConnection::RECIPIENT !== $step) {
                    $inARow[$whose] = 0;
                    $this->tryLater($email);
                    continue;
                }
                // Maybe it means the sender. Then it's no fault of this email.
                try {
                    $senderFault ??= $this->senderFault($connection);
                } catch (TransportExceptionInterface) {
                    $this->tryLater($email);
                    $broken[$whose] = true;
                    continue;
                }
                $senderFault && !$taken ? $this->putBack($email, self::UNTIL_UNFINISHED) : $this->tryLater($email);
                ++$inARow[$whose];
                continue;
            }
            [$taken, $inARow[$whose]] = [true, 0];
            // The sign-up can never be confirmed, so it goes as well.
            $player && $email->signUp ? $this->change('DELETE App\Entity\SignUp s WHERE s.id = :id', ['id' => $email->signUp->id]) : $this->remove($email);
            // Only now. Otherwise a few addresses that don't exist could use up the hour for everybody. If it can't count
            // anymore, the run ends here, and nobody gets this email twice.
            $limit->consume();
        }
        $connection->stop();

        return match (true) {
            $senderFault && !$taken => self::noSender($senderFault),
            [] !== $broken => self::BROKEN,
            max($inARow) >= self::REFUSED_IN_A_ROW => 'The mail server refused '.self::REFUSED_IN_A_ROW." emails in a row, so the others wait. Its last error has the number $refused.",
            null !== $refused => "The mail server refused an email. Its error has the number $refused.",
            default => null,
        };
    }

    /**
     * @param list<string> $kinds
     *
     * @return list<WaitingEmail>
     */
    private function due(array $kinds): array
    {
        // The new ones come first. Otherwise a few addresses at which the connection breaks would end each turn of this
        // group before anyone else in it.
        // Among those with as many tries, the one that has been due for longest. So one that was put back can't stand in
        // front of the same others again.
        return $this->entities->createQuery('SELECT e, s, e.refusals + e.unfinished AS HIDDEN tries FROM App\Entity\WaitingEmail e LEFT JOIN e.signUp s WHERE e.kind IN (:kinds) AND e.unfinished < :most AND e.nextTryAt <= :now ORDER BY tries, e.nextTryAt')
            ->setMaxResults(100)->setParameters(['kinds' => $kinds, 'most' => self::UNFINISHED_AT_MOST, 'now' => self::in(0)])->getResult();
    }

    /** @return ?Email null if there is nothing to say, because the player is gone */
    private function letter(WaitingEmail $email, ?Player $player): ?Email
    {
        $site = $this->settings->address.'/';

        return match ($email->kind) {
            WaitingEmail::SIGN_UP => $player
                ? Letters::known($email->lang, $site)
                : Letters::confirm($email->lang, "$site#/confirm/".$this->tokens->make(LinkToken::CONFIRM, $email->signUp->id)),
            WaitingEmail::NEW_PASSWORD => $player ? Letters::newPassword($email->lang, "$site#/new-password/".$this->newPasswords->token($player, $email->createdAt)) : null,
            WaitingEmail::PASSWORD_CHANGED => $player ? Letters::passwordChanged($email->lang, $site) : null,
        };
    }

    /** @return ?int the mail server's own number, or null if the connection broke */
    private static function number(TransportExceptionInterface $failure): ?int
    {
        return $failure->getCode() >= 400 ? $failure->getCode() : null;
    }

    /** @return int the number of the error if the mail server takes no email from and to MAIL_FROM, or 0 if it does */
    private function senderFault(MailConnection $connection): int
    {
        try {
            $connection->trySender($this->account->sender()->getAddress());

            return 0;
        } catch (TransportExceptionInterface $failure) {
            // The question is still open there, and many mail servers would refuse the next email because of it.
            $connection->stop();

            return self::number($failure) ?? throw $failure;
        }
    }

    private static function noSender(int $number): string
    {
        return "No email can leave. The mail server takes none from MAIL_FROM. Its error has the number $number.";
    }

    private function address(Email $letter, WaitingEmail $email): Email
    {
        // The same ID each time, so that a mailbox can tell that a repeated email isn't a new one.
        $letter->getHeaders()->addIdHeader('Message-ID', $email->id->toRfc4122().'@'.parse_url($this->settings->address, \PHP_URL_HOST));

        return $letter->to($email->recipient);
    }

    /**
     * Before it's sent, so that no email goes out again and again if the server stops in between. Until something else
     * is known, this try counts as one without a known end.
     */
    private function claim(WaitingEmail $email): bool
    {
        return 1 === $this->change('UPDATE App\Entity\WaitingEmail e SET e.unfinished = e.unfinished + 1, e.nextTryAt = :later WHERE e.id = :id AND e.nextTryAt <= :now', [
            'id' => $email->id, 'later' => self::in(self::UNTIL_UNFINISHED), 'now' => self::in(0),
        ]);
    }

    /** As if this try had never been. It needs minutes to wait if others may leave although this one can't. */
    private function putBack(WaitingEmail $email, int $wait = 0): void
    {
        $this->change('UPDATE App\Entity\WaitingEmail e SET e.unfinished = e.unfinished - 1, e.nextTryAt = :next WHERE e.id = :id', ['id' => $email->id, 'next' => self::in($wait)]);
    }

    /** It certainly hasn't arrived. */
    private function tryLater(WaitingEmail $email): void
    {
        $this->change('UPDATE App\Entity\WaitingEmail e SET e.unfinished = e.unfinished - 1, e.refusals = e.refusals + 1, e.nextTryAt = :later WHERE e.id = :id', [
            'id' => $email->id, 'later' => self::in(self::WAIT[min($email->refusals, \count(self::WAIT) - 1)]),
        ]);
    }

    private function remove(WaitingEmail $email): void
    {
        $this->change('DELETE App\Entity\WaitingEmail e WHERE e.id = :id', ['id' => $email->id]);
    }

    /**
     * If this failed after an email has left, the player would get it twice. So a deadlock must not stop it.
     *
     * @param array<string, mixed> $values
     */
    private function change(string $statement, array $values): int
    {
        $query = $this->entities->createQuery($statement);
        foreach ($values as $name => $value) {
            $query->setParameter($name, $value, 'id' === $name ? UuidType::NAME : null);
        }

        return Deadlock::retry($query->execute(...));
    }

    private static function in(int $minutes): \DateTimeImmutable
    {
        return new \DateTimeImmutable("+$minutes minutes");
    }
}

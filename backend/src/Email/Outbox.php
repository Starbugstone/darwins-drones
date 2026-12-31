<?php

namespace App\Email;

use App\Database\Deadlock;
use App\Entity\Player;
use App\Entity\WaitingEmail;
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
    /** Minutes until the next try after each refusal. After one more, the server gives up. */
    private const WAIT = [1, 5, 30, 120];
    /** Minutes. It has to be longer than a run can take. */
    private const UNTIL_UNFINISHED = 10;
    /** One repeat, because it's better to send an email twice than never. After that, nobody gets it again. */
    private const UNFINISHED_AT_MOST = 2;
    /** Seconds after which a run starts no other email. */
    private const RUN = 30;
    private const BROKEN = 'The connection to the mail server broke while it took an email.';
    private const NO_CONNECTION = 'No email can leave. The mail server gives no answer, or it refuses the sign-in. app:check says which.';

    public function __construct(
        private readonly EntityManagerInterface $entities,
        private readonly MailAccount $account,
        private readonly Settings $settings,
        private readonly LinkToken $tokens,
        #[Target('emails')] private readonly RateLimiterFactoryInterface $limit,
    ) {
    }

    /** @return ?string what keeps emails from leaving, or null. It holds no address, and no value of a setting. */
    public function sendWaiting(): ?string
    {
        // One by one, for the same reason as in SignUps::removeOld().
        array_map($this->remove(...), $this->entities->createQuery('SELECT e FROM App\Entity\WaitingEmail e WHERE e.unfinished >= :most AND e.nextTryAt <= :now')
            ->setParameters(['most' => self::UNFINISHED_AT_MOST, 'now' => self::in(0)])->getResult());
        // The new ones come first. Otherwise a few addresses at which the connection breaks would hold up everybody.
        $emails = $this->entities->createQuery('SELECT e, s, e.refusals + e.unfinished AS HIDDEN tries FROM App\Entity\WaitingEmail e JOIN e.signUp s WHERE e.kind = :kind AND e.unfinished < :most AND e.nextTryAt <= :now ORDER BY tries, e.createdAt')
            ->setMaxResults(100)->setParameters(['kind' => WaitingEmail::SIGN_UP, 'most' => self::UNFINISHED_AT_MOST, 'now' => self::in(0)])->getResult();
        if (!$emails) {
            return null;
        }
        $connection = $this->account->connection();
        $limit = $this->limit->create();
        $end = time() + self::RUN;
        $refused = null;
        foreach ($emails as $email) {
            if (time() >= $end) {
                break;
            }
            // The last fifth is for players who already have an account. Many false sign-ups must not use it up.
            $rest = $limit->consume(0);
            if ($rest->getRemainingTokens() <= intdiv($rest->getLimit(), 5)) {
                return 'The site has sent as many emails for sign-ups as it may in an hour. The others wait. See EMAILS_PER_HOUR.';
            }
            try {
                $connection->start(); // It does nothing if the connection is still there.
            } catch (TransportExceptionInterface) {
                return self::NO_CONNECTION;
            }
            $known = (bool) $this->entities->getRepository(Player::class)->count(['email' => $email->recipient]);
            $letter = $known
                ? Letters::known($email->lang, $this->settings->address.'/')
                : Letters::confirm($email->lang, $this->settings->address.'/#/confirm/'.$this->tokens->make(LinkToken::CONFIRM, $email->signUp->id));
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
                if (MailConnection::RECIPIENT === $step && $number) {
                    // Maybe it means the sender. Then every other email would be refused too, and none may be deleted.
                    try {
                        $connection->trySender($this->account->sender()->getAddress());
                    } catch (TransportExceptionInterface $failure) {
                        $other = self::number($failure);
                        $other ? $this->putBack($email) : $this->tryLater($email);

                        return $other ? self::noSender($other) : self::BROKEN;
                    }
                }
                if (MailConnection::END === $step && !$number) {
                    $limit->consume(); // It may have arrived.

                    return self::BROKEN;
                }
                // From 500 on, the answer won't change. If it's about the content, that's the same in every email, so
                // it's no fault of this player.
                MailConnection::RECIPIENT === $step && $number >= 500 ? $this->remove($email) : $this->tryLater($email);
                if (!$number) {
                    return self::BROKEN;
                }
                $refused = $number;
                continue;
            }
            $limit->consume(); // Only now. Otherwise a few addresses that don't exist could use up the hour for everybody.
            // The sign-up can never be confirmed, so it goes as well.
            $known ? $this->change('DELETE App\Entity\SignUp s WHERE s.id = :id', ['id' => $email->signUp->id]) : $this->remove($email);
        }
        $connection->stop();

        return null === $refused ? null : "The mail server refused an email. Its error has the number $refused.";
    }

    /** @return ?int the mail server's own number, or null if the connection broke */
    private static function number(TransportExceptionInterface $failure): ?int
    {
        return $failure->getCode() >= 400 ? $failure->getCode() : null;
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

    /** As if this try had never been. */
    private function putBack(WaitingEmail $email): void
    {
        $this->change('UPDATE App\Entity\WaitingEmail e SET e.unfinished = e.unfinished - 1, e.nextTryAt = :now WHERE e.id = :id', ['id' => $email->id, 'now' => self::in(0)]);
    }

    /** It certainly hasn't arrived. */
    private function tryLater(WaitingEmail $email): void
    {
        $wait = self::WAIT[$email->refusals] ?? null;
        null === $wait ? $this->remove($email) : $this->change('UPDATE App\Entity\WaitingEmail e SET e.unfinished = e.unfinished - 1, e.refusals = e.refusals + 1, e.nextTryAt = :later WHERE e.id = :id', [
            'id' => $email->id, 'later' => self::in($wait),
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

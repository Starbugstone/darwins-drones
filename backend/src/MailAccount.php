<?php

namespace App;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Mailer\Exception\TransportException;
use Symfony\Component\Mailer\Transport\Smtp\EsmtpTransport;
use Symfony\Component\Mailer\Transport\Smtp\Stream\SocketStream;
use Symfony\Component\Mime\Address;

/** The account that sends the server's emails. Only app:work sends any. app:check just signs in. */
final class MailAccount
{
    /** The code of the exception if the mail server offers no sign-in. The codes of a mail server have three digits. */
    public const OFFERS_NO_SIGN_IN = 1;

    public function __construct(
        #[Autowire(env: 'MAIL_FROM')] private readonly string $from,
        #[Autowire(env: 'MAIL_HOST')] private readonly string $host,
        #[Autowire(env: 'MAIL_PORT')] private readonly string $port,
        #[Autowire(env: 'MAIL_USER')] #[\SensitiveParameter] private readonly string $user,
        #[Autowire(env: 'MAIL_PASSWORD')] #[\SensitiveParameter] private readonly string $password,
    ) {
    }

    public function sender(): Address
    {
        return new Address($this->from, "Darwin's Drones");
    }

    public function connection(): EsmtpTransport
    {
        // Seconds to wait for each answer.
        $connection = new class($this->host, (int) $this->port, stream: (new SocketStream())->setTimeout(10)) extends EsmtpTransport {
            /** Symfony would go on without the password, and send emails that way. */
            public function start(): void
            {
                parent::start();
                if (!isset($this->getCapabilities()['AUTH'])) {
                    $this->stop();
                    throw new TransportException('The mail server offers no sign-in.', MailAccount::OFFERS_NO_SIGN_IN);
                }
            }
        };

        return $connection
            ->setRequireTls(true) // Never send the password without encryption.
            ->setUsername($this->user)
            ->setPassword($this->password);
    }
}

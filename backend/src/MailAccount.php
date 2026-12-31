<?php

namespace App;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Mailer\Transport\Smtp\EsmtpTransport;
use Symfony\Component\Mailer\Transport\Smtp\Stream\SocketStream;

/** The account that will send the server's emails. So far only app:check uses it, to try the sign-in. */
final class MailAccount
{
    public function __construct(
        #[Autowire(env: 'MAIL_HOST')] private readonly string $host,
        #[Autowire(env: 'MAIL_PORT')] private readonly string $port,
        #[Autowire(env: 'MAIL_USER')] #[\SensitiveParameter] private readonly string $user,
        #[Autowire(env: 'MAIL_PASSWORD')] #[\SensitiveParameter] private readonly string $password,
    ) {
    }

    public function connection(): EsmtpTransport
    {
        return (new EsmtpTransport($this->host, (int) $this->port, stream: (new SocketStream())->setTimeout(10)))
            ->setRequireTls(true) // Never send the password without encryption.
            ->setUsername($this->user)
            ->setPassword($this->password);
    }
}

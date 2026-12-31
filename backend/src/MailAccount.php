<?php

namespace App;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Mailer\Transport\Smtp\Stream\SocketStream;
use Symfony\Component\Mime\Address;

/** The account that sends the server's emails. Only app:work sends any. app:check just signs in. */
final class MailAccount
{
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

    public function connection(): MailConnection
    {
        // Seconds to wait for each answer.
        return (new MailConnection($this->host, (int) $this->port, stream: (new SocketStream())->setTimeout(10)))
            ->setRequireTls(true) // Never send the password without encryption.
            ->setUsername($this->user)
            ->setPassword($this->password);
    }
}

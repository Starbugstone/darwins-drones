<?php

namespace App;

use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\Exception\TransportException;
use Symfony\Component\Mailer\SentMessage;
use Symfony\Component\Mailer\Transport\Smtp\EsmtpTransport;
use Symfony\Component\Mailer\Transport\Smtp\Stream\SocketStream;
use Symfony\Component\Mime\RawMessage;

/** Symfony's connection to a mail server, which also knows how far the last email got. */
final class MailConnection extends EsmtpTransport
{
    /** The code of the exception if the mail server offers no sign-in. The codes of a mail server have three digits. */
    public const OFFERS_NO_SIGN_IN = 1;

    /** What the mail server was asked last: MAIL names the sender, RCPT the recipient, and DATA asks for leave to go on. */
    public const SENDER = 'MAIL';
    public const RECIPIENT = 'RCPT';
    public const CONTENT = 'DATA';
    /** A line with only a dot ends an email. Before that, no mail server delivers it. */
    public const END = '.';

    /** Seconds to wait for each answer. */
    private const WAIT = 10;
    /** After the end, the mail server may look for viruses and spam. If this gave up too early, the email would leave twice. */
    private const WAIT_AT_END = 60;
    /** Symfony says goodbye before it closes a connection. A mail server that hangs doesn't answer that either, and nobody needs the answer. */
    private const WAIT_AT_GOODBYE = 1;

    private ?string $step = null;

    public function __construct(string $host, int $port)
    {
        parent::__construct($host, $port, stream: (new SocketStream())->setTimeout(self::WAIT));
    }

    /** @return ?string one of the above, or null if nothing has been said about this email */
    public function step(): ?string
    {
        return $this->step;
    }

    /** Symfony would go on without the password, and send emails that way. */
    public function start(): void
    {
        parent::start();
        if (!isset($this->getCapabilities()['AUTH'])) {
            $this->stop();
            throw new TransportException('The mail server offers no sign-in.', self::OFFERS_NO_SIGN_IN);
        }
    }

    /**
     * Asks whether the mail server takes emails from this address, and sends none. Many mail servers look at the sender
     * only once they know a recipient. This address is the one recipient that has to exist.
     */
    public function trySender(string $address): void
    {
        $this->start(); // It does nothing if the connection is still there.
        $this->executeCommand("MAIL FROM:<$address>\r\n", [250]);
        $this->executeCommand("RCPT TO:<$address>\r\n", [250, 251, 252]);
        $this->executeCommand("RSET\r\n", [250]);
    }

    public function send(RawMessage $message, ?Envelope $envelope = null): ?SentMessage
    {
        $this->step = null;

        return parent::send($message, $envelope);
    }

    /** Every command goes through here. After a failure, Symfony sends one or two more, which say nothing about the email. */
    public function executeCommand(string $command, array $codes): string
    {
        $word = explode(' ', trim($command), 2)[0];
        if (\in_array($word, [self::SENDER, self::RECIPIENT, self::CONTENT, self::END], true)) {
            $this->step = $word;
        }
        $wait = [self::END => self::WAIT_AT_END, 'QUIT' => self::WAIT_AT_GOODBYE][$word] ?? null;
        if (!$wait) {
            return parent::executeCommand($command, $codes);
        }
        // Symfony sets the time only when it connects, and keeps the socket to itself.
        $socket = (fn () => $this->stream)->call($this->getStream());
        stream_set_timeout($socket, $wait);
        try {
            return parent::executeCommand($command, $codes);
        } finally {
            stream_set_timeout($socket, self::WAIT);
        }
    }
}

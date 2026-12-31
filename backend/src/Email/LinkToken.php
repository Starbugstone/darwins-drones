<?php

namespace App\Email;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;

/**
 * The secret part of a link in an email: an ID and a signature made with APP_SECRET. The server keeps only the ID, so
 * nobody can make a link from what is in the database.
 */
final class LinkToken
{
    public const CONFIRM = 'confirm';
    public const NEW_PASSWORD = 'new-password';
    /** Half of a SHA-256. With the ID, that gives 43 characters, and the last one is always a letter or a digit. Some mail programs leave out a dash at the end of a link. */
    private const SIGNATURE = 16;

    public function __construct(#[Autowire('%kernel.secret%')] #[\SensitiveParameter] private readonly string $secret)
    {
    }

    /**
     * @param string $purpose what the link is for, so that it can't be used for anything else
     * @param string $state   what has to stay the same until the link is opened. The token doesn't show it.
     */
    public function make(string $purpose, Uuid $id, #[\SensitiveParameter] string $state = ''): string
    {
        return $this->sign($purpose, $id->toBinary(), $state);
    }

    /** The ID, or null if this server didn't make the token for this purpose and state. */
    public function read(string $purpose, #[\SensitiveParameter] string $token, #[\SensitiveParameter] string $state = ''): ?Uuid
    {
        $id = self::id($token);

        return $id && hash_equals($this->sign($purpose, $id->toBinary(), $state), $token) ? $id : null;
    }

    /** Anyone can write any ID. Use this only to look up the state, then call read(). */
    public static function id(#[\SensitiveParameter] string $token): ?Uuid
    {
        $id = substr((string) base64_decode(strtr($token, '-_', '+/'), true), 0, 16);

        return 16 === \strlen($id) ? Uuid::fromBinary($id) : null;
    }

    private function sign(string $purpose, string $id, string $state): string
    {
        $signature = substr(hash_hmac('sha256', "link:$purpose:$id$state", $this->secret, true), 0, self::SIGNATURE);

        return rtrim(strtr(base64_encode($id.$signature), '+/', '-_'), '=');
    }
}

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
    /** Half of a SHA-256. With the ID, that gives 43 characters, and the last one is always a letter or a digit. Some mail programs leave out a dash at the end of a link. */
    private const SIGNATURE = 16;

    public function __construct(#[Autowire('%kernel.secret%')] #[\SensitiveParameter] private readonly string $secret)
    {
    }

    /** @param string $purpose what the link is for, so that it can't be used for anything else */
    public function make(string $purpose, Uuid $id): string
    {
        return $this->sign($purpose, $id->toBinary());
    }

    /** The ID, or null if this server didn't make the token for this purpose. */
    public function read(string $purpose, #[\SensitiveParameter] string $token): ?Uuid
    {
        $id = substr((string) base64_decode(strtr($token, '-_', '+/'), true), 0, 16);

        return 16 === \strlen($id) && hash_equals($this->sign($purpose, $id), $token) ? Uuid::fromBinary($id) : null;
    }

    private function sign(string $purpose, string $id): string
    {
        $signature = substr(hash_hmac('sha256', "link:$purpose:$id", $this->secret, true), 0, self::SIGNATURE);

        return rtrim(strtr(base64_encode($id.$signature), '+/', '-_'), '=');
    }
}

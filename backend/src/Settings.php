<?php

namespace App;

use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** The settings that a host keeps in .env.local. .env.example explains each one. */
final class Settings
{
    /** Part of every value in .env.example that a host must replace. */
    private const EXAMPLE = 'change-me';

    /**
     * @param array<string, string> $always
     * @param array<string, string> $withAccounts Accounts need email, because an address must be confirmed.
     */
    public function __construct(
        #[Autowire(env: 'bool:ACCOUNTS_ENABLED')] public readonly bool $accountsEnabled,
        #[Autowire([
            'APP_SECRET' => '%env(APP_SECRET)%',
            'DATABASE_HOST' => '%env(DATABASE_HOST)%',
            'DATABASE_NAME' => '%env(DATABASE_NAME)%',
            'DATABASE_USER' => '%env(DATABASE_USER)%',
            'DATABASE_PASSWORD' => '%env(DATABASE_PASSWORD)%',
        ])] #[\SensitiveParameter] private readonly array $always,
        #[Autowire([
            'MAIL_FROM' => '%env(MAIL_FROM)%',
            'MAIL_HOST' => '%env(MAIL_HOST)%',
            'MAIL_PORT' => '%env(MAIL_PORT)%',
            'MAIL_USER' => '%env(MAIL_USER)%',
            'MAIL_PASSWORD' => '%env(MAIL_PASSWORD)%',
        ])] #[\SensitiveParameter] private readonly array $withAccounts,
    ) {
    }

    /** @return list<string> what to fix. It names each setting and never repeats its value. */
    public function faults(): array
    {
        $faults = [];
        foreach ($this->always + ($this->accountsEnabled ? $this->withAccounts : []) as $name => $value) {
            if ('' === trim($value)) {
                $faults[] = "$name is missing.";
            } elseif (str_contains($value, self::EXAMPLE)) {
                $faults[] = "$name still has its example value.";
            } elseif ('APP_SECRET' === $name && \strlen($value) < 32) {
                $faults[] = "$name is too short. Use at least 32 characters.";
            }
        }

        return $faults;
    }
}

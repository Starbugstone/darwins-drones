<?php

namespace App;

use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** The settings that a host keeps in .env.local. .env.example explains each one. */
final class Settings
{
    /** Part of every value in .env.example that a host must replace. */
    private const EXAMPLE = 'change-me';
    private const RULES = [
        'APP_SECRET' => ['/^\S{32,}$/D', 'needs at least 32 characters and no spaces.'],
        'MAIL_FROM' => ['/^[^\s@]+@[^\s@]+$/D', 'must be an email address.'],
        'MAIL_PORT' => ['/^[1-9][0-9]{1,4}$/D', 'must be a number, such as 465.'],
    ];

    public readonly bool $accountsEnabled;

    /**
     * @param array<string, string> $always
     * @param array<string, string> $withAccounts Accounts need email, because an address must be confirmed.
     */
    public function __construct(
        #[Autowire('%kernel.environment%')] private readonly string $environment,
        #[Autowire('%kernel.debug%')] private readonly bool $debug,
        #[Autowire(env: 'ACCOUNTS_ENABLED')] private readonly string $accounts,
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
        $this->accountsEnabled = '1' === $accounts;
    }

    /** @return list<string> what to fix. It names each setting and never repeats its value. */
    public function faults(): array
    {
        $faults = [];
        if ('prod' !== $this->environment || $this->debug) {
            $faults[] = 'APP_ENV must be prod, and APP_DEBUG must not be there.';
        }
        if (!\in_array($this->accounts, ['0', '1'], true)) {
            $faults[] = 'ACCOUNTS_ENABLED must be 0 or 1.';
        }

        return [...$faults, ...self::check($this->always), ...($this->accountsEnabled ? $this->mailFaults() : [])];
    }

    /** @return list<string> what to fix before accounts can open */
    public function mailFaults(): array
    {
        return self::check($this->withAccounts);
    }

    /**
     * @param array<string, string> $settings
     *
     * @return list<string>
     */
    private static function check(#[\SensitiveParameter] array $settings): array
    {
        $faults = [];
        foreach ($settings as $name => $value) {
            if ('' === trim($value)) {
                $faults[] = "$name is missing.";
            } elseif (str_contains($value, self::EXAMPLE)) {
                $faults[] = "$name still has its example value.";
            } elseif (!preg_match((self::RULES[$name] ?? ['//'])[0], $value)) {
                $faults[] = "$name ".self::RULES[$name][1];
            }
        }

        return $faults;
    }
}

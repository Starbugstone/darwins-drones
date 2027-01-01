<?php

namespace App;

use App\Entity\Player;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** The settings that a host keeps in .env.local. .env.example explains each one. */
final class Settings
{
    /** Part of every value in .env.example that a host must replace. */
    private const EXAMPLE = 'change-me';
    private const RULES = [
        'APP_SECRET' => ['/^\S{32,}$/D', 'needs at least 32 characters and no spaces.'],
        'MAIL_FROM' => ['/^[\w+-]+(?:\.[\w+-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9]+$/Di', 'must be an email address.'],
        'MAIL_PORT' => ['/^[1-9][0-9]{1,4}$/D', 'must be a number, such as 465.'],
        'EMAILS_PER_HOUR' => ['/^[1-9][0-9]{0,4}$/D', 'must be a number, such as 50.'],
        'SITE_URL' => ['~^(?:https://[a-z0-9.-]+|http://localhost)(?::[0-9]+)?$~D', 'must be the address of this site, such as https://drones.example.com, with nothing after it.'],
    ];

    public readonly bool $accountsEnabled;
    /** Entries for the monthly challenge need an account too. */
    public readonly bool $challengeEnabled;
    /** An admin can see the cave, so this is only for the owner's tests on preprod. */
    public readonly bool $adminCanCompete;
    /** Where the links in emails lead. Never take the host name of a request for that: its sender chooses it. */
    public readonly string $address;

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
            'EMAILS_PER_HOUR' => '%env(EMAILS_PER_HOUR)%',
            'SITE_URL' => '%env(SITE_URL)%',
        ])] #[\SensitiveParameter] private readonly array $withAccounts,
        Site $site,
        #[Autowire(env: 'CHALLENGE_ENABLED')] private readonly string $challenge = '0',
        #[Autowire(env: 'ADMIN_CAN_COMPETE')] private readonly string $admin = '0',
        #[Autowire(env: 'ACCOUNT_TEST_EMAIL')] #[\SensitiveParameter] private readonly string $testEmail = '',
    ) {
        $this->accountsEnabled = '1' === $accounts;
        $this->challengeEnabled = $this->accountsEnabled && '1' === $challenge;
        $this->adminCanCompete = '1' === $admin;
        // The folder decides, if it's a known one. A line copied from the other site can't send players there.
        $this->address = $site->address ?? $withAccounts['SITE_URL'];
    }

    /** Use the exact mailbox, without collapsing aliases. A typo cannot open registration to everyone. */
    public function acceptsRegistration(string $email): bool
    {
        return '' === $this->testEmail || Player::normalizeEmail($this->testEmail) === Player::normalizeEmail($email);
    }

    /** @return list<string> what to fix. It names each setting and never repeats its value. */
    public function faults(): array
    {
        $faults = [];
        if ('prod' !== $this->environment || $this->debug) {
            $faults[] = 'APP_ENV must be prod, and APP_DEBUG must not be there.';
        }
        foreach (['ACCOUNTS_ENABLED' => $this->accounts, 'CHALLENGE_ENABLED' => $this->challenge, 'ADMIN_CAN_COMPETE' => $this->admin] as $name => $value) {
            if (!\in_array($value, ['0', '1'], true)) {
                $faults[] = "$name must be 0 or 1.";
            }
        }

        return [...$faults, ...self::check($this->always), ...($this->accountsEnabled ? $this->mailFaults() : [])];
    }

    /** @return list<string> what to fix before accounts can open */
    public function mailFaults(): array
    {
        $given = $this->withAccounts['SITE_URL'];

        return [
            ...self::check(array_replace($this->withAccounts, ['SITE_URL' => $this->address])),
            ...'' !== $given && $given !== $this->address ? ["SITE_URL isn't the address of this site, $this->address. Remove that line."] : [],
        ];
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

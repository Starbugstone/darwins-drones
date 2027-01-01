<?php

namespace App\Tests;

use App\Settings;
use App\SettingsFile;
use App\Site;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Dotenv\Dotenv;

final class SettingsTest extends TestCase
{
    /** Read by Symfony before it builds the server, so it isn't in the compiled one. */
    private const EARLY = ['APP_ENV'];
    private const DATABASE = ['DATABASE_HOST' => 'localhost', 'DATABASE_NAME' => 'n', 'DATABASE_USER' => 'u', 'DATABASE_PASSWORD' => 'p'];
    private const MAIL = ['MAIL_FROM' => 'a@example.test', 'MAIL_HOST' => 'h', 'MAIL_PORT' => '465', 'MAIL_USER' => 'u', 'MAIL_PASSWORD' => 'p', 'EMAILS_PER_HOUR' => '50', 'SITE_URL' => 'https://drones.example.test'];

    public function testTheExampleListsExactlyTheSettingsThatTheServerReads(): void
    {
        $compiled = '';
        foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(__DIR__.'/../var/cache/prod', \FilesystemIterator::SKIP_DOTS)) as $file) {
            $compiled .= 'php' === $file->getExtension() ? file_get_contents($file->getPathname()) : '';
        }
        preg_match_all("/getEnv\\('(?:\\w+:)*:?(\\w+)'\\)/", $compiled, $found);
        // Symfony's own options for a server behind a proxy. This one leaves them out.
        $read = array_filter(array_unique($found[1]), static fn (string $name) => !str_starts_with($name, 'SYMFONY_'));
        self::assertContains('DATABASE_PASSWORD', $read);

        $names = array_keys(self::example());
        self::assertEqualsCanonicalizing([...$read, ...self::EARLY], $names, 'Compare .env.example with the settings in config/ and src/.');
        self::assertEqualsCanonicalizing($names, array_keys((new Dotenv())->parse(file_get_contents(__DIR__.'/../.env'))), 'Give each setting a safe default in .env.');
    }

    /** The test above only sees what Symfony hands to the server. */
    public function testTheCodeReadsNoSettingByItself(): void
    {
        foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(__DIR__.'/../src', \FilesystemIterator::SKIP_DOTS)) as $file) {
            self::assertDoesNotMatchRegularExpression('/\bgetenv\(|\$_(?:ENV|SERVER)\b/i', file_get_contents($file->getPathname()), $file->getFilename());
        }
    }

    public function testEveryExampleValueThatMustChangeIsRefusedByName(): void
    {
        $example = self::example();
        $must = array_keys(array_filter($example, static fn (string $value) => str_contains($value, 'change-me')));
        self::assertSame(['APP_SECRET', 'DATABASE_NAME', 'DATABASE_USER', 'DATABASE_PASSWORD', 'MAIL_FROM', 'MAIL_HOST', 'MAIL_USER', 'MAIL_PASSWORD'], $must);
        self::assertSame(['0', '0', '0'], [$example['ACCOUNTS_ENABLED'], $example['CHALLENGE_ENABLED'], $example['ADMIN_CAN_COMPETE']]);

        // Accounts are off in the example, so its mail settings can wait.
        [$exit, $text] = self::migrate($example);
        self::assertSame(1, $exit);
        self::assertSame(['APP_SECRET', 'DATABASE_NAME', 'DATABASE_USER', 'DATABASE_PASSWORD'], self::named($text));
        [$exit, $text] = self::migrate(['ACCOUNTS_ENABLED' => '1'] + $example);
        self::assertSame(1, $exit);
        self::assertSame($must, self::named($text));
        self::assertStringNotContainsString('change-me', $text);
    }

    public function testAReleaseWithGoodSettingsCanStart(): void
    {
        self::assertSame(0, self::migrate([])[0]);
        self::assertSame(0, self::migrate(['ACCOUNTS_ENABLED' => '0', 'MAIL_HOST' => '', 'MAIL_PASSWORD' => ''])[0], 'Closed accounts need no mail.');
    }

    public function testAFaultNamesTheSettingAndNeverItsValue(): void
    {
        $secret = bin2hex(random_bytes(16));
        $always = ['APP_SECRET' => $secret] + self::DATABASE;
        self::assertSame([], (new Settings('prod', false, '1', $always, self::MAIL, new Site('/app')))->faults());
        self::assertSame(
            ['APP_SECRET needs at least 32 characters and no spaces.', 'DATABASE_NAME is missing.', 'MAIL_FROM must be an email address.', 'MAIL_PORT must be a number, such as 465.'],
            (new Settings('prod', false, '1', ['APP_SECRET' => substr($secret, 1), 'DATABASE_NAME' => ' '] + $always, ['MAIL_FROM' => 'pip', 'MAIL_PORT' => 'smtp'] + self::MAIL, new Site('/app')))->faults(),
        );
        self::assertSame(['APP_SECRET needs at least 32 characters and no spaces.'], (new Settings('prod', false, '0', ['APP_SECRET' => str_pad('a', 32)] + $always, self::MAIL, new Site('/app')))->faults());
        self::assertSame(['APP_ENV must be prod, and APP_DEBUG must not be there.'], (new Settings('prod', true, '0', $always, self::MAIL, new Site('/app')))->faults());
        self::assertSame(['APP_ENV must be prod, and APP_DEBUG must not be there.'], (new Settings('dev', false, '0', $always, self::MAIL, new Site('/app')))->faults());
    }

    /** The owner's file from 31 December 2026 has neither the address nor the limit. It must still be enough. */
    #[TestWith(['darwins-drones-preprod', '', 'https://preprod.darwins-drones.starbugstone.com', []])]
    #[TestWith(['darwins-drones-preprod', 'https://darwins-drones.starbugstone.com', 'https://preprod.darwins-drones.starbugstone.com', ["SITE_URL isn't the address of this site, https://preprod.darwins-drones.starbugstone.com. Remove that line."]])]
    #[TestWith(['darwins-drones-production', 'https://darwins-drones.starbugstone.com', 'https://darwins-drones.starbugstone.com', []])]
    #[TestWith(['another', '', '', ['SITE_URL is missing.']])]
    #[TestWith(['another', 'https://drones.example.test:8443', 'https://drones.example.test:8443', []])]
    #[TestWith(['another', 'http://localhost:8787', 'http://localhost:8787', []])]
    #[TestWith(['another', 'http://drones.example.test', null])]
    #[TestWith(['another', 'https://drones.example.test/', null])]
    #[TestWith(['another', 'https://pip@drones.example.test', null])]
    #[TestWith(['another', 'drones.example.test', null])]
    public function testTheLinksInEmailsLeadToThisSite(string $folder, string $given, ?string $address, ?array $faults = null): void
    {
        $settings = new Settings('prod', false, '1', ['APP_SECRET' => bin2hex(random_bytes(16))] + self::DATABASE, ['SITE_URL' => $given] + self::MAIL, new Site("/home/someone/apps/$folder/releases/one"));
        self::assertSame($faults ?? ['SITE_URL must be the address of this site, such as https://drones.example.com, with nothing after it.'], $settings->faults());
        self::assertSame($address ?? $given, $settings->address);
    }

    public function testThePrivateTestOnlyAcceptsTheConfiguredAddress(): void
    {
        $site = new Site('/home/test/apps/darwins-drones-preprod/releases/one');
        $settings = static fn (string $address) => new Settings('prod', false, '1', [], [], $site, testEmail: $address);
        self::assertTrue($settings('Pilot@example.test')->acceptsRegistration('pilot@example.test'));
        self::assertFalse($settings('Pilot@example.test')->acceptsRegistration('pilot+1@example.test'));
        self::assertFalse($settings('Pilot@example.test')->acceptsRegistration('other@example.test'));
        self::assertFalse($settings(' ')->acceptsRegistration('other@example.test'));
        self::assertTrue($settings('')->acceptsRegistration('other@example.test'));
    }

    public function testTheLimitOfEmailsIsANumber(): void
    {
        foreach (['', '0', '-1', '50.5', 'many', '100000'] as $value) {
            $faults = (new Settings('prod', false, '1', ['APP_SECRET' => bin2hex(random_bytes(16))] + self::DATABASE, ['EMAILS_PER_HOUR' => $value] + self::MAIL, new Site('/app')))->faults();
            self::assertSame([('' === $value ? 'EMAILS_PER_HOUR is missing.' : 'EMAILS_PER_HOUR must be a number, such as 50.')], $faults, $value);
        }
    }

    /** Anything else is a mistake, and guessing what it means could open accounts or keep them shut without a word. */
    #[TestWith(['true'])]
    #[TestWith(['yes'])]
    #[TestWith(['2'])]
    #[TestWith(['-1'])]
    #[TestWith(['O'])]
    #[TestWith([''])]
    public function testOnlyZeroAndOneSayWhatIsOpen(string $value): void
    {
        $always = ['APP_SECRET' => bin2hex(random_bytes(16))] + self::DATABASE;
        $settings = new Settings('prod', false, $value, $always, self::MAIL, new Site('/app'), '1');
        self::assertSame([false, false], [$settings->accountsEnabled, $settings->challengeEnabled]);
        self::assertSame(['ACCOUNTS_ENABLED must be 0 or 1.'], $settings->faults());
        $settings = new Settings('prod', false, '1', $always, self::MAIL, new Site('/app'), $value);
        self::assertSame([true, false], [$settings->accountsEnabled, $settings->challengeEnabled]);
        self::assertSame(['CHALLENGE_ENABLED must be 0 or 1.'], $settings->faults());
        $settings = new Settings('prod', false, '1', $always, self::MAIL, new Site('/app'), '1', $value);
        self::assertSame([true, false], [$settings->challengeEnabled, $settings->adminCanCompete]);
        self::assertSame(['ADMIN_CAN_COMPETE must be 0 or 1.'], $settings->faults());
    }

    public function testTheFilesOfThisRepositoryHoldNoTypingMistake(): void
    {
        self::assertNull(SettingsFile::mistake(__DIR__.'/../.env.example'));
        self::assertNull(SettingsFile::mistake(__DIR__.'/../.env'));
        self::assertNull(SettingsFile::mistake(__DIR__.'/../.env.local'), "A developer's computer has none.");
    }

    #[TestWith(['NAME=marmalade jam'])]
    #[TestWith(["NAME= 'marmalade'"])]
    #[TestWith(["NAME ='marmalade'"])]
    #[TestWith(["THE NAME='marmalade'"])]
    #[TestWith(["NAME='marmalade'jam'"])]
    #[TestWith(["NAME='marmalade'\u{A0}"])]
    #[TestWith(["NAME='marmalade"])]
    #[TestWith(["NAME=marmalade'"])]
    #[TestWith(['marmalade'])]
    #[TestWith(['NAME="marmalade$1"'])]
    #[TestWith(['NAME=${marmalade'])]
    #[TestWith(['NAME=${marmalade:?jam}'])]
    #[TestWith(['NAME=$(marmalade)'])]
    #[TestWith(["\u{FEFF}NAME='marmalade'", 'byte order mark'])]
    public function testATypingMistakeIsRefusedByItsLine(string $line, string $hint = 'two single quotes'): void
    {
        $file = tempnam(sys_get_temp_dir(), 'settings');
        file_put_contents($file, "$line\nMAIL_HOST='h'\n");
        $mistake = SettingsFile::mistake($file);
        file_put_contents($file, "# Pip's settings\r\n\r\nPORT=465\r\nMAIL_HOST='h' # the host\r\n$line\r\n");
        $later = SettingsFile::mistake($file);
        unlink($file);
        self::assertStringStartsWith('Line 1 of settings', $mistake);
        self::assertStringContainsString($hint, $mistake);
        self::assertStringStartsWith('Line 5 of settings', $later);
        self::assertStringNotContainsString('marmalade', $mistake.$later);
        if ('two single quotes' === $hint) {
            // Whoever has done that already needs another idea, for example after pasting from a web page.
            self::assertStringEndsWith("The value itself can't hold a single quote. If a password has one, choose another password. If the line looks right, type it again.", $mistake);
        }
    }

    /** Symfony ends a line at a lone \r too. What follows would then count, although it looks like part of the note. */
    #[TestWith(["# A note\rNAME=marmalade jam\rMAIL_HOST='h'\r", 'has a typing mistake'])]
    #[TestWith(["# A note\nNAME='marma\rlade'\n", 'has a typing mistake'])]
    #[TestWith(["# A note\nNAME='marma\0lade'\n", 'holds an invisible character'])]
    #[TestWith(["# A note\nNAME='marmalade'\f\n", 'holds an invisible character'])]
    #[TestWith(["# A note\n\vNAME='marmalade'\n", 'holds an invisible character'])]
    public function testNothingCanHideInALine(string $text, string $hint): void
    {
        $file = tempnam(sys_get_temp_dir(), 'settings');
        file_put_contents($file, $text);
        $mistake = SettingsFile::mistake($file);
        file_put_contents($file, "# A note\rNAME='marmalade'\r\rMAIL_HOST='h'\r");
        $fine = SettingsFile::mistake($file);
        unlink($file);
        self::assertStringStartsWith('Line 2 of settings', (string) $mistake);
        self::assertStringContainsString($hint, $mistake);
        self::assertStringNotContainsString('marma', $mistake);
        self::assertNull($fine);
    }

    /** The owner copies passwords from cPanel into the file as they are. */
    #[TestWith(['a b#c$d%e%f(g)&h@i:j/k?l=m+n'])]
    #[TestWith(['"quoted" \\back\\\\slash\\'])]
    #[TestWith(['${HOME}$(id)`id`;|<>{}[]~^*!,.'])]
    public function testAPasswordNeedsNoEncoding(string $password): void
    {
        $file = tempnam(sys_get_temp_dir(), 'settings');
        file_put_contents($file, "DATABASE_PASSWORD='$password'\n");
        self::assertNull(SettingsFile::mistake($file));
        self::assertSame($password, (new Dotenv())->parse(file_get_contents($file))['DATABASE_PASSWORD']);
        unlink($file);
    }

    /** @return array<string, string> */
    private static function example(): array
    {
        return (new Dotenv())->parse(file_get_contents(__DIR__.'/../.env.example'));
    }

    /** Runs the first command of a release, as the deploy controller does. @return array{int, string} */
    private static function migrate(array $settings): array
    {
        $process = proc_open(['php', 'bin/console', 'doctrine:migrations:migrate', '--no-interaction', '--allow-no-migration'], [1 => ['pipe', 'w'], 2 => ['redirect', 1]], $pipes, __DIR__.'/..', $settings + getenv());
        $text = stream_get_contents($pipes[1]);

        return [proc_close($process), $text];
    }

    /** @return list<string> */
    private static function named(string $text): array
    {
        preg_match_all('/([A-Z_]+) still has its example value\./', $text, $found);

        return array_values(array_unique($found[1])); // The console logs the message and also shows it.
    }
}

<?php

namespace App\Tests;

use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;

/** The words that the owner sees. None of them may be a setting. */
final class CheckTest extends TestCase
{
    private const PORT = '465';
    private const PORT_WITHOUT_ENCRYPTION = '587';
    private const EXAMPLE_MAIL = ['ACCOUNTS_ENABLED' => '0', 'MAIL_FROM' => 'change-me@example.com', 'MAIL_HOST' => 'change-me.example.com', 'MAIL_PORT' => '465', 'MAIL_USER' => 'change-me@example.com', 'MAIL_PASSWORD' => 'change-me'];
    private static string $certificate;
    /** @var list<resource> */
    private static array $mailServers;
    /** @var array<string, string> */
    private static array $mail;

    public static function setUpBeforeClass(): void
    {
        $key = openssl_pkey_new();
        $signed = openssl_csr_sign(openssl_csr_new(['commonName' => 'localhost'], $key), null, $key, 1);
        openssl_x509_export($signed, $public);
        openssl_pkey_export($key, $private);
        self::$certificate = tempnam(sys_get_temp_dir(), 'mail');
        file_put_contents(self::$certificate, $public.$private);
        self::$mail = ['MAIL_HOST' => 'localhost', 'MAIL_PORT' => self::PORT, 'MAIL_USER' => 'marmalade@example.test', 'MAIL_PASSWORD' => 'marmalade '.bin2hex(random_bytes(8))];
        foreach (['ssl' => self::PORT, 'tcp' => self::PORT_WITHOUT_ENCRYPTION] as $protocol => $port) {
            self::$mailServers[] = proc_open(['php', __DIR__.'/mail-server.php', "$protocol://localhost:$port", self::$certificate, self::$mail['MAIL_USER'], self::$mail['MAIL_PASSWORD']], [2 => ['file', '/dev/null', 'w']], $pipes);
            for ($i = 0; $i < 100 && !@fsockopen('localhost', (int) $port); ++$i) {
                usleep(50_000);
            }
        }
    }

    public static function tearDownAfterClass(): void
    {
        foreach (self::$mailServers as $server) {
            proc_terminate($server);
            proc_close($server);
        }
        unlink(self::$certificate);
    }

    protected function tearDown(): void
    {
        is_file(self::$certificate.'.mode') && unlink(self::$certificate.'.mode');
    }

    public function testEverythingWorks(): void
    {
        // The version in compose.yaml. If the host's is another, try that one there.
        self::assertSame([0, "Site: local\nSettings: ok.\nDatabase: ok. Version 10.11.14-MariaDB.\nMail: ok. It accepted the sign-in, and no email was sent.\nReady.\n"], self::check(self::$mail));
    }

    public function testMailCanWaitUntilAccountsOpen(): void
    {
        [$exit, $text] = self::check(self::EXAMPLE_MAIL);
        self::assertSame(0, $exit);
        self::assertStringContainsString("Mail: not checked. These settings can wait until accounts open:\n  MAIL_FROM still has its example value.\n", $text);
        [$exit, $text] = self::check(['ACCOUNTS_ENABLED' => '1'] + self::EXAMPLE_MAIL);
        self::assertSame(1, $exit);
        self::assertStringContainsString("Settings: NOT READY. MAIL_FROM still has its example value.\n", $text);
        self::assertStringContainsString("Mail: NOT READY. See the settings above.\n", $text);
    }

    public function testEachFaultHasItsOwnWords(): void
    {
        foreach ([
            'The mail server refuses MAIL_USER or MAIL_PASSWORD.' => ['MAIL_PASSWORD' => 'marmalade'],
            'No mail server with encryption and a valid certificate answers at MAIL_HOST and MAIL_PORT.' => ['MAIL_PORT' => '466'],
            'It refuses DATABASE_USER or DATABASE_PASSWORD.' => ['DATABASE_PASSWORD' => 'marmalade'],
            'DATABASE_NAME is wrong, or the user has not been added to that database.' => ['DATABASE_NAME' => 'marmalade'],
            // A space after the name looks right in the file.
            'DATABASE_NAME is wrong, or the user has not been added' => ['DATABASE_NAME' => 'marmalade '],
            'The user lacks some rights. In cPanel, tick ALL PRIVILEGES for this user and database.' => ['DATABASE_NAME' => 'too_few_rights'],
            // The same words, when the user can see the rights of others, and when it can't even read.
            'The user lacks some rights. In cPanel' => ['DATABASE_NAME' => 'too_few_rights', 'DATABASE_USER' => 'curious'],
            'The user lacks some rights.' => ['DATABASE_NAME' => 'too_few_rights', 'DATABASE_USER' => 'blind'],
            'No database answers at DATABASE_HOST.' => ['DATABASE_HOST' => '127.0.0.1'],
            'APP_SECRET needs at least 32 characters and no spaces.' => ['APP_SECRET' => 'marmalade'],
        ] as $words => $settings) {
            [$exit, $text] = self::check($settings + self::$mail);
            self::assertSame(1, $exit, $words);
            self::assertStringContainsString("NOT READY. $words", $text);
            self::assertStringNotContainsString('marmalade', $text);
            self::assertSame(1, substr_count($text, 'NOT READY'), "Only one part is wrong: $text");
        }
    }

    /** Symfony goes on without the password then, and an email would leave that way too. */
    public function testAMailServerThatOffersNoSignInIsNotReady(): void
    {
        file_put_contents(self::$certificate.'.mode', 'no sign-in');
        [$exit, $text] = self::check(self::$mail);
        self::assertSame(1, $exit, $text);
        self::assertStringContainsString("Mail: NOT READY. The mail server offers no sign-in, so nobody tried the password.", $text);

        $name = 'MAIL_PASSWORD='.escapeshellarg(self::$mail['MAIL_PASSWORD']).' SSL_CERT_FILE='.escapeshellarg(self::$certificate);
        $code = '$_SERVER["argv"] = [""]; require "vendor/autoload.php"; $mail = new App\MailAccount("localhost", "465", '.var_export(self::$mail['MAIL_USER'], true).', getenv("MAIL_PASSWORD"));'
            .'try { $mail->connection()->send(new Symfony\Component\Mime\RawMessage("Hello"), new Symfony\Component\Mailer\Envelope(new Symfony\Component\Mime\Address("a@example.test"), [new Symfony\Component\Mime\Address("b@example.test")])); } catch (Exception $e) { echo $e->getMessage(); }';
        self::assertSame('The mail server offers no sign-in.', shell_exec("$name php -r ".escapeshellarg($code)));
    }

    /** Only one number means a wrong password. The owner would look for a mistake that isn't there. */
    #[TestWith(['454', 'Some pass, so try again later.'])]
    #[TestWith(['499', 'Some pass, so try again later.'])]
    #[TestWith(['500', 'Ask the mail provider, or check MAIL_HOST and MAIL_PORT.'])]
    #[TestWith(['534', 'Ask the mail provider, or check MAIL_HOST and MAIL_PORT.'])]
    #[TestWith(['554', 'Ask the mail provider, or check MAIL_HOST and MAIL_PORT.'])]
    #[TestWith(['504', 'Ask the mail provider, or check MAIL_HOST and MAIL_PORT.', 'another sign-in'])]
    public function testAnyOtherRefusalIsNotCalledAWrongPassword(string $code, string $advice, ?string $mode = null): void
    {
        file_put_contents(self::$certificate.'.mode', $mode ?? $code);
        [$exit, $text] = self::check(self::$mail);
        self::assertSame(1, $exit);
        self::assertStringContainsString("Mail: NOT READY. The mail server answers, but it refuses to go on. Its error has the number $code. $advice\n", $text);
        self::assertStringNotContainsString('marmalade', $text);
    }

    /** A release would work with these rights, so the check must not say that they are missing. */
    public function testRightsThroughARoleAreNotCalledMissing(): void
    {
        [$exit, $text] = self::check(['DATABASE_NAME' => 'through_a_role', 'DATABASE_USER' => 'by_role'] + self::$mail);
        self::assertSame(0, $exit, $text);
        self::assertStringContainsString("Database: the sign-in works. The user has rights through a role, and this check can't see whether they are enough.\n  It's empty, so the first release will claim it for this site.\n", $text);
    }

    /** Otherwise anyone on the way could read the password. */
    public function testItSendsThePasswordOnlyThroughTrustedEncryption(): void
    {
        foreach ([['SSL_CERT_FILE' => ''], ['MAIL_PORT' => self::PORT_WITHOUT_ENCRYPTION]] as $settings) {
            [$exit, $text] = self::check($settings + self::$mail);
            self::assertSame(1, $exit);
            self::assertStringContainsString('No mail server with encryption and a valid certificate', $text);
        }
    }

    /** @return array{int, string} */
    private static function check(array $settings): array
    {
        $process = proc_open(['php', 'bin/console', 'app:check'], [1 => ['pipe', 'w'], 2 => ['redirect', 1]], $pipes, __DIR__.'/..', $settings + ['SSL_CERT_FILE' => self::$certificate] + getenv());
        $text = stream_get_contents($pipes[1]);

        return [proc_close($process), $text];
    }
}

<?php

namespace App\Tests;

use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Dotenv\Dotenv;

/** Two releases of one site in the folders of a real host, with a filled-in copy of .env.example. */
final class ReleaseTest extends TestCase
{
    private static string $site;
    /** @var array<string, array{resource, string}> the web server of each release and its address */
    private static array $servers = [];

    public static function setUpBeforeClass(): void
    {
        self::$site = sys_get_temp_dir().'/site-'.bin2hex(random_bytes(6));
        mkdir(self::$site.'/shared', recursive: true);
        self::fillIn(self::settings());
        foreach (['first', 'next'] as $name) {
            $release = self::$site."/releases/$name";
            mkdir($release, recursive: true);
            exec('cd '.escapeshellarg(\dirname(__DIR__)).' && cp -R .env bin composer.json config migrations public src vendor '.escapeshellarg($release), result_code: $failed);
            self::assertSame(0, $failed);
            symlink('../../shared/.env.local', "$release/.env.local");
        }
        // Each release has other code than the one before. Symfony's own keys can depend on that.
        file_put_contents(self::$site.'/releases/next/config/services.yaml', "\nparameters: { next: true }\n", \FILE_APPEND);
        self::prepare('first');
    }

    public static function tearDownAfterClass(): void
    {
        foreach (self::$servers as [$server]) {
            proc_terminate($server);
            proc_close($server);
        }
        exec('rm -r -- '.escapeshellarg(self::$site));
    }

    /** Otherwise every release would sign all players out, and give someone who guesses passwords a fresh start. */
    public function testPlayersStaySignedInAndTheLimitsGoOnAfterARelease(): void
    {
        $player = Browser::player();
        $player->visit(self::address('first'));
        $player->session();
        self::assertSame(200, $player->signIn()->status);
        $guesser = new Browser(server: self::address('first'));
        for ($i = 0; $i < 5; ++$i) {
            self::assertSame('401 invalid_credentials', $guesser->signIn(['email' => $player->email])->outcome());
            self::assertSame('202', $guesser->signUp(['email' => "$i-$guesser->email"])->outcome());
        }

        self::prepare('next');
        foreach ([$player, $guesser] as $browser) {
            $browser->visit(self::address('next'));
        }
        self::assertSame($player->email, $player->session()->data['user']['email'] ?? null);
        $guesser->session();
        self::assertSame('429 too_many_attempts', $guesser->signIn(['email' => $player->email])->outcome());
        self::assertSame('429 too_many_attempts', $guesser->signUp()->outcome());
    }

    /** Whoever fills in the file sees the line to fix. The log and the release output never repeat what is on it. */
    #[TestWith(['DATABASE_NAME=marmalade jam'])]
    #[TestWith(["DATABASE_NAME= 'marmalade'"])]
    #[TestWith(["DATABASE NAME='marmalade'"])]
    #[TestWith(["DATABASE_NAME='marmalade'jam'"])]
    #[TestWith(["DATABASE_NAME='marmalade"])]
    public function testATypingMistakeInTheSettingsNeverShowsThem(string $line): void
    {
        file_put_contents(self::$site.'/shared/.env.local', "# Settings\n$line\n\nMAIL_HOST='h'\n");
        try {
            $reply = Reply::to('GET', '/api/health', 'http://'.self::address('first'));
            [$exit, $text] = self::console('first', 'doctrine:migrations:migrate --no-interaction');
        } finally {
            self::fillIn(self::settings());
        }
        self::assertSame([500, ''], [$reply->status, $reply->body]);
        self::assertArrayNotHasKey('x-powered-by', $reply->headers);
        self::assertSame(1, $exit);
        $log = file_get_contents(self::$site.'/releases/first/var/error.log');
        foreach ([$text, $log] as $shown) {
            self::assertStringContainsString('Line 2 of .env.local has a typing mistake.', $shown);
            self::assertStringNotContainsString('marmalade', $shown);
        }
    }

    private static function settings(): array
    {
        $example = (new Dotenv())->parse(file_get_contents(__DIR__.'/../.env.example'));

        // The container has a value for everything that an owner fills in. The rest stays as it is in the example.
        return array_intersect_key(getenv(), $example) + $example;
    }

    /** @param array<string, string> $settings */
    private static function fillIn(array $settings): void
    {
        $text = '';
        foreach ($settings as $name => $value) {
            $text .= "$name='$value'\n";
        }
        file_put_contents(self::$site.'/shared/.env.local', $text);
    }

    /** The same steps as the deploy controller's. */
    private static function prepare(string $release): void
    {
        foreach (['doctrine:migrations:migrate --no-interaction --allow-no-migration', 'cache:clear', 'cache:warmup'] as $command) {
            [$exit, $text] = self::console($release, $command);
            self::assertSame(0, $exit, $text);
        }
    }

    /** @return array{int, string} */
    private static function console(string $release, string $command): array
    {
        exec('cd '.escapeshellarg(self::$site."/releases/$release")." && env -i PATH=\"\$PATH\" php bin/console $command 2>&1", $lines, $exit);

        return [$exit, implode("\n", $lines)];
    }

    /** Starts the release's web server when it's first needed. */
    private static function address(string $release): string
    {
        if (!isset(self::$servers[$release])) {
            $address = 'localhost:'.(8100 + \count(self::$servers));
            $public = self::$site."/releases/$release/public";
            // It gets no settings from the container, only those in the file.
            $server = proc_open(['php', '-S', '0.0.0.0:'.explode(':', $address)[1], '-t', $public, "$public/index.php"], [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes, $public, ['PATH' => getenv('PATH')]);
            self::$servers[$release] = [$server, $address];
            for ($i = 0; $i < 100 && !@fsockopen(...explode(':', $address)); ++$i) {
                usleep(50_000);
            }
        }

        return self::$servers[$release][1];
    }
}

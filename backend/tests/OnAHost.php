<?php

namespace App\Tests;

use PHPUnit\Framework\TestCase;
use Symfony\Component\Dotenv\Dotenv;

/** A site in the folders of a real host, with its own database and a filled-in copy of .env.example. */
abstract class OnAHost extends TestCase
{
    protected const DATABASE = '';
    /** The first release's. Classes that run at the same time need different ones. */
    protected const WEB_PORT = 8100;
    protected static string $site;
    /** @var array<string, array{resource, string}> the web server of each release and its address */
    private static array $servers = [];

    protected static function start(string ...$releases): void
    {
        self::$site = sys_get_temp_dir().'/site-'.bin2hex(random_bytes(6));
        mkdir(self::$site.'/shared', recursive: true);
        self::fillIn(static::settings());
        array_map(self::unpack(...), $releases);
        self::emptyTheDatabase();
    }

    public static function tearDownAfterClass(): void
    {
        foreach (self::$servers as [$server]) {
            proc_terminate($server);
            proc_close($server);
        }
        self::$servers = [];
        exec('rm -r -- '.escapeshellarg(self::$site));
    }

    protected static function settings(): array
    {
        $example = (new Dotenv())->parse(file_get_contents(__DIR__.'/../.env.example'));

        // The container has a value for everything that an owner fills in. The rest stays as it is in the example.
        // Its own database belongs to another site.
        return ['DATABASE_NAME' => static::DATABASE] + array_intersect_key(getenv(), $example) + $example;
    }

    /** @param array<string, string> $settings */
    protected static function fillIn(array $settings): void
    {
        $text = '';
        foreach ($settings as $name => $value) {
            $text .= "$name='$value'\n";
        }
        file_put_contents(self::$site.'/shared/.env.local', $text);
    }

    protected static function unpack(string $name): string
    {
        $release = self::$site."/releases/$name";
        mkdir($release, recursive: true);
        exec('cd '.escapeshellarg(\dirname(__DIR__)).' && cp -R .env bin composer.json config engine migrations public src vendor '.escapeshellarg($release), result_code: $failed);
        self::assertSame(0, $failed);
        symlink('../../shared/.env.local', "$release/.env.local");

        return $release;
    }

    protected static function prepare(string $release): void
    {
        [$exit, $text] = self::release($release);
        self::assertSame(0, $exit, $text);
    }

    /** @return array{int, string} the exit code, and what the host's logs would hold */
    protected static function release(string $name): array
    {
        $log = self::$site.'/logs/control.log';
        is_file($log) && unlink($log);
        unlink(self::$site."/releases/$name/.env.local"); // The deploy script links it.
        exec('php '.escapeshellarg(__DIR__.'/deployer.php').' '.escapeshellarg(self::$site)." $name 2>&1", $lines, $exit);

        return [$exit, implode("\n", $lines)."\n".(is_file($log) ? file_get_contents($log) : '')];
    }

    protected static function emptyTheDatabase(): void
    {
        self::database()->exec('DROP DATABASE IF EXISTS '.static::DATABASE);
        self::database()->exec('CREATE DATABASE '.static::DATABASE);
    }

    /** Past the server's own guard. */
    protected static function database(): \PDO
    {
        return new \PDO('mysql:host='.getenv('DATABASE_HOST'), getenv('DATABASE_USER'), getenv('DATABASE_PASSWORD'));
    }

    /** @return array{int, string} */
    protected static function console(string $release, string $command): array
    {
        // As scripts/o2switch/run.sh does. So a bot that stops the whole job doesn't stop the tests.
        exec('cd '.escapeshellarg(self::$site."/releases/$release")." && env -i PATH=\"\$PATH\" timeout 110 php bin/console $command 2>&1", $lines, $exit);

        return [$exit, implode("\n", $lines)];
    }

    /** Starts the release's web server when it's first needed. */
    protected static function address(string $release): string
    {
        if (!isset(self::$servers[$release])) {
            $address = 'localhost:'.(static::WEB_PORT + \count(self::$servers));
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

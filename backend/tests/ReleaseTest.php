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
        self::unpack('first');
        self::unpack('next');
        // Each release has other code than the one before. Symfony's own keys can depend on that.
        file_put_contents(self::$site.'/releases/next/config/packages/next.yaml', "parameters: { next: true }\n");
        self::emptyTheDatabase();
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

    protected function tearDown(): void
    {
        self::fillIn(self::settings());
    }

    /** Otherwise every release would sign all players out, and give someone who guesses passwords a fresh start. */
    public function testPlayersStaySignedInAndTheLimitsGoOnAfterARelease(): void
    {
        $player = new Browser(server: self::address('first'));
        $player->signUp();
        self::assertSame(0, self::console('first', "app:sign-up:confirm $player->email")[0]);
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
    #[TestWith(["DATABASE_NAME='marmalade"])]
    #[TestWith(['DATABASE_NAME=$(marmalade)'])]
    public function testATypingMistakeInTheSettingsNeverShowsThem(string $line): void
    {
        file_put_contents(self::$site.'/shared/.env.local', "# Settings\n$line\n\nMAIL_HOST='h'\n");
        $reply = Reply::to('GET', '/api/health', 'http://'.self::address('first'));
        [$exit, $text] = self::console('first', 'doctrine:migrations:migrate --no-interaction');
        self::assertSame([500, ''], [$reply->status, $reply->body]);
        self::assertArrayNotHasKey('x-powered-by', $reply->headers);
        self::assertSame([trim(file_get_contents(self::$site.'/releases/first/public/release.txt'))], $reply->headers['x-release-id'] ?? null);
        self::assertSame(1, $exit);
        $log = file_get_contents(self::$site.'/releases/first/var/error.log');
        foreach ([$text, $log] as $shown) {
            self::assertStringContainsString('Line 2 of .env.local has a typing mistake.', $shown);
            self::assertStringNotContainsString('marmalade', $shown);
        }
    }

    /**
     * The database never goes back to an earlier version. The earlier release here has today's code and
     * only lacks a migration. The rule in README.md for new migrations covers what this can't show.
     */
    public function testAnEarlierReleaseWorksWithNewerTablesAndAFailedChangeGoesOn(): void
    {
        $migration = '/migrations/Version20261231100100.php';
        unlink(self::unpack('earlier').$migration);
        $broken = self::unpack('broken').$migration;
        file_put_contents($broken, str_replace('SQL);', "SQL);\n\$this->addSql('DROP TABLE no_such_table');", file_get_contents($broken), $changes));
        self::assertSame(1, $changes);
        self::unpack('fixed');
        $player = Browser::player();
        self::emptyTheDatabase();
        self::prepare('earlier');
        self::sql('earlier', "INSERT INTO player SELECT * FROM drones.player WHERE email = '$player->email'");
        self::assertWorks('earlier', $player);

        [$exit, $text] = self::release('broken');
        self::assertNotSame(0, $exit);
        self::assertStringContainsString('no_such_table', $text);
        self::sql('earlier', 'SELECT 1 FROM sign_up'); // It stopped halfway, after making this table.
        self::assertWorks('earlier', $player);

        self::prepare('fixed');
        $newcomer = new Browser(server: self::address('fixed'));
        self::assertSame('202', $newcomer->signUp()->outcome());
        self::assertSame(0, self::console('fixed', "app:sign-up:confirm $newcomer->email")[0]);
        self::assertWorks('fixed', $player, $newcomer);

        // Going back on the host only changes the files. After a reverted pull request, the older code also runs these steps.
        self::assertWorks('earlier', $player, $newcomer);
        self::prepare('earlier');
        self::assertWorks('earlier', $player, $newcomer);
        self::prepare('fixed');
        self::assertWorks('fixed', $player, $newcomer);
    }

    /** If a release stops before the database notes that a migration ran, the next one runs it again from the start. */
    public function testEveryMigrationCanRunAgain(): void
    {
        $player = Browser::player();
        self::emptyTheDatabase();
        $versions = array_map(fn ($file) => basename($file, '.php'), glob(self::$site.'/releases/first/migrations/*.php'));
        foreach ($versions as $version) {
            self::migrate('first', escapeshellarg("DoctrineMigrations\\$version")); // It also runs the one before again.
            if ('Version20261231100000' === $version) {
                self::sql('first', "INSERT INTO player SELECT * FROM drones.player WHERE email = '$player->email'");
            }
            self::sql('first', "DELETE FROM doctrine_migration_versions WHERE version LIKE '%$version'");
        }
        self::migrate('first', 'latest');
        [$exit, $text] = self::console('first', 'doctrine:schema:validate');
        self::assertSame(0, $exit, $text);
        self::assertWorks('first', $player); // Running again must not empty a table.
    }

    /** The website would refuse to start with these. By then, the database would have changed. */
    #[TestWith([['APP_DEBUG' => '1']])]
    #[TestWith([['APP_ENV' => 'dev']])]
    #[TestWith([['APP_ENV' => 'dev', 'APP_DEBUG' => '0']])]
    public function testAReleaseWithDebugModeStopsBeforeTheDatabaseChanges(array $settings): void
    {
        self::emptyTheDatabase();
        $tables = static fn () => self::database()->query('SHOW TABLES FROM upgrades')->fetchAll(\PDO::FETCH_COLUMN);
        self::fillIn(self::settings());
        $claims = "It's empty, so the first release will claim it for this site.";
        self::assertMatchesRegularExpression("/\nDatabase: ok\. Version \S+\.\n  $claims\n/", self::console('first', 'app:check')[1]);
        self::assertSame([], $tables(), 'The check itself must not claim it.');
        self::fillIn($settings + self::settings());
        [$exit, $text] = self::release('first');
        self::assertNotSame(0, $exit);
        self::assertStringContainsString('APP_ENV must be prod, and APP_DEBUG must not be there.', preg_replace('/\s+/', ' ', $text));
        self::assertSame([], $tables());

        self::fillIn(self::settings());
        exec('rm -r -- '.escapeshellarg(self::$site.'/releases/first/var/cache'));
        self::prepare('first');
        self::assertContains('player', $tables());
        self::assertStringNotContainsString($claims, self::console('first', 'app:check')[1]);
        self::assertSame(['prod'], array_values(array_diff(scandir(self::$site.'/releases/first/var/cache'), ['.', '..'])));
        self::assertSame([], glob(self::$site.'/releases/first/var/cache/prod/*Debug*'), 'A good file must give a server without debug mode.');
    }

    /** Someone copies the settings of one site to the other, or fills in the wrong name. */
    public function testNoSiteCanUseTheDatabaseOfAnother(): void
    {
        $name = basename(self::$site);
        self::fillIn(['DATABASE_NAME' => 'drones'] + self::settings());
        self::assertRefusesTheDatabase("The database belongs to local, but this is $name. Check DATABASE_NAME in .env.local. If it is right, the other site took this database by mistake. Give this site a new, empty database, or delete all tables in this one if nothing in them is needed.");
        self::fillIn(self::settings());
        self::database()->exec('RENAME TABLE upgrades.site TO upgrades.something_else');
        self::assertRefusesTheDatabase('The database already holds something else.');
        // Another program can have such a table as well.
        self::database()->exec('CREATE TABLE upgrades.site (id INT)');
        self::assertRefusesTheDatabase('The database already holds something else.');
        self::database()->exec('DROP TABLE upgrades.site');
        self::database()->exec('RENAME TABLE upgrades.something_else TO upgrades.site');
        self::database()->exec('DELETE FROM upgrades.site');
        self::assertRefusesTheDatabase("The table site in the database is empty, so nobody can tell which site it belongs to. If it's the one of $name, write that name into the table.");
        self::database()->exec("INSERT INTO upgrades.site VALUES ('$name')");
        self::assertWorks('first');
        self::assertStringContainsString("Site: $name\nSettings: ok.\nDatabase: ok. ", self::console('first', 'app:check')[1]);
    }

    /** Two sites can share the memory of PHP. */
    public function testEachSiteHasItsOwnNameInTheCache(): void
    {
        self::assertStringContainsString('darwins-drones.'.basename(self::$site), self::console('first', 'debug:container --parameter=cache.prefix.seed')[1]);
    }

    private static function assertRefusesTheDatabase(string $why): void
    {
        self::assertSame('503 unavailable', Reply::to('GET', '/api/health', 'http://'.self::address('first'))->outcome());
        foreach (['doctrine:migrations:migrate --no-interaction --allow-no-migration', 'app:player:role pip@example.test admin'] as $command) {
            [$exit, $text] = self::console('first', $command);
            self::assertNotSame(0, $exit, $command);
            self::assertStringContainsString($why, preg_replace('/\s+/', ' ', $text), $command);
        }
        [$exit, $text] = self::console('first', 'app:check');
        self::assertSame(1, $exit);
        self::assertStringContainsString("\nDatabase: NOT READY. $why", $text);
    }

    private static function settings(): array
    {
        $example = (new Dotenv())->parse(file_get_contents(__DIR__.'/../.env.example'));

        // The container has a value for everything that an owner fills in. The rest stays as it is in the example.
        // Its own database belongs to another site.
        return ['DATABASE_NAME' => 'upgrades'] + array_intersect_key(getenv(), $example) + $example;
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

    private static function unpack(string $name): string
    {
        $release = self::$site."/releases/$name";
        mkdir($release, recursive: true);
        exec('cd '.escapeshellarg(\dirname(__DIR__)).' && cp -R .env bin composer.json config migrations public src vendor '.escapeshellarg($release), result_code: $failed);
        self::assertSame(0, $failed);
        symlink('../../shared/.env.local', "$release/.env.local");

        return $release;
    }

    private static function assertWorks(string $release, Browser ...$players): void
    {
        self::assertSame(200, Reply::to('GET', '/api/health', 'http://'.self::address($release))->status);
        foreach ($players as $player) {
            $player->visit(self::address($release));
            $player->session();
            self::assertSame($player->email, $player->signIn()->data['user']['email'] ?? null);
        }
    }

    private static function sql(string $release, string $statement): void
    {
        [$exit, $text] = self::console($release, 'dbal:run-sql '.escapeshellarg($statement));
        self::assertSame(0, $exit, $text);
    }

    private static function prepare(string $release): void
    {
        [$exit, $text] = self::release($release);
        self::assertSame(0, $exit, $text);
    }

    /** @return array{int, string} the exit code, and what the host's logs would hold */
    private static function release(string $name): array
    {
        $log = self::$site.'/logs/control.log';
        is_file($log) && unlink($log);
        unlink(self::$site."/releases/$name/.env.local"); // The deploy script links it.
        exec('php '.escapeshellarg(__DIR__.'/deployer.php').' '.escapeshellarg(self::$site)." $name 2>&1", $lines, $exit);

        return [$exit, implode("\n", $lines)."\n".(is_file($log) ? file_get_contents($log) : '')];
    }

    private static function emptyTheDatabase(): void
    {
        self::database()->exec('DROP DATABASE IF EXISTS upgrades');
        self::database()->exec('CREATE DATABASE upgrades');
    }

    /** Past the server's own guard. */
    private static function database(): \PDO
    {
        return new \PDO('mysql:host='.getenv('DATABASE_HOST'), getenv('DATABASE_USER'), getenv('DATABASE_PASSWORD'));
    }

    private static function migrate(string $release, string $to): void
    {
        [$exit, $text] = self::console($release, "doctrine:migrations:migrate --no-interaction $to");
        self::assertSame(0, $exit, $text);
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

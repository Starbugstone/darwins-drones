<?php

namespace App\Tests;

use PHPUnit\Framework\Attributes\TestWith;
use Symfony\Component\Uid\Uuid;

/** What app:work does besides sending, and how the owner sees whether it runs. EmailsTest has the emails. */
final class JobTest extends OnAHost
{
    /** ReleaseTest's. Both are in one test suite, so they run one after the other. */
    protected const DATABASE = 'upgrades';

    public static function setUpBeforeClass(): void
    {
        self::start('one');
        self::prepare('one');
    }

    protected function setUp(): void
    {
        self::fillIn(self::settings());
        exec('rm -rf '.escapeshellarg(self::shared()));
        self::database()->exec('DELETE FROM upgrades.sign_up');
        self::database()->exec('DELETE FROM upgrades.waiting_email');
    }

    /** Until the owner has installed the control files that start it, everything else goes on. */
    public function testTheOwnerSeesWhetherTheHostStartsTheJob(): void
    {
        $closed = ['ACCOUNTS_ENABLED' => '0'] + self::settings();
        $open = self::settings();
        $check = static function (array $settings): array {
            self::fillIn($settings);
            [$exit, $text] = self::console('one', 'app:check');

            return [$exit, preg_replace('/\nFlights: .*/', '', strstr($text, "\nJob: "))];
        };
        $missing = 'not there yet. It sends the emails, and it comes with newer control files. See "Update the controller" in docs/deployment.md.';
        self::assertSame([0, "\nJob: $missing\n  Nothing needs it until accounts open.\nReady."], $check($closed));
        self::assertSame([1, "\nJob: NOT READY. $missing\nNot ready. Do what it says above, then check again."], $check($open));

        self::assertSame([0, ''], self::console('one', 'app:work'));
        self::assertSame([0, "\nJob: ok. It ran less than five minutes ago.\nReady."], $check($closed));
        self::assertSame([0, "\nJob: ok. It ran less than five minutes ago.\nReady."], $check($open));

        file_put_contents(self::shared().'/job', gmmktime(23, 58, 0, 12, 30, 2026));
        $stopped = 'stopped. It last ran on 2026-12-30 at 23:58 UTC, but it should run every minute.';
        [$exit, $text] = $check($closed);
        self::assertSame(0, $exit);
        self::assertStringStartsWith("\nJob: $stopped", $text);
        self::assertStringEndsWith("\n  Nothing needs it until accounts open.\nReady.", $text);
        [$exit, $text] = $check($open);
        self::assertSame(1, $exit);
        self::assertStringStartsWith("\nJob: NOT READY. $stopped", $text);
    }

    public function testTheOwnerSeesThatEmailsDoNotLeave(): void
    {
        self::console('one', 'app:work');
        // A link for a new password goes after an hour, so the owner has to hear about it sooner.
        foreach (['0:59' => 'later', '1:01' => 'later', '0:14' => 'new_password', '0:16' => 'new_password'] as $age => $kind) {
            self::database()->exec("INSERT INTO upgrades.waiting_email (id, kind, recipient, lang, created_at, next_try_at) VALUES (UNHEX(MD5('$age')), '$kind', 'pip@example.test', 'en', UTC_TIMESTAMP() - INTERVAL '$age' HOUR_MINUTE, UTC_TIMESTAMP())");
        }
        [$exit, $text] = self::console('one', 'app:check');
        self::assertSame(0, $exit);
        self::assertStringContainsString("\n  WARNING: Emails that wait for too long: 2. The last line of logs/job.log says why.\nFlights: ", $text);
        self::assertStringEndsWith("\nReady, but ask about the warning first.", $text);
        self::assertStringNotContainsString('pip@', $text);
        // A wrong address is refused for a day. One or two of them are no reason to worry, but many can mean the site.
        self::database()->exec('UPDATE upgrades.waiting_email SET refusals = 1');
        $says = 'Emails that the mail server keeps refusing: %d. A few can have a wrong address. If it refuses all of them, ask the mail provider.';
        self::assertMatchesRegularExpression("/\n  ".preg_quote(\sprintf($says, 2))."\nFlights: .*\nReady\.$/", self::console('one', 'app:check')[1]);
        self::database()->exec("INSERT INTO upgrades.waiting_email (id, kind, recipient, lang, created_at, next_try_at, refusals) SELECT UNHEX(MD5(seq)), 'later', 'pip@example.test', 'en', UTC_TIMESTAMP() - INTERVAL 2 HOUR, UTC_TIMESTAMP(), 1 FROM upgrades.seq_1_to_3");
        self::assertMatchesRegularExpression("/\n  WARNING: ".preg_quote(\sprintf($says, 5))."\nFlights: .*\nReady, but ask about the warning first\.$/", self::console('one', 'app:check')[1]);
    }

    /** All of it is about players or visitors. So it goes even if the owner closes accounts again. */
    #[TestWith(['0'])]
    #[TestWith(['1'])]
    public function testWhatIsTooOldGoes(string $accounts): void
    {
        $visitor = new Browser(server: self::address('one'));
        $visitor->signUp();
        self::assertSame('401 invalid_credentials', $visitor->signIn()->outcome());
        self::fillIn(['ACCOUNTS_ENABLED' => $accounts, 'MAIL_PORT' => '466'] + self::settings());
        $counts = static fn (): array => array_filter(explode("\n", shell_exec('find '.escapeshellarg(self::shared().'/pools').' -type f')));
        $sessions = self::shared().'/sessions';
        $all = $counts();
        self::assertGreaterThan(2, \count($all));
        self::assertCount(1, glob("$sessions/*"));
        // The first line of such a file is the time at which it ends.
        file_put_contents($all[0], preg_replace('/^\d+/', (string) (time() - 60), file_get_contents($all[0])));
        foreach (['sess_old' => 12 * 3600 + 60, 'sess_new' => 12 * 3600 - 60] as $name => $age) {
            touch("$sessions/$name", time() - $age);
        }
        self::database()->exec('UPDATE upgrades.sign_up SET created_at = created_at - INTERVAL 25 HOUR');
        // A run that was stopped halfway leaves the first. The owner may just be answering the question of the second.
        foreach (['job.0123abcd', 'visits'] as $name) {
            touch(self::shared()."/$name", time() - 3540);
        }

        self::console('one', 'app:work');
        self::assertSame([true, true], [is_file(self::shared().'/job.0123abcd'), is_file(self::shared().'/visits')]);
        self::assertEqualsCanonicalizing(\array_slice($all, 1), $counts());
        self::assertSame([false, true], [is_file("$sessions/sess_old"), is_file("$sessions/sess_new")]);
        self::assertCount(2, glob("$sessions/*"), 'The visitor is still there.');
        self::assertSame(0, self::emails());

        // It looks at every file, so once an hour is enough.
        touch("$sessions/sess_old", time() - 13 * 3600);
        self::console('one', 'app:work');
        self::assertFileExists("$sessions/sess_old");
        touch(self::shared().'/cleaned', time() - 3601);
        foreach (['job.0123abcd', 'visits'] as $name) {
            touch(self::shared()."/$name", time() - 3660);
        }
        self::console('one', 'app:work');
        self::assertSame([false, false], [is_file(self::shared().'/job.0123abcd'), is_file(self::shared().'/visits')]);
        self::assertFileDoesNotExist("$sessions/sess_old");
    }

    /** The rules are in ChallengeTest. This is about the job: it also has to run while the challenge is closed. */
    #[TestWith(['0'])]
    #[TestWith(['1'])]
    public function testARaceEndsAlsoForThoseWhoArentThere(string $accounts): void
    {
        self::fillIn(['ACCOUNTS_ENABLED' => $accounts] + self::settings());
        $database = self::database();
        $database->exec('USE upgrades');
        $database->exec('DELETE FROM race');
        $database->exec("INSERT IGNORE INTO player (id, email, password, created_at) VALUES (REPEAT('p', 16), 'racer@example.test', 'none', UTC_TIMESTAMP())");
        foreach (['over' => '- INTERVAL 1 MINUTE', 'open' => '+ INTERVAL 1 HOUR', 'long over' => '- INTERVAL 32 DAY'] as $race => $closes) {
            $database->exec("INSERT INTO race (id, opens_at, closes_at, brain_kind) VALUES (RPAD('$race', 16, ' '), '2026-12-01', UTC_TIMESTAMP() $closes, 'usual')");
            foreach (['asks', 'not_saved'] as $state) {
                $database->exec("INSERT INTO attempt (id, race_id, player_id, sent_at, drone, fingerprint, state) VALUES (UNHEX(MD5(RAND())), RPAD('$race', 16, ' '), REPEAT('p', 16), '2026-12-02', 'pip', '$state', '$state')");
            }
        }
        $states = static fn (): array => $database->query('SELECT TRIM(race_id), GROUP_CONCAT(state ORDER BY state) FROM attempt GROUP BY race_id ORDER BY race_id')->fetchAll(\PDO::FETCH_KEY_PAIR);
        self::assertSame(['long over' => 'asks,not_saved', 'open' => 'asks,not_saved', 'over' => 'asks,not_saved'], $states());
        self::assertSame([0, ''], self::console('one', 'app:work'));
        self::assertSame(['long over' => 'saved', 'open' => 'asks,not_saved', 'over' => 'not_saved,saved'], $states());
    }

    /** FlightsTest has the flights. This is about when the job starts one, and what it leaves behind. */
    public function testBotsFlyOnlyWhileTheChallengeIsOpenAndAfterTheEmails(): void
    {
        [$folder, $secret] = self::aRaceWith(['print', 'throw', 'refuse', 'finish']);
        foreach ([['ACCOUNTS_ENABLED' => '0', 'CHALLENGE_ENABLED' => '1'], ['CHALLENGE_ENABLED' => '0'], []] as $closed) {
            self::fillIn($closed + ['NODE_BIN' => __DIR__.'/engine/node'] + array_diff_key(self::settings(), $closed ? [] : ['CHALLENGE_ENABLED' => 1]));
            self::assertSame([0, ''], self::console('one', 'app:work'));
            self::assertSame(['waiting' => 4], self::states());
        }
        self::assertSame([], glob("$folder/*", \GLOB_ONLYDIR), 'Closed means that Node never starts.');

        // These settings are from before NODE_BIN. The first bot stops the whole job, but the email is on its way.
        self::fillIn(['CHALLENGE_ENABLED' => '1'] + array_diff_key(self::settings(), ['NODE_BIN' => 1]));
        self::sends('kill', '2026-12-01');
        (new Browser(server: self::address('one')))->signUp();
        self::assertSame(1, self::emails());
        self::assertSame(137, self::console('one', 'app:work')[0]);
        self::assertSame(0, self::emails());
        self::assertSame(['waiting' => 5], self::states());
        self::assertSame('kill', self::database()->query('SELECT SUBSTRING_INDEX(brain, CHAR(0), 1) FROM upgrades.attempt WHERE starts = 1')->fetchColumn(), 'It counts, although nobody could say so.');

        foreach ([2, 3] as $starts) {
            [$exit, $text] = self::console('one', 'app:work');
            self::assertSame(137, $exit, 'It stops the job again, but only after all others.');
            self::assertSame(2, substr_count($text, ' broke off. It gets another turn.'), 'The log already has what came before.');
            self::assertSame(['asks' => 1, 'could_not_fly' => 1, 'waiting' => 3], self::states());
            self::assertSame($starts, self::database()->query('SELECT MAX(starts) FROM upgrades.attempt')->fetchColumn());
        }
        [$exit, $text] = self::console('one', 'app:work');
        self::assertSame(1, $exit);
        self::assertStringMatchesFormat(implode("\n", array_fill(0, 3, 'The flight of the entry %x-%x-%x-%x-%x broke off 3 times, so this try is used up.')), $text);
        self::assertSame(['asks' => 1, 'could_not_fly' => 1, 'crashed' => 3], self::states());
        self::assertSame([0, ''], self::console('one', 'app:work'));

        // The site is in /tmp, with its logs. The cave is in the folder of the race, and nowhere else.
        self::assertSame("$folder/cave.json\n", shell_exec("grep -rlsF $secret /tmp /var/tmp /dev/shm /app/var"));
        foreach (self::database()->query('SELECT * FROM upgrades.attempt', \PDO::FETCH_NUM) as $row) {
            self::assertStringNotContainsString($secret, implode(' ', $row));
        }
    }

    public function testTheOwnerSeesWhetherBotsCanFly(): void
    {
        $check = static function (array $settings, string $around = ''): array {
            self::fillIn($settings + self::settings());
            exec('cd '.escapeshellarg(self::$site.'/releases/one')." && env -i PATH=\"\$PATH\" $around bin/console app:check 2>&1", $lines, $exit);
            $text = implode("\n", $lines);

            return [$exit, substr($text, strpos($text, "\nFlights: ") + 1)];
        };
        self::console('one', 'app:work');
        $open = ['CHALLENGE_ENABLED' => '1'];
        foreach ([[], $open] as $settings) {
            [$exit, $says] = $check($settings, 'php');
            self::assertSame(0, $exit, $says);
            self::assertStringMatchesFormat("Flights: ok. Node v24.24.0 calculates exactly like the game. Three practice flights took %d.%d seconds and %d MB.\nReady.", $says);
        }
        foreach (['prlimit --core=0:0 php', 'prlimit --core=0:0 php -d disable_functions=posix_getrlimit'] as $around) {
            [$exit, $says] = $check($open, $around);
            self::assertSame(0, $exit, $says);
            self::assertStringStartsWith('Flights: ok. Node v24.24.0', $says);
            self::assertStringEndsWith("MB.\n  The host sets a zero core limit. It can still receive a filtered crash report.\nReady.", $says);
        }
        // Nothing on this host may get around the limits. Not everything here can raise what the host has set lower.
        $limits = "The host doesn't let the server limit the time and the memory of a flight. Without limits, none starts.";
        foreach ([
            'PHP may not start other programs here. See disable_functions in its settings.' => ['php -d disable_functions=proc_open', []],
            $limits => ['prlimit --cpu=5:5 php', []],
            "$limits " => ['prlimit --data=500000000:500000000 php', []],
            "The server couldn't apply the flight limits and verify the crash report filter. No flight starts." => ['prlimit --core=0:0 --cpu=5:5 php', []],
            'There is no Node at NODE_BIN.' => ['php', ['NODE_BIN' => '/no/node']],
        ] as $why => [$around, $settings]) {
            $why = rtrim($why);
            self::assertSame([0, "Flights: $why\n  Nothing needs it until the monthly challenge opens.\nReady."], $check($settings, $around));
            self::assertSame([1, "Flights: NOT READY. $why\nNot ready. Do what it says above, then check again."], $check($settings + $open, $around));
        }

        file_put_contents($slow = self::$site.'/node', "#!/bin/bash\nsleep .5\nexec /opt/alt/alt-nodejs24/root/usr/bin/node \"\$@\"\n");
        chmod($slow, 0755);
        [$exit, $says] = $check(['NODE_BIN' => $slow], 'php');
        self::assertSame(0, $exit);
        self::assertStringContainsString("MB.\n  WARNING: That is slow. They usually take 0.2 seconds, and an official flight should end within one.", $says);
        self::assertStringEndsWith("\nReady, but ask about the warning first.", $says);

        self::aRaceWith(['finish', 'finish']);
        self::assertStringEndsWith("MB.\nReady.", $check($open, 'php')[1], 'They have just come.');
        self::database()->exec("UPDATE upgrades.attempt SET sent_at = UTC_TIMESTAMP() - INTERVAL '1:01' HOUR_MINUTE LIMIT 1");
        self::assertStringEndsWith("MB.\n  WARNING: Bots that wait for too long: 1. The last line of logs/job.log says why.\nReady, but ask about the warning first.", $check($open, 'php')[1]);
        self::assertStringEndsWith("MB.\nReady.", $check([], 'php')[1], 'While the challenge is closed, they have to wait.');
        $engine = self::$site.'/releases/one/engine';
        file_put_contents("$engine/practice.txt", hash('sha256', 'another flight'));
        self::assertStringStartsWith("Flights: Node v24.24.0 doesn't calculate like the game.\n", $check([], 'php')[1]);
        rename("$engine/dd_web.mjs", "$engine/gone");
        self::assertStringStartsWith("Flights: Node starts, but it can't run the engine.\n", $check([], 'php')[1]);
        exec('rm -r '.escapeshellarg($engine));
        self::assertStringStartsWith("Flights: This server came without the engine.\n", $check([], 'php')[1]);
        exec('cp -R '.escapeshellarg(__DIR__.'/engine').' '.escapeshellarg($engine));
    }

    /** Otherwise the log would say that the disk is full, although it isn't. */
    public function testJobsThatStartAtTheSameMomentCanAllNoteIt(): void
    {
        $job = 'require "vendor/autoload.php"; $job = new App\Job(new App\Site(getcwd()));
            for ($i = 1; $i <= 200; ++$i) { while (microtime(true) < $argv[1] + $i * 0.004) {} $job->begins() || print("failed "); }';
        $jobs = array_map(static function () use ($job, &$start): array {
            return [proc_open(['php', '-r', $job, (string) $start ??= microtime(true) + 0.5], [1 => ['pipe', 'w']], $pipes, self::$site.'/releases/one'), $pipes[1]];
        }, range(1, 4));
        foreach ($jobs as [$process, $says]) {
            self::assertSame(['', 0], [stream_get_contents($says), proc_close($process)]);
        }
        self::assertEqualsWithDelta(time(), (int) file_get_contents(self::shared().'/job'), 5);
        self::assertSame([], glob(self::shared().'/job.*'));
    }

    /** The limits couldn't count then, so nothing may leave. The game doesn't notice, and neither does a release. */
    public function testAFullDiskStopsOnlyTheJob(): void
    {
        $visitor = new Browser(server: self::address('one'));
        $visitor->signUp();
        exec('rm -rf /small/* && cp -R '.escapeshellarg(self::shared()).'/. /small && rm -r '.escapeshellarg(self::shared()));
        symlink('/small', self::shared());
        try {
            exec('head -c 2M /dev/zero > /small/everything 2> /dev/null');
            $before = "The server can't write in its shared folder. The disk may be full. No email leaves until it can.";
            self::assertSame([1, $before], self::console('one', 'app:work'));
            self::assertSame(200, Reply::to('GET', '/api/health', 'http://'.self::address('one'))->status);
            self::assertStringContainsString("\nJob: NOT READY. ", self::console('one', 'app:check')[1]);
            self::assertSame([], glob('/small/job.*'), 'It would leave one more file every minute.');
            unlink('/small/everything');
            self::assertSame(1, self::emails());
            self::assertSame([0, ''], self::console('one', 'app:work'));
            self::assertSame(0, self::emails());
        } finally {
            exec('rm -rf /small/*');
        }
    }

    /** The log would otherwise name the database and its user every minute. */
    public function testWithoutItsDatabaseTheJobSaysOneLine(): void
    {
        foreach ([['DATABASE_HOST' => '127.0.0.1'], ['DATABASE_PASSWORD' => 'marmalade'], ['DATABASE_NAME' => 'drones']] as $wrong) {
            foreach (['0', '1'] as $accounts) {
                self::fillIn($wrong + ['ACCOUNTS_ENABLED' => $accounts] + self::settings());
                self::assertSame([1, 'The database gives no answer, or not the right one. "control server check" says more.'], self::console('one', 'app:work'));
            }
        }
    }

    /** The host stops the job in the end, but the next ones have to wait until then. */
    public function testALockedTableHoldsTheJobForTenSeconds(): void
    {
        $other = self::database();
        $other->exec('SET SESSION wait_timeout = 20'); // Then the lock goes, so a job without a limit fails here.
        $other->exec('LOCK TABLES upgrades.sign_up WRITE');
        $start = microtime(true);
        self::assertSame([1, 'The database gives no answer, or not the right one. "control server check" says more.'], self::console('one', 'app:work'));
        self::assertEqualsWithDelta(12, microtime(true) - $start, 3);
    }

    protected static function settings(): array
    {
        return ['SITE_URL' => 'https://drones.example.test'] + parent::settings();
    }

    /**
     * A race that is open now, with one bot for each of these brains. See tests/engine/dd_web.mjs.
     *
     * @param list<string> $brains in the order in which they came
     *
     * @return array{string, string} the folder of the race, and what its cave holds
     */
    private static function aRaceWith(array $brains): array
    {
        self::database()->exec('DELETE FROM upgrades.race');
        $id = Uuid::v4();
        self::database()->exec("INSERT INTO upgrades.race (id, opens_at, closes_at, brain_kind) VALUES ({$id->toHex()}, UTC_TIMESTAMP() - INTERVAL 1 DAY, UTC_TIMESTAMP() + INTERVAL 1 DAY, 'usual')");
        mkdir($folder = self::$site."/shared/challenge/$id", 0700, true);
        exec('cp '.__DIR__."/engine/dd_web* $folder");
        file_put_contents("$folder/cave.json", json_encode(['walls' => $secret = bin2hex(random_bytes(16))]));
        foreach ($brains as $i => $brain) {
            self::sends($brain, "UTC_TIMESTAMP() - INTERVAL 5 MINUTE + INTERVAL $i SECOND");
        }

        return [$folder, $secret];
    }

    /** One more player has sent a bot. */
    private static function sends(string $brain, string $when): void
    {
        $player = '0x'.bin2hex(random_bytes(16));
        self::database()->exec("INSERT INTO upgrades.player (id, email, password, created_at) VALUES ($player, HEX($player), 'none', UTC_TIMESTAMP())");
        self::database()->exec("INSERT INTO upgrades.attempt (id, race_id, player_id, sent_at, drone, fingerprint, state, brain) SELECT UNHEX(MD5($player)), id, $player, ".(ctype_digit($when[0]) ? "'$when'" : $when).", 'pip', 'x', 'waiting', CONCAT('$brain', CHAR(0), 'the rest') FROM upgrades.race");
    }

    /** @return array<string, int> how many bots are in each state */
    private static function states(): array
    {
        return self::database()->query('SELECT state, COUNT(*) FROM upgrades.attempt GROUP BY state ORDER BY state')->fetchAll(\PDO::FETCH_KEY_PAIR);
    }

    /** That wait. They go with their sign-up. */
    private static function emails(): int
    {
        return self::database()->query('SELECT COUNT(*) FROM upgrades.waiting_email')->fetchColumn();
    }

    private static function shared(): string
    {
        return self::$site.'/shared/server';
    }
}

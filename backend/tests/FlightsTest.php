<?php

namespace App\Tests;

use App\Challenge\Attempts;
use App\Challenge\CantFly;
use App\Challenge\Engine;
use App\Challenge\Flights;
use App\Challenge\Races;
use App\Challenge\Tries;
use App\Entity\Attempt;
use App\Entity\Player;
use App\Entity\Race;
use App\Entity\SignUp;
use App\Kernel;
use App\Settings;
use App\Site;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\PreserveGlobalState;
use PHPUnit\Framework\Attributes\RunInSeparateProcess;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Uid\Uuid;

/**
 * Flights in a real Node, with the real limits. Only the engine is a pretend one: tests/engine/dd_web.mjs says what each
 * brain does there. The rehearsal in tests/o2switch has the game's own engine, and JobTest has the job around all this.
 */
final class FlightsTest extends TestCase
{
    /** It says why. */
    private const NODE = __DIR__.'/engine/node';
    private EntityManagerInterface $entities;
    private Attempts $attempts;
    private string $folder;
    private Site $site;
    private Race $race;
    /** In the cave of each race, so it may turn up nowhere else. */
    private string $secret;

    protected function setUp(): void
    {
        date_default_timezone_set('UTC'); // As on the host.
        $kernel = new Kernel('prod', false);
        $kernel->boot();
        $this->entities = $kernel->getContainer()->get('doctrine')->getManager();
        $this->folder = sys_get_temp_dir().'/flights-'.bin2hex(random_bytes(6));
        $this->site = new Site("$this->folder/releases/one");
        $settings = new Settings('prod', false, '1', [], ['SITE_URL' => ''], $this->site, '1');
        $this->attempts = new Attempts($this->entities, $settings, new Races($this->entities, $settings), new Tries($this->entities, 'a secret'));
        $this->secret = bin2hex(random_bytes(16));
        $this->race = $this->race();
    }

    protected function tearDown(): void
    {
        $this->entities->getConnection()->executeStatement('DELETE FROM race');
        $this->entities->getConnection()->executeStatement('DELETE FROM tries_of_a_day');
        exec('chmod -R u+rwX '.escapeshellarg($this->folder).' && rm -r '.escapeshellarg($this->folder));
    }

    public function testTheResultOfAFlightIsKept(): void
    {
        $ids = [$this->send('finish 4321'), $this->send('length', 300_000), $this->send('refuse')];
        self::assertSame([], $this->fly());
        $row = $this->row($ids[0]);
        self::assertSame(['asks', 'finished', 90, '[[92,100],[3000,90]]', 4321, 'first', 'a flight', 1], [$row['state'], $row['outcome'], $row['hp'], $row['gates'], $row['ms'], $row['verdict'], $row['recording'], $row['starts']]);
        self::assertSame(300_000, $this->row($ids[1])['ms'], 'A pipe holds less than this brain at once.');
        self::assertSame(['could_not_fly', null, null], [$this->row($ids[2])['state'], $this->row($ids[2])['verdict'], $this->row($ids[2])['brain']]);
        self::assertSame([], $this->fly());
        self::assertSame(3, $this->flown(), 'Each one flies once.');
    }

    /** Otherwise three of those would cost a good bot its try. */
    public function testTheDatabaseMayHangUpDuringAFlight(): void
    {
        $id = $this->send('sleep 1500');
        $this->entities->getConnection()->executeStatement('SET SESSION wait_timeout = 1');
        self::assertSame([], $this->fly(new Engine($this->site, \dirname(__DIR__))));
        self::assertSame(['asks', 1], $this->state($id));
    }

    /** Node must not tell anything through these either. Each limit is the system's own, so it counts even if PHP is gone. */
    public function testNodeStartsWithItsLimitsAndWithoutAnySetting(): void
    {
        $id = $this->send('look');
        $this->fly(new Engine($this->site, \dirname(__DIR__), self::NODE));
        $saw = json_decode($this->row($id)['recording'], true);
        self::assertLimits($saw, 1);
    }

    /** Only this PHP process loses the right to raise its core limit. */
    #[RunInSeparateProcess]
    #[PreserveGlobalState(false)]
    #[TestWith(['darwins-drones-preprod'])]
    #[TestWith(['darwins-drones-production'])]
    public function testAZeroHardCoreLimitRequiresTheFilterOnBothSites(string $site): void
    {
        $this->site = new Site("$this->folder/$site/releases/one");
        self::assertFalse($this->engine()->filteredCrashReports, 'Use one byte whenever possible.');
        self::assertTrue(posix_setrlimit(\POSIX_RLIMIT_CORE, 0, 0));
        $engine = new Engine($this->site, \dirname(__DIR__), self::NODE);
        self::assertTrue($engine->filteredCrashReports);
        self::assertSame('v24.24.0', $engine->practice()['node']);
        $saw = json_decode($engine->fly($this->race()->id, 'look')->recording, true);
        self::assertSame('00000000', $saw['filter']);
        self::assertLimits($saw, 0);

        $limits = (new \ReflectionMethod(Engine::class, 'limits'))->invoke($engine);
        self::assertSame(['', 1], self::start(str_replace('/proc/self/coredump_filter', '/no/such/filter', $limits)));
        self::assertSame(['', 1], self::start(str_replace('printf 0', 'printf 1', $limits)));
    }

    private static function assertLimits(array $saw, int $core): void
    {
        $script = \dirname(__DIR__).'/bin/fly.mjs';
        self::assertSame(['--max-old-space-size=64', '--wasm-max-mem-pages=1024', '--permission', '--allow-fs-read=.', "--allow-fs-read=$script", $script], \array_slice($saw['arguments'], 3));
        self::assertSame([], $saw['environment']);
        self::assertSame([], preg_grep('~^(pipe:|anon_inode:|/dev/null$|$)~', $saw['open'], \PREG_GREP_INVERT), 'No lock, no connection to the database, and no file of the job.');
        foreach (['Max cpu time' => 10, 'Max data size' => 1_000_000_000, 'Max file size' => 0, 'Max core file size' => $core] as $limit => $value) {
            self::assertMatchesRegularExpression("/^$limit +$value +$value /m", $saw['limits']);
        }
    }

    /** Otherwise Node would start with the lock and the connection to the database still open. */
    public function testWithoutAListOfTheOpenFilesNothingStarts(): void
    {
        $limits = (new \ReflectionMethod(Engine::class, 'limits'))->invoke($this->engine());
        self::assertSame(['started', 0], self::start($limits));
        self::assertSame(['', 1], self::start(str_replace('/proc/self/fd', '/no/such/folder', $limits)));
    }

    /** @return array{string, int} */
    private static function start(array $command): array
    {
        return [exec(implode(' ', array_map(escapeshellarg(...), [...$command, '/bin/echo', 'started'])).' 2> /dev/null', result_code: $exit), $exit];
    }

    /** A second layer, in case that a brain ever gets the engine to run something else. */
    public function testNodeOpensNothingButTheScriptAndTheFolderOfTheRace(): void
    {
        $id = $this->send('break');
        self::assertSame([], $this->fly(new Engine($this->site, \dirname(__DIR__))));
        self::assertSame(['done', 'done', ...array_fill(0, 7, 'ERR_ACCESS_DENIED')], json_decode($this->row($id)['recording']));
    }

    /** All of these are crashes. One harmless flight is enough for all of them. */
    public function testAFlightThatBreaksOffGetsAnotherTurnAndHoldsUpNobody(): void
    {
        $ways = ['throw', 'abort', 'dump', 'never', 'eat', 'grow', 'hoard', 'shout', 'rubbish', 'half', 'print'];
        $ids = array_map($this->send(...), $ways);
        $last = $this->send('finish');
        self::assertSame(array_map(static fn (Uuid $id): string => "The flight of the entry $id broke off. It gets another turn.", $ids), $this->fly());
        self::assertSame('asks', $this->row($last)['state']);
        foreach ($ids as $i => $id) {
            self::assertSame(['waiting', 1, null], [$this->row($id)['state'], $this->row($id)['starts'], $this->row($id)['recording']], $ways[$i]);
        }
        self::assertSame(1, $this->flown('harmless'));
        self::assertSame([], glob('/tmp/core*'));
    }

    public function testAfterThreeStartsTheTryIsUsedUp(): void
    {
        $id = $this->send('throw');
        for ($run = 1; $run < 3; ++$run) {
            self::assertSame(["The flight of the entry $id broke off. It gets another turn."], $this->fly());
            self::assertSame(['waiting', $run], $this->state($id));
        }
        self::assertSame(["The flight of the entry $id broke off 3 times, so this try is used up."], $this->fly());
        self::assertSame([], $this->fly());
        self::assertSame(['crashed', 3, null], [$this->row($id)['state'], $this->row($id)['starts'], $this->row($id)['brain']]);
        self::assertSame([3, 3], [$this->flown('throw'), $this->flown('harmless')], 'The harmless one flies again in each run.');
    }

    /** The job itself was stopped each time, so nobody has seen why. Only a harmless brain can tell. */
    public function testThreeStartsWithoutAVerdictNeedNoFourth(): void
    {
        $stopped = $this->send('finish');
        $broken = $this->send('finish', race: $other = $this->race(breaks: true, opens: '2031-04-01'));
        $this->entities->getConnection()->executeStatement('UPDATE attempt SET starts = 3');
        self::assertSame([
            "No bot can fly in the race $other->id, so its entries wait. Even a harmless brain breaks off there.",
            "The flight of the entry $stopped broke off 3 times, so this try is used up.",
        ], $this->fly());
        self::assertSame([['crashed', 3], ['waiting', 2]], [$this->state($stopped), $this->state($broken)]);
        self::assertSame(0, $this->flown('finish'));
    }

    /** No player pays for that, and another race goes on. */
    public function testIfEvenAHarmlessBrainBreaksOffTheHostIsToBlame(): void
    {
        $broken = $this->race(breaks: true, opens: '2031-04-01');
        $ids = [$this->send('finish', race: $broken), $this->send('finish', race: $broken)];
        $other = $this->send('finish');
        self::assertSame(["No bot can fly in the race $broken->id, so its entries wait. Even a harmless brain breaks off there."], $this->fly());
        self::assertSame([['waiting', 0], ['waiting', 0], ['asks', 1]], array_map($this->state(...), [...$ids, $other]));
        self::assertSame([1, 1], [$this->flown('finish', $broken), $this->flown('harmless', $broken)], 'The rest of its queue waits for the next minute.');
        $this->fly();
        self::assertSame(['waiting', 0], $this->state($ids[0]), 'However often that happens.');
    }

    /** The engine refuses any other size. Then no crash would ever count, and one bot could hold up its race for good. */
    public function testTheHarmlessBrainIsAsLongAsTheOneThatBrokeOff(): void
    {
        $id = $this->send('throw', 700, $this->race(opens: '2031-04-01', size: 700));
        self::assertSame(["The flight of the entry $id broke off. It gets another turn."], $this->fly());
        self::assertSame(['waiting', 1], $this->state($id));
    }

    /** What the player sees tells nothing about how long she flew. A crash that takes long would tell where a wall is. */
    #[TestWith(['finish', 1])]
    #[TestWith(['refuse', 1])]
    #[TestWith(['throw', 2])] // The harmless one takes its own.
    #[TestWith(['sleep 1100', 2])]
    #[TestWith(['finish', 2, 2])]
    #[TestWith(['sleep 1100', 2, 2])]
    #[TestWith(['throw', 4, 2])]
    public function testEveryFlightTakesTheFullSecondsOfItsRace(string $brain, int $seconds, int $each = 1): void
    {
        $id = $this->send($brain, race: $this->race(opens: '2031-04-01', seconds: $each));
        $this->entities->getConnection()->executeStatement('UPDATE attempt SET starts = 2');
        $began = microtime(true);
        $this->fly(new Engine($this->site, \dirname(__DIR__)));
        self::assertNotSame('waiting', $this->row($id)['state']);
        $took = microtime(true) - $began;
        self::assertGreaterThanOrEqual($seconds, $took);
        self::assertLessThan($seconds + .5, $took);
    }

    /** The minute is chosen before the flight, so a longer one shows no later. */
    #[TestWith(['12:00:00', '12:00:01', '12:01'])]
    #[TestWith(['12:00:34', '12:00:35', '12:01'])]
    #[TestWith(['12:00:34', '12:00:56', '12:01'])]
    #[TestWith(['12:00:58', '12:00:59', '12:02'])]
    #[TestWith(['12:00:58', '12:01:00', '12:02'])]
    #[TestWith(['12:00:58', '12:01:20', '12:02'])]
    #[TestWith(['12:00:35', '12:00:36', '12:02'])]
    #[TestWith(['12:00:34', '12:01:00', '12:02'])]
    #[TestWith(['12:00:00', '12:07:30', '12:08'])]
    public function testAResultShowsFromTheNextFullMinuteOn(string $began, string $ended, string $shown): void
    {
        self::assertEquals(new \DateTimeImmutable("2031-05-10 $shown"), Flights::shownAt(strtotime("2031-05-10 $began"), strtotime("2031-05-10 $ended")));
    }

    #[TestWith(['finish'])]
    #[TestWith(['refuse'])]
    public function testThePlayerNoticesNothingBeforeThatMinute(string $brain): void
    {
        $id = $this->send($brain);
        $before = time();
        $this->fly();
        $shown = strtotime($this->row($id)['shown_at']);
        self::assertSame(0, $shown % 60);
        self::assertGreaterThan(time(), $shown);
        self::assertLessThanOrEqual($before + 86, $shown);
    }

    /** The next minute has its own emails first. */
    public function testNoFlightStartsLate(): void
    {
        $this->send('finish');
        self::assertSame([], $this->fly(began: time() - 35));
        self::assertSame(0, $this->flown());
        $second = $this->send('finish');
        $this->fly(began: time() - 34);
        self::assertSame([1, 'waiting'], [$this->flown(), $this->row($second)['state']], 'The rest of the queue keeps its place.');
    }

    /** The thirty seconds of flights don't count how long the database needs between them. */
    public function testAfterASlowDatabaseNoFlightStartsLateEither(): void
    {
        $ids = [$this->send('finish'), $this->send('finish')];
        $slow = proc_open(['php', '-r', <<<'PHP'
            $database = new PDO('mysql:host='.getenv('DATABASE_HOST').';dbname='.getenv('DATABASE_NAME'), getenv('DATABASE_USER'), getenv('DATABASE_PASSWORD'));
            $database->beginTransaction();
            $database->query('SELECT id FROM player FOR UPDATE')->fetchAll();
            echo "locked\n";
            sleep(3);
            PHP], [1 => ['pipe', 'w']], $pipes);
        self::assertSame("locked\n", fgets($pipes[1]));
        $this->fly(began: time() - 32); // Three seconds are left.
        proc_close($slow);
        self::assertSame(['asks', 'waiting'], array_map(fn (Uuid $id): string => $this->row($id)['state'], $ids));
    }

    /** Otherwise a second account could measure the flight before its own. */
    public function testTheOrderAloneDecidesWhoFliesInThisRun(): void
    {
        $race = $this->race(opens: '2031-04-01', seconds: 2);
        $ids = array_map(fn (string $brain): Uuid => $this->send($brain, race: $race), ['finish', 'sleep 1000', 'refuse', 'finish']);
        $short = $this->send('finish');
        $this->fly(new Engine($this->site, \dirname(__DIR__)), time() - 28); // Seven seconds are left, or six.
        self::assertSame(['asks', 'asks', 'could_not_fly', 'waiting', 'waiting'], array_map(fn (Uuid $id): string => $this->row($id)['state'], [...$ids, $short]), 'The short one overtakes nobody.');
    }

    public function testOneRunHasThirtySecondsOfFlights(): void
    {
        $this->send('finish', race: $race = $this->race(opens: '2031-04-01', seconds: 31));
        $this->fly(began: time() + 60);
        self::assertSame(0, $this->flown('finish', $race));
    }

    /** For example app:check, which the owner can start at any time. */
    public function testOnlyOneFlightIsInTheAir(): void
    {
        $this->send('finish');
        mkdir($this->site->shared, 0700, true);
        $other = proc_open(['flock', $this->site->shared.'/flight', 'sh', '-c', 'echo flying; exec sleep 1.5'], [1 => ['pipe', 'w']], $pipes);
        self::assertSame("flying\n", fgets($pipes[1]));
        $began = microtime(true);
        $this->fly();
        self::assertGreaterThan(1.4, microtime(true) - $began);
        proc_close($other);
    }

    /** It uses no computing time, so the system's limit never stops it. */
    public function testAFlightThatOnlyWaitsEndsByTheClock(): void
    {
        $id = $this->send('sleep 60000');
        $began = microtime(true);
        $this->fly();
        self::assertLessThan(6, microtime(true) - $began);
        self::assertSame(['waiting', 1], $this->state($id));
    }

    /** Otherwise the next minute's job could fly a second one beside it, without end. One that only waits uses no computing time. */
    #[TestWith(['never'])]
    #[TestWith(['sleep 60000'])]
    public function testTheSystemEndsAFlightWhosePhpIsGone(string $brain): void
    {
        $code = 'require "vendor/autoload.php"; (new App\Challenge\Engine(new App\Site($argv[1]), getcwd(), $argv[4], 1))->fly(Symfony\Component\Uid\Uuid::fromString($argv[2]), $argv[3]);';
        $php = proc_open(['php', '-r', $code, "$this->folder/releases/one", (string) $this->race->id, $brain, self::NODE], [], $pipes, \dirname(__DIR__));
        for ($i = 0; $i < 500 && !$this->flown(); ++$i) {
            usleep(10_000);
        }
        proc_terminate($php, 9);
        proc_close($php);
        $lock = escapeshellarg($this->site->shared.'/flight');
        exec("flock --nonblock $lock true", result_code: $flies);
        self::assertSame(1, $flies, 'It still flies, and keeps the next one waiting.');
        exec("flock --timeout 5 $lock true", result_code: $flies);
        self::assertSame(0, $flies, 'Its time is up.');
    }

    /** Then nothing counts, and the log says what to look at. It never quotes Node, which might quote the cave. */
    public function testWithoutItsFilesNoBotFlies(): void
    {
        $folder = "{$this->site->races}/{$this->race->id}";
        $id = $this->send('finish');
        foreach ([
            'Its folder in shared/challenge is missing, or others may open it.' => ["chmod 750 $folder", "chmod 701 $folder", "mv $folder $folder.gone"],
            'Node starts, but a file in its folder in shared/challenge is missing or broken.' => ["rm $folder/cave.json", "echo $this->secret > $folder/cave.json", "rm $folder/dd_web.mjs", "echo $this->secret > $folder/dd_web.mjs", "rm $folder/dd_web_bg.wasm"],
        ] as $why => $faults) {
            foreach ($faults as $fault) {
                exec("cp -a $folder $this->folder/before && $fault");
                self::assertSame(["No bot can fly in the race {$this->race->id}, so its entries wait. $why"], $this->fly(), $fault);
                self::assertSame(['waiting', 0], $this->state($id));
                exec("rm -rf $folder $folder.gone && mv $this->folder/before $folder");
            }
        }
        self::assertSame([], $this->fly());
        self::assertSame(['asks', 1], $this->state($id));
    }

    public function testNoCrashReportAndNoFileHoldsTheCave(): void
    {
        $this->send('write');
        $this->send('dump');
        $this->send('abort');
        $this->fly();
        self::assertStringNotContainsString($this->secret, (string) shell_exec("grep -rl $this->secret /tmp /var/www ".\dirname(__DIR__).'/var 2> /dev/null | grep -v /cave.json$'));
        self::assertSame(['cave.json'], array_values(array_map(basename(...), array_filter(glob("{$this->site->races}/{$this->race->id}/*cave*"), filesize(...)))));
    }

    /** Its lock is there. Without that, two flights could be in the air. */
    public function testWithoutItsSharedFolderNoBotFlies(): void
    {
        $id = $this->send('finish');
        mkdir($this->site->shared, 0500);
        self::assertSame(["No bot can fly in the race {$this->race->id}, so its entries wait. The server can't write in its shared folder."], $this->fly());
        self::assertSame([['waiting', 0], 0], [$this->state($id), $this->flown()]);
    }

    #[TestWith(['/no/node', 'There is no Node at NODE_BIN.'])]
    #[TestWith(['/bin/true', "Node is there, but it can't start within its limits. It has to be Node 24."])]
    public function testWithoutNodeNoBotFlies(string $node, string $why): void
    {
        $engine = new Engine($this->site, \dirname(__DIR__), $node, 1);
        $this->send('finish');
        self::assertSame(["No bot can fly in the race {$this->race->id}, so its entries wait. $why"], $this->fly($engine));
        $this->expectExceptionObject(new CantFly($why));
        $engine->practice();
    }

    private function engine(): Engine
    {
        return new Engine($this->site, \dirname(__DIR__), self::NODE, 2); // Seconds instead of ten. One is too short for Node's start on a busy computer.
    }

    /** @return list<string> */
    private function fly(?Engine $engine = null, ?int $began = null): array
    {
        return iterator_to_array((new Flights($this->attempts, $engine ?? $this->engine()))->flyWaiting($began ?? time()), false);
    }

    /** From a new player each time, in the order of the calls. The first word of the brain is for the pretend engine. */
    private function send(string $brain, int $size = 100, ?Race $race = null): Uuid
    {
        static $second = 0;
        $this->entities->persist($player = new Player(new SignUp('racer-'.bin2hex(random_bytes(8)).'@example.test', 'none')));
        $this->entities->flush();
        $race ??= $this->race;
        $attempt = $this->attempts->enter($player, 'usual', str_pad("$brain\0", $size, 'x'), 'pip', $race->opensAt->modify('+'.++$second.' seconds'));
        self::assertInstanceOf(Attempt::class, $attempt);

        return $attempt->id;
    }

    /** @param ?int $size of its brains in bytes. Any will do without it. */
    private function race(bool $breaks = false, string $opens = '2031-05-01', ?int $size = null, int $seconds = 1): Race
    {
        $opens = new \DateTimeImmutable($opens);
        $this->entities->persist($race = new Race($opens, $opens->modify('+1 month'), 'usual', $seconds));
        $this->entities->flush();
        mkdir($folder = "{$this->site->races}/$race->id", 0700, true);
        exec('cp '.__DIR__."/engine/dd_web* $folder");
        file_put_contents("$folder/cave.json", json_encode(['breaks' => $breaks, 'brainBytes' => $size, 'walls' => $this->secret]));

        return $race;
    }

    /** How many flights of this kind the race has seen. */
    private function flown(string $kind = '*', ?Race $race = null): int
    {
        return \count(glob("{$this->site->races}/".($race ?? $this->race)->id."/$kind-*", \GLOB_ONLYDIR));
    }

    /** @return array<string, mixed> */
    private function row(Uuid $id): array
    {
        return $this->entities->getConnection()->fetchAssociative('SELECT * FROM attempt WHERE id = ?', [$id->toBinary()]);
    }

    /** @return array{string, int} */
    private function state(Uuid $id): array
    {
        return [$this->row($id)['state'], $this->row($id)['starts']];
    }
}

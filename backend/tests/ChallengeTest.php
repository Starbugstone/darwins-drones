<?php

namespace App\Tests;

use App\Account\Garage;
use App\Account\OwnData;
use App\Account\Role;
use App\Challenge\Attempts;
use App\Challenge\Division;
use App\Challenge\Outcome;
use App\Challenge\Races;
use App\Challenge\Refusal;
use App\Challenge\Result;
use App\Challenge\State;
use App\Challenge\Tries;
use App\Challenge\View;
use App\Entity\Attempt;
use App\Entity\Player;
use App\Entity\Race;
use App\Entity\SignUp;
use App\Http\Fields;
use App\Http\PlayerFields;
use App\Kernel;
use App\Settings;
use App\Site;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Uid\Uuid;

/** The rules of the monthly challenge, with made-up results. Nothing flies here, and no request leads here yet. FlightsTest has the flights. */
final class ChallengeTest extends TestCase
{
    /** Neither text nor empty, like a real one. */
    private const FLIGHT = "flight\0\xff'";

    private EntityManagerInterface $entities;
    private Attempts $attempts;
    private Race $race;
    private Player $player;
    /** @var list<string> the attempts in the order in which they were sent */
    private array $sent = [];

    protected function setUp(): void
    {
        date_default_timezone_set('UTC'); // As on the host. The container has the time of Paris.
        $kernel = new Kernel('prod', false);
        $kernel->boot();
        $this->entities = $kernel->getContainer()->get('doctrine')->getManager();
        $this->attempts = $this->attempts();
        $this->race = $this->race('2031-05-01', '2031-06-01');
        $this->player = $this->player();
    }

    /** Only this class and FlightsTest have races in this database. They run one after the other. */
    protected function tearDown(): void
    {
        $this->entities->getConnection()->executeStatement('DELETE FROM race');
        $this->entities->getConnection()->executeStatement('DELETE FROM tries_of_a_day');
    }

    public function testDivisionsShareTriesButNeverReplaceOneAnother(): void
    {
        $now = self::at('2031-05-10 01:00');
        $this->fly(self::finished(2042), answer: true);
        $normal = $this->attempts->enter($this->player, 'motion 7', random_bytes(100), 'miso', $now, Division::Normal);
        self::assertInstanceOf(Attempt::class, $normal);
        $this->attempts->record($normal->id, self::failed(2, 1), self::FLIGHT, $now);
        self::assertTrue($this->attempts->answer($this->player, $normal->id, true, $now));
        $page = $this->view()->of($this->player, $now);
        self::assertSame(3, $page['triesLeft']);
        self::assertSame('normal', $page['race']['saved']['division']);
        self::assertSame([['place' => 1, 'drone' => 'miso', 'time' => null, 'gates' => 2, 'hp' => 0]], $page['race']['normal']);
        self::assertSame([['place' => 1, 'drone' => 'pip', 'time' => 2.04, 'gates' => 1, 'hp' => 100]], $page['race']['advanced']);
        $this->fly(self::finished(1011), '2031-05-11');
        $this->attempts->answerForTheAbsent(self::at('2031-06-02'));
        $last = $this->view()->of($this->player, self::at('2031-06-02'))['lastRace'];
        self::assertSame($page['race']['normal'], $last['normal']);
        self::assertSame([1.01], array_column($last['advanced'], 'time'));
    }

    public function testFailedRunsShareAPlaceUntilTheRaceIsSettled(): void
    {
        $this->fly(self::failed(1, 5), '2031-05-10', drone: 'zip', answer: true);
        $this->fly(self::failed(1, 15), '2031-05-11', player: $this->player(), answer: true);
        $open = $this->view()->of($this->player, self::at('2031-05-12'))['race']['advanced'];
        self::assertSame([1, 1], array_column($open, 'place'));
        self::assertSame(['zip', 'pip'], array_column($open, 'drone'));
        $last = $this->view()->of($this->player, self::at('2031-06-02'))['lastRace']['advanced'];
        self::assertSame([1, 2], array_column($last, 'place'));
        self::assertSame(['pip', 'zip'], array_column($last, 'drone'));
    }

    public function testFiveTriesADayAndFiveMoreFromMidnightOn(): void
    {
        $this->fly(self::failed(0), '2031-05-09 23:59:59', answer: true);
        for ($i = 0; $i < 4; ++$i) {
            $this->fly(self::failed(0), '2031-05-10 00:00:00');
        }
        $this->fly(self::failed(0), '2031-05-10 23:59:58', drone: 'another');
        self::assertSame(Refusal::NoTriesLeft, $this->send('2031-05-10 23:59:59'));
        self::assertSame(Refusal::NoTriesLeft, $this->send('2031-05-10 23:59:59', drone: 'another'));
        self::assertInstanceOf(Attempt::class, $this->send('2031-05-10 12:00:00', player: $this->player()), 'Each player has five.');
        self::assertInstanceOf(Attempt::class, $this->send('2031-05-11 00:00:00'));
        self::assertCount(7, $this->rows(), 'A refused one leaves nothing.');
    }

    /** A second request at the same moment has just sent a bot, and isn't finished yet. */
    public function testTwoAtTheSameMomentCantBothFly(): void
    {
        $this->fly(self::failed(0), answer: true);
        $other = $this->meanwhile(
            "SELECT id FROM player WHERE id = 0x{$this->hex()} FOR UPDATE",
            "INSERT INTO attempt (id, race_id, player_id, sent_at, drone, fingerprint, state) SELECT UNHEX(MD5(RAND())), race_id, player_id, sent_at, drone, 'other', 'waiting' FROM attempt WHERE player_id = 0x{$this->hex()} LIMIT 1",
        );
        self::assertSame(Refusal::StillFlying, $this->send());
        self::assertSame(0, proc_close($other));
        self::assertCount(2, $this->rows());
    }

    /** Most mailboxes also get what is sent to pip+anything, so one person could have any number of accounts. */
    public function testTheTriesCountForTheMailbox(): void
    {
        $pip = 'pip-'.bin2hex(random_bytes(8));
        $players = array_map($this->player(...), ["$pip@example.test", "$pip+1@example.test", "$pip+another@example.test"]);
        for ($i = 0; $i < 4; ++$i) {
            $this->fly(self::failed(0), player: $players[$i % 2], answer: $i < 2 ? true : null);
        }
        $this->entities->getConnection()->executeStatement('DELETE FROM player WHERE id = ?', [$players[1]->getId()->toBinary()]);
        $players[1] = $this->player("$pip+1@example.test");
        $this->fly(self::failed(0), player: $players[1], answer: true);
        foreach ($players as $player) {
            self::assertSame(Refusal::NoTriesLeft, $this->send(player: $player), 'Neither a new account nor another name for the mailbox brings new tries.');
        }
        self::assertInstanceOf(Attempt::class, $this->send(player: $this->player("$pip-1@example.test")), 'This is another mailbox.');
        self::assertInstanceOf(Attempt::class, $this->send('2031-05-11', player: $players[2]));
        $this->race('2031-05-10', '2031-06-01');
        self::assertInstanceOf(Attempt::class, $this->send(player: $players[0]), 'Another race has tries of its own.');
    }

    /** The other account has just used the fifth try of their mailbox, and isn't finished yet. */
    public function testTwoAccountsCantBothSendTheFifth(): void
    {
        for ($i = 0; $i < 4; ++$i) {
            $this->fly(self::failed(0), answer: 0 === $i ? true : null);
        }
        $other = $this->meanwhile('UPDATE tries_of_a_day SET used = used + 1');
        self::assertSame(Refusal::NoTriesLeft, $this->send());
        self::assertSame(0, proc_close($other));
        self::assertSame([['used' => 5, 'refused' => 0]], $this->tries());
        self::assertCount(4, $this->rows());
    }

    /** It stays after the account is gone, so it may not say whose it was. */
    public function testTheCountOfTriesNamesNobodyAndGoesAfterTwoDays(): void
    {
        $this->fly(self::failed(0), '2031-05-10 00:00:00', answer: true);
        $this->fly(self::failed(0), '2031-05-11 23:59:59');
        $counts = array_column($this->entities->getConnection()->fetchAllAssociative('SELECT whose FROM tries_of_a_day'), 'whose');
        self::assertCount(2, array_unique($counts), 'Not even two days of the same player look alike.');
        self::assertSame($counts, preg_grep('/^[0-9a-f]{64}$/D', $counts));
        $words = ["{$this->race->id} 2031-05-10 {$this->player->getUserIdentifier()}", $this->player->getUserIdentifier()];
        self::assertSame([], array_intersect($counts, array_map(static fn (string $word) => hash('sha256', $word), $words)), 'Nobody can try out addresses without the secret.');

        foreach (['2031-05-11 23:59:59' => 2, '2031-05-12 00:00:00' => 1, '2031-05-12 23:59:59' => 1, '2031-05-13 00:00:00' => 0] as $now => $left) {
            $this->triesOfADay()->removeOld(self::at($now));
            self::assertCount($left, $this->tries(), $now);
        }
    }

    /** Its flight would be the same, so it costs no try. The server still knows it after the brain is gone. */
    public function testTheSameBrainFliesOnlyOnceInARace(): void
    {
        $brain = random_bytes(100);
        $this->fly(self::finished(3000), brain: $brain, answer: true);
        self::assertSame([$brain, hash('sha256', "pip\0$brain")], [$this->rows()[0]['brain'], $this->rows()[0]['fingerprint']]);
        $this->fly(self::finished(2000), answer: true);
        self::assertNull($this->rows()[0]['brain']);
        self::assertSame(Refusal::SameBrain, $this->send(brain: $brain));
        self::assertSame(Refusal::SameBrain, $this->send('2031-05-30', brain: $brain));
        self::assertCount(2, $this->rows());
        $this->fly(self::finished(3000), brain: $brain, drone: 'another');
        self::assertInstanceOf(Attempt::class, $this->send(brain: $brain, player: $this->player()), 'Another player can have the same one.');
        $this->race('2031-06-01', '2031-07-01');
        self::assertInstanceOf(Attempt::class, $this->send('2031-06-01', brain: $brain));
    }

    public function testTheNextTryWaitsForTheResultAndForTheAnswer(): void
    {
        $attempt = $this->send();
        self::assertSame(Refusal::StillFlying, $this->send());
        $this->attempts->record($attempt->id, self::failed(1), self::FLIGHT, self::at('2031-05-10'));
        self::assertSame(Refusal::AnswerFirst, $this->send());
        self::assertSame(Refusal::AnswerFirst, $this->send('2031-05-11'), 'The question waits for days.');
        self::assertTrue($this->attempts->answer($this->player, $attempt->id, false, self::at('2031-05-11')));
        self::assertInstanceOf(Attempt::class, $this->send('2031-05-11'));
    }

    public function testNobodyCanEnterWhileTheChallengeIsClosed(): void
    {
        foreach (['2031-04-30 23:59:59', '2031-06-01 00:00:00'] as $closed) {
            self::assertSame(Refusal::Closed, $this->send($closed));
        }
        self::assertInstanceOf(Attempt::class, $this->send('2031-05-01 00:00:00'));
        $last = $this->player();
        $this->fly(self::failed(0), '2031-05-31 23:59:59', player: $last);
        $id = $this->send(player: $asked = $this->player())->id;
        $this->attempts->record($id, self::failed(0), self::FLIGHT, self::at('2031-05-10'));

        // The switch, then that of the accounts. Without a line in the settings, the default counts.
        foreach ([['1', '0'], ['0', '1'], ['0', '0'], ['1', '2']] as [$accounts, $challenge]) {
            $this->attempts = $this->attempts($accounts, $challenge);
            self::assertSame(Refusal::Closed, $this->send(player: $last));
            self::assertFalse($this->attempts->answer($asked, $id, true, self::at('2031-05-10')));
        }
        $default = new Settings('prod', false, '1', [], ['SITE_URL' => ''], new Site('/app'));
        $this->attempts = new Attempts($this->entities, $default, new Races($this->entities, $default), $this->triesOfADay());
        self::assertSame(Refusal::Closed, $this->send(player: $last));
        $this->attempts = $this->attempts();
        self::assertTrue($this->attempts->answer($asked, $id, true, self::at('2031-05-10')), 'The question is still there.');
    }

    /** Nobody should open two at once. If it happens, everyone still enters the same one. */
    public function testOfTwoOpenRacesTheLaterOneCounts(): void
    {
        $later = $this->race('2031-05-09', '2031-05-20');
        self::assertSame($later->id, $this->send()->race->id);
        self::assertSame($this->race->id, $this->send('2031-05-20')->race->id);
    }

    /**
     * An admin can see the cave, and remembers it after losing the role. What counts is the database at that moment. The
     * request has read the player earlier, and here it never does so again.
     */
    public function testWhoWasAnAdminDuringTheRaceCantEnter(): void
    {
        $changed = fn (string $when) => $this->entities->createQuery('UPDATE App\Entity\Player p SET p.roleChangedAt = :when WHERE p.id = :id')->setParameter('id', $this->player->getId(), 'uuid')->setParameter('when', self::at($when))->execute();
        $role = fn (Role $new) => $this->entities->getConnection()->executeStatement('UPDATE player SET role = ? WHERE id = ?', [$new->value, $this->player->getId()->toBinary()]);
        $role(Role::Admin);
        $changed('2031-04-01');
        self::assertSame(Refusal::Admin, $this->send());
        $role(Role::Player);
        foreach (['2031-05-09' => false, '2031-05-01 00:00:00' => false, '2031-04-30 23:59:59' => true] as $when => $enters) {
            $changed($when);
            self::assertSame($enters, Refusal::Admin !== $this->send(), $when);
        }
    }

    /** So that the owner can test a race on preprod with one account. */
    public function testASettingLetsAnAdminEnter(): void
    {
        $this->entities->getConnection()->executeStatement("UPDATE player SET role = 'admin', role_changed_at = '2031-05-09' WHERE id = ?", [$this->player->getId()->toBinary()]);
        self::assertSame(Refusal::Admin, $this->send());
        $this->attempts = $this->attempts(admin: '1');
        self::assertInstanceOf(Attempt::class, $this->send());
        self::assertSame(Refusal::StillFlying, $this->send(), 'All other rules stay.');
    }

    public function testABrainOfANewKindWaitsForTheNextRace(): void
    {
        self::assertSame(Refusal::OtherBrainKind, $this->send(kind: 'motion 8'));
        $this->race('2031-06-01', '2031-07-01', 'motion 8');
        self::assertSame(Refusal::OtherBrainKind, $this->send('2031-06-01'));
        self::assertInstanceOf(Attempt::class, $this->send('2031-06-01', kind: 'motion 8'));
    }

    /** So the player is told, and can send another one. Otherwise it would look like a flight without an end. */
    public function testABrainThatTheEngineRefusesBlocksNobodyAndCostsNoTry(): void
    {
        for ($i = 0; $i < 4; ++$i) {
            $id = $this->send(brain: $brain = random_bytes(100))->id;
            $this->attempts->couldNotFly($id, self::at('2031-05-10'));
        }
        self::assertSame(array_fill(0, 4, ['could_not_fly', null]), $this->said());
        self::assertSame(array_fill(0, 4, null), array_column($this->rows(), 'brain'));
        self::assertSame(Refusal::SameBrain, $this->send(brain: $brain), 'The engine would refuse it again.');
        $refused = $this->rows();
        $this->attempts->record($id, self::finished(1), self::FLIGHT, self::at('2031-05-10'));
        $this->attempts->couldNotFly($id, self::at('2031-05-10'));
        self::assertSame($refused, $this->rows());

        for ($i = 0; $i < 5; ++$i) {
            $flown = $this->fly(self::failed(1), answer: 0 === $i ? true : null);
        }
        self::assertSame(Refusal::NoTriesLeft, $this->send());
        $this->attempts->couldNotFly($flown, self::at('2031-05-10'));
        self::assertSame(['not_saved', 'just_as_far'], $this->said()[8], 'It has flown.');
        self::assertSame([['used' => 5, 'refused' => 4]], $this->tries());
        $id = $this->send('2031-05-11')->id;
        $this->entities->getConnection()->executeStatement('DELETE FROM player WHERE id = ?', [$this->player->getId()->toBinary()]);
        $this->attempts->couldNotFly($id, self::at('2031-05-10'));
        self::assertSame([], $this->rows());
    }

    /** They cost nothing, but each takes a turn in the queue and a line in the player's data. The export holds only so many. */
    public function testFiveRefusedBrainsADayAreEnough(): void
    {
        for ($i = 0; $i < 5; ++$i) {
            $this->attempts->couldNotFly($this->send(player: $first ??= $this->player())->id, self::at('2031-05-10'));
        }
        self::assertSame(Refusal::NoTriesLeft, $this->send(player: $first));

        for ($i = 0; $i < 4; ++$i) {
            $this->attempts->couldNotFly($this->send()->id, self::at('2031-05-10'));
        }
        $last = $this->send('2031-05-10 23:59:59')->id;
        self::assertInstanceOf(Attempt::class, $this->send('2031-05-11', player: $other = $this->player()));
        $this->attempts->couldNotFly($last, self::at('2031-05-11')); // By now, it's the next day.
        self::assertSame(0, $this->triesOfADay()->left($this->race->id, $this->player->getUserIdentifier(), self::at('2031-05-10 23:59:59')));
        self::assertInstanceOf(Attempt::class, $this->send('2031-05-11'));
        self::assertSame([[0, 5], [0, 5], [1, 0], [1, 0]], array_map(array_values(...), $this->tries()));
    }

    public function testAFlightThatAlwaysBreaksOffCostsATry(): void
    {
        for ($i = 0; $i < 5; ++$i) {
            $this->attempts->crashed($id = $this->send(brain: $brain = random_bytes(100))->id, self::at('2031-05-10'));
        }
        self::assertSame(array_fill(0, 5, ['crashed', null]), $this->said());
        self::assertSame(array_fill(0, 5, null), array_column($this->rows(), 'brain'));
        self::assertSame(Refusal::NoTriesLeft, $this->send());
        self::assertSame(Refusal::SameBrain, $this->send('2031-05-11', brain: $brain), 'It would only break off again.');

        // What comes too late changes nothing.
        $before = $this->rows();
        $this->attempts->record($id, self::finished(1), self::FLIGHT, self::at('2031-05-10'));
        $this->attempts->couldNotFly($id, self::at('2031-05-10'));
        $this->attempts->putBack($id);
        self::assertNull($this->attempts->start($id));
        self::assertSame($before, $this->rows());
    }

    /** @return iterable<string, array{?Result, ?State, list<string>}> how it flew or why it didn't, and what the player then sees */
    public static function ends(): iterable
    {
        yield 'a better run' => [self::finished(3000), null, ['asks', 'better']];
        yield 'a worse run' => [self::failed(1), null, ['not_saved', 'not_as_far']];
        yield 'a refused brain' => [null, State::CouldNotFly, ['could_not_fly', null]];
        yield 'a crash' => [null, State::Crashed, ['crashed', null]];
    }

    /** The moment at which a flight ends tells how far away a wall is. So the player may not notice it anywhere. */
    #[DataProvider('ends')]
    public function testUntilItsMinuteEverythingSaysThatTheBotStillFlies(?Result $result, ?State $end, array $says): void
    {
        $this->fly(self::failed(1, 500), '2031-05-31 12:00:00', answer: true);
        $id = $this->send('2031-05-31 23:59:00')->id;
        $everything = function (string $when) use ($id): array {
            $now = self::at($when);
            $export = (new OwnData($this->entities, new Garage($this->entities->getConnection())))->export($this->player, $now)['attempts'];

            return [
                'the page' => $this->view()->of($this->player, $now),
                'the export' => [$export[0], $export[1]],
                'the next bot' => $this->attempts->enter($this->player, 'motion 7', 'the next', 'pip', $now),
                'a choice' => $this->attempts->answer($this->player, $id, false, $now),
            ];
        };
        $before = $everything('2031-05-31 23:59:20');
        self::assertSame(['waiting', 3], [$before['the page']['race']['latest']['state'], $before['the page']['triesLeft']]);
        self::assertArrayNotHasKey('brain', $before['the export'][1], 'Whether the server still has it would tell enough.');

        $minute = self::at('2031-06-01 00:00:00');
        match ($end) {
            null => $this->attempts->record($id, $result, self::FLIGHT, $minute),
            State::CouldNotFly => $this->attempts->couldNotFly($id, $minute),
            State::Crashed => $this->attempts->crashed($id, $minute),
        };
        self::assertSame($before, $everything('2031-05-31 23:59:20'), 'Nothing has changed.');
        $last = $everything('2031-05-31 23:59:59');
        self::assertSame([$before['the page'], $before['the export'], Refusal::StillFlying, false], array_values($last));

        $this->attempts->answerForTheAbsent($minute);
        $page = $this->view()->of($this->player, $minute);
        self::assertSame('over', $page['lastRace']['state']);
        self::assertSame('asks' === $says[0] ? 'saved' : $says[0], $page['lastRace']['latest']['state']);
        self::assertSame($says[1], $page['lastRace']['latest']['verdict'] ?? null);
        self::assertSame($page['lastRace']['latest']['state'], (new OwnData($this->entities, new Garage($this->entities->getConnection())))->export($this->player, $minute)['attempts'][1]['state']);
    }

    /** It has the same tries, so they could tell it sooner. */
    public function testAnotherAccountOfTheMailboxWaitsForTheMinuteToo(): void
    {
        $pip = 'pip-'.bin2hex(random_bytes(8));
        [$first, $second, $third] = array_map($this->player(...), ["$pip@example.test", "$pip+1@example.test", "$pip+2@example.test"]);
        for ($i = 0; $i < 3; ++$i) {
            $this->fly(self::failed(0), player: $first, answer: 0 === $i ? true : null);
        }
        [$one, $two] = [$this->send(player: $first)->id, $this->send(player: $second)->id];
        $left = fn (string $when): int => $this->view()->of($third, self::at("2031-05-10 $when"))['triesLeft'];
        $this->attempts->couldNotFly($one, self::at('2031-05-10 12:01:00'), self::at('2031-05-10 12:00:20'));
        self::assertSame([0, 1], [$left('12:00:59'), $left('12:01:00')]);
        self::assertSame(Refusal::NoTriesLeft, $this->send('2031-05-10 12:00:59', player: $third));
        $this->attempts->couldNotFly($two, self::at('2031-05-10 12:02:00'), self::at('2031-05-10 12:00:40'));
        self::assertSame([0, 2], [$left('12:01:59'), $left('12:02:00')]);
        self::assertInstanceOf(Attempt::class, $last = $this->send('2031-05-10 12:02:00', player: $third));
        $this->attempts->couldNotFly($last->id, self::at('2031-05-10 12:04:00'), self::at('2031-05-10 12:03:10'));
        self::assertSame([1, 2], [$left('12:03:59'), $left('12:04:00')], 'Only the last one is new.');
    }

    /** The bots that were sent in the last minutes can still change every place. */
    public function testARaceIsOverOnlyWhenTheLastResultIsThere(): void
    {
        $end = '2031-06-01 00:00:00';
        $state = fn (string $when): ?string => $this->view()->of($this->player, self::at($when))['lastRace']['state'] ?? null;
        $this->fly(self::failed(1), answer: true);
        self::assertSame([null, 'over'], [$state('2031-05-31 23:59:59'), $state($end)]);
        [$better, $worse] = [$this->send('2031-05-31 23:59:59', player: $this->player()), $this->send('2031-05-31 23:59:59', player: $this->player())];
        self::assertSame('last_flights', $state('2031-06-03'), 'The host may have had no Node for days.');
        $this->attempts->couldNotFly($worse->id, self::at('2031-06-01 00:01:00'));
        self::assertSame('last_flights', $state('2031-06-01 00:01:00'));
        $this->attempts->record($better->id, self::failed(1), self::FLIGHT, self::at('2031-06-01 00:02:00'));
        $this->attempts->answerForTheAbsent(self::at('2031-06-01 00:01:59'));
        self::assertSame('last_flights', $state('2031-06-01 00:02:00'), 'This question has to be settled first.');
        $this->attempts->answerForTheAbsent(self::at('2031-06-01 00:02:00'));
        self::assertSame(['last_flights', 'over'], [$state('2031-06-01 00:01:59'), $state('2031-06-01 00:02:00')]);
        $this->attempts = $this->attempts(challenge: '0');
        self::assertSame(['race' => null, 'lastRace' => null, 'triesLeft' => null], $this->view('0')->of($this->player, self::at($end)));
    }

    public function testThePlayerSeesBothRacesTheLastTryAndTheSavedRun(): void
    {
        $empty = ['state' => 'open', 'opensAt' => '2031-05-01T00:00:00Z', 'closesAt' => '2031-06-01T00:00:00Z', 'brainKind' => 'motion 7', 'latest' => null, 'saved' => null, 'normal' => [], 'advanced' => []];
        self::assertSame(['race' => $empty, 'lastRace' => null, 'triesLeft' => 5], $this->view()->of($this->player, self::at('2031-05-10')));
        self::assertSame(['race' => null, 'lastRace' => null, 'triesLeft' => null], $this->view()->of($this->player, self::at('2031-04-30')));
        $this->fly(new Result(Outcome::Finished, 82, [[8392, 100], [17992, 82]], ms: 26_109), '2031-05-10 01:02:03', answer: true);
        $this->fly(self::failed(0, 7_654_321), '2031-05-10 02:02:03', drone: 'another');
        $this->fly(self::finished(1), player: $this->player(), answer: true);

        $page = $this->view()->of($this->player, self::at('2031-05-10 03:00:00'));
        [$saved, $latest] = array_map(static fn (string $id): string => Uuid::fromBinary($id)->toRfc4122(), $this->sent);
        self::assertSame(array_replace($empty, ['latest' => [
            'id' => $latest, 'sentAt' => '2031-05-10T02:02:03Z', 'drone' => 'another', 'division' => 'advanced', 'state' => 'not_saved', 'outcome' => 'destroyed', 'time' => null, 'hp' => 0, 'gates' => [], 'verdict' => 'worse',
        ], 'saved' => [
            'id' => $saved, 'sentAt' => '2031-05-10T01:02:03Z', 'drone' => 'pip', 'division' => 'advanced', 'state' => 'saved', 'outcome' => 'finished', 'time' => 26.1, 'hp' => 82, 'gates' => [['time' => 8.3, 'hp' => 100], ['time' => 17.9, 'hp' => 82]], 'verdict' => 'first',
        ], 'advanced' => [
            ['place' => 1, 'drone' => 'pip', 'time' => 0.0, 'gates' => 1, 'hp' => 100],
            ['place' => 2, 'drone' => 'pip', 'time' => 26.1, 'gates' => 2, 'hp' => 82],
        ]]), $page['race']);
        self::assertSame(3, $page['triesLeft']);
        self::assertNull(Fields::misfit(json_decode(json_encode($page)), PlayerFields::SENT['api_challenge']));

        $this->race('2031-06-01', '2031-07-01', 'motion 8');
        $page = $this->view()->of($this->player, self::at('2031-06-01'));
        self::assertSame(['motion 8', null, null, 5], [$page['race']['brainKind'], $page['race']['latest'], $page['race']['saved'], $page['triesLeft']]);
        self::assertSame(['over', $latest, $saved], [$page['lastRace']['state'], $page['lastRace']['latest']['id'], $page['lastRace']['saved']['id']]);
    }

    /** Otherwise one bad brain could keep all others waiting, minute after minute. */
    public function testAFlightThatBrokeOffWaitsForAllOthers(): void
    {
        [$first, $second, $third] = [$this->player(), $this->player(), $this->player()];
        $brains = array_map(static fn (int $size): string => random_bytes($size), [100, 200, 300]);
        $this->send('2031-05-10 10:00:02', $brains[1], player: $second);
        $this->send('2031-05-10 10:00:03', $brains[2], player: $third);
        $this->send('2031-05-10 10:00:01', $brains[0], player: $first);
        $sizes = [];
        for ($i = 0; $i < 7; ++$i) {
            $next = $this->attempts->next();
            $sizes[] = [$next['size'], $next['starts']];
            self::assertSame($brains[$next['size'] / 100 - 1], $this->attempts->start($next['id']));
        }
        self::assertSame([[100, 0], [200, 0], [300, 0], [100, 1], [200, 1], [300, 1], [100, 2]], $sizes);
        $this->attempts->putBack($next['id']);
        self::assertSame([100, 2], [$this->attempts->next()['size'], $this->attempts->next()['starts']], "It wasn't the brain's fault, so it keeps its place.");
        $this->send('2031-05-10 10:00:04', random_bytes(400), player: $this->player());
        self::assertSame(400, $this->attempts->next()['size'], 'A new one never waits for them.');
    }

    /** Then the others still fly, for example in the month after. */
    public function testARaceWhoseFlightsCantStartKeepsNoOtherWaiting(): void
    {
        $this->send(brain: 'first');
        $this->race('2031-06-01', '2031-07-01');
        $this->send('2031-06-01', 'another race');
        self::assertTrue($this->race->id->equals($this->attempts->next()['race']));
        self::assertSame(\strlen('another race'), $this->attempts->next($this->race->id)['size']);
        self::assertNull($this->attempts->next($this->race->id, $this->attempts->next($this->race->id)['id']), 'An attempt can have had its turn too.');
    }

    /** @return iterable<string, array{Result, Result, string, string}> the better one, the other one, and what the player hears after each if the other was saved */
    public static function pairs(): iterable
    {
        yield 'a faster finish' => [self::finished(3000, 1), self::finished(3001, 100), 'better', 'worse'];
        yield 'as fast, with more health' => [self::finished(3000, 51), self::finished(3000, 50), 'better', 'worse'];
        yield 'any finish and a failed flight' => [self::finished(9000, 1), self::failed(9, 999_999, 100), 'better', 'worse'];
        yield 'one more gate' => [self::failed(3, 0, 0), self::failed(2, 999_999, 100), 'better', 'worse'];
        yield 'further along the way' => [self::failed(2, 1_234_568, 0), self::failed(2, 1_234_567, 100), 'further', 'not_as_far'];
        yield 'further before the first gate' => [self::failed(0, 1), self::failed(0, 0), 'further', 'not_as_far'];
        yield 'just as far, with more health' => [self::failed(2, 5, 1), self::failed(2, 5, 0), 'just_as_far', 'just_as_far'];
    }

    #[DataProvider('pairs')]
    public function testOnlyABetterRunAsks(Result $better, Result $other, string $says, string $saysOther): void
    {
        $this->fly($other, answer: true);
        $this->fly($better);
        self::assertSame([['saved', 'first'], ['asks', $says]], $this->said());

        $this->player = $this->player();
        $this->fly($better, answer: true);
        $this->fly($other);
        self::assertSame([['saved', 'first'], ['not_saved', $saysOther]], $this->said());
    }

    /** Then the one that was sent first is ahead. */
    #[TestWith([true, 'equal'])]
    #[TestWith([false, 'just_as_far'])]
    public function testARunThatIsExactlyAsGoodDoesntAsk(bool $finished, string $says): void
    {
        $result = $finished ? self::finished(3000) : self::failed(2, 1_234_567);
        $this->fly($result, answer: true);
        $this->fly($result);
        self::assertSame([['saved', 'first'], ['not_saved', $says]], $this->said());
    }

    /** The word is about the run that was saved at that time. Later ones must not add to what the player knows. */
    public function testTheSavedRunChangesOnlyIfThePlayerSaysSo(): void
    {
        [$first, $worse, $declined, $better] = [self::failed(2, 500), self::failed(2, 400), self::failed(2, 600), self::failed(2, 550)];
        $id = $this->fly($first, answer: true);
        $this->fly($worse);
        $this->fly($declined, answer: false);
        self::assertSame([['saved', 'first'], ['not_saved', 'not_as_far'], ['not_saved', 'further']], $this->said());
        self::assertSame(['brain', null, null], array_map(static fn (array $row) => null === $row['brain'] ? null : 'brain', $this->rows()));
        self::assertSame([self::FLIGHT, null, null], array_column($this->rows(), 'recording'));

        $last = $this->fly($better);
        self::assertSame([['saved', 'first'], ['asks', 'further']], [$this->said()[0], $this->said()[3]]);
        self::assertSame(self::FLIGHT, $this->rows()[3]['recording'], 'The player may still want to keep it.');
        self::assertFalse($this->attempts->answer($this->player(), $last, true, self::at('2031-05-10')), "It's someone else's.");
        self::assertTrue($this->attempts->answer($this->player, $last, true, self::at('2031-05-10')));
        $after = $this->rows();
        self::assertSame([['not_saved', 'first'], ['not_saved', 'not_as_far'], ['not_saved', 'further'], ['saved', 'further']], $this->said());
        self::assertSame([null, null, null, self::FLIGHT], array_column($after, 'recording'));
        self::assertSame([true, true, true, false], array_map(static fn (array $row) => null === $row['brain'], $after));
        self::assertSame([500, 400, 600, 550], array_column($after, 'reached'), 'The results stay.');

        // Nothing of this may happen twice.
        foreach ([$id, $last] as $answered) {
            foreach ([true, false] as $save) {
                self::assertFalse($this->attempts->answer($this->player, $answered, $save, self::at('2031-05-10')));
            }
            $this->attempts->record($answered, self::finished(1), 'other', self::at('2031-05-10'));
        }
        self::assertSame($after, $this->rows());
    }

    public function testAtTheEndTheBetterRunCountsWithoutAnAnswer(): void
    {
        $this->fly(self::failed(1), answer: true);
        $asks = $this->fly(self::failed(2), '2031-05-31 23:59:00');
        $flying = $this->send('2031-05-31 23:59:59', player: $late = $this->player());
        $this->fly(self::failed(5), player: $slow = $this->player(), answer: true);
        $worse = $this->send('2031-05-31 23:59:59', player: $slow);

        $this->attempts->answerForTheAbsent(self::at('2031-05-31 23:59:59'));
        self::assertSame([['saved', 'first'], ['asks', 'better']], $this->said());
        $end = self::at('2031-06-01 00:00:00');
        self::assertFalse($this->attempts->answer($this->player, $asks, false, $end), 'Too late.');
        self::assertSame([['saved', 'first'], ['asks', 'better']], $this->said());
        $this->attempts->answerForTheAbsent($end);
        self::assertSame([['not_saved', 'first'], ['saved', 'better']], $this->said());
        self::assertSame([null, self::FLIGHT], array_column($this->rows(), 'recording'));

        // These were sent in time, and fly after the end.
        $minute = self::at('2031-06-01 00:01:00');
        $this->attempts->record($flying->id, self::failed(0), self::FLIGHT, $minute);
        $this->attempts->record($worse->id, self::failed(4), self::FLIGHT, $minute);
        $this->attempts->answerForTheAbsent(self::at('2031-06-01 00:00:59'));
        self::assertSame([['asks', 'first']], $this->said($late), 'The saved run would tell that the flight is over.');
        $this->attempts->answerForTheAbsent($minute);
        self::assertSame([['saved', 'first']], $this->said($late));
        self::assertSame([['saved', 'first'], ['not_saved', 'worse']], $this->said($slow));
    }

    public function testOneMonthAfterTheRaceOnlySavedRunsStay(): void
    {
        $this->fly(self::failed(1), answer: true);
        $this->fly(self::failed(0));
        $this->send();
        $this->race('2031-06-01', '2031-06-30');
        $this->fly(self::failed(1), '2031-06-10', player: $next = $this->player(), answer: false);
        $this->attempts->removeOld(self::at('2031-06-30 23:59:59'));
        self::assertCount(3, $this->rows());
        $this->attempts->removeOld(self::at('2031-07-01 00:00:00'));
        self::assertSame([['saved', 'first']], $this->said());
        self::assertCount(1, $this->rows($next));
        $this->attempts->removeOld(self::at('2031-07-30 00:00:00'));
        self::assertSame([], $this->rows($next));
        self::assertCount(1, $this->rows());
    }

    /** The emails come after it, and one month can leave thousands. */
    public function testOneRunOfTheJobSettlesAndDeletesOnlySoMany(): void
    {
        for ($i = 0; $i < 3; ++$i) {
            $this->fly(self::failed(1), player: $players[] = $this->player());
        }
        $this->attempts = $this->attempts(atOnce: 2);
        $states = function () use ($players): array {
            $states = array_merge(...array_map(fn (Player $player) => array_column($this->rows($player), 'state'), $players));
            sort($states);

            return $states;
        };
        $this->attempts->answerForTheAbsent(self::at('2031-06-01'));
        self::assertSame(['asks', 'saved', 'saved'], $states());
        $this->attempts->answerForTheAbsent(self::at('2031-06-01'));
        self::assertSame(['saved', 'saved', 'saved'], $states());
        $this->entities->getConnection()->executeStatement("UPDATE attempt SET state = 'not_saved'");
        $this->attempts->removeOld(self::at('2031-07-01'));
        self::assertSame(['not_saved'], $states());
        $this->attempts->removeOld(self::at('2031-07-01'));
        self::assertSame([], $states());
    }

    /** After a month without the job, the same run settles questions and deletes old tries. */
    public function testALateJobDeletesNoBetterRunThatStillWaitsForItsAnswer(): void
    {
        foreach ($players = [$this->player(), $this->player()] as $player) {
            $this->fly(self::failed(1), player: $player, answer: true);
            $this->fly(self::failed(2), player: $player);
        }
        $this->attempts = $this->attempts(atOnce: 1);
        for ($run = 0; $run < 4; ++$run) {
            $this->attempts->answerForTheAbsent(self::at('2031-08-01'));
            $this->attempts->removeOld(self::at('2031-08-01'));
        }
        foreach ($players as $player) {
            self::assertSame([['saved', 'better']], $this->said($player));
        }
    }

    /** For example in another window. The request has read the player before that. */
    public function testWhoHasJustDeletedTheAccountCantSend(): void
    {
        $this->entities->getConnection()->executeStatement('DELETE FROM player WHERE id = ?', [$this->player->getId()->toBinary()]);
        self::assertSame(Refusal::NoAccount, $this->send());
    }

    /** A flight that ends after its player has left must not stop the others. */
    public function testAResultForADeletedPlayerIsDropped(): void
    {
        $attempt = $this->send();
        $this->entities->getConnection()->executeStatement('DELETE FROM player WHERE id = ?', [$this->player->getId()->toBinary()]);
        self::assertSame([], $this->rows());
        $this->attempts->record($attempt->id, self::failed(1), self::FLIGHT, self::at('2031-05-10'));
        self::assertSame([], $this->rows());
    }

    /** Each time tells a little about the cave. So those of the gates are coarse, and a failed flight says only where it ended. */
    public function testThePlayerSeesRoundTimesAndNoDistance(): void
    {
        self::assertSame(
            ['outcome' => 'finished', 'time' => 26.1, 'hp' => 82, 'gates' => [['time' => 8.3, 'hp' => 100], ['time' => 17.9, 'hp' => 82], ['time' => 26.0, 'hp' => 82]]],
            (new Result(Outcome::Finished, 82, [[8392, 100], [17992, 82], [26092, 82]], ms: 26_100))->forPlayer(),
        );
        self::assertSame(26.09, self::finished(26_092)->forPlayer()['time']);
        self::assertSame(
            ['outcome' => 'timeout', 'time' => null, 'hp' => 40, 'gates' => [['time' => 0.0, 'hp' => 100]]],
            (new Result(Outcome::Timeout, 40, [[92, 100]], reached: 1_234_567))->forPlayer(),
        );
    }

    #[TestWith([Outcome::Finished, null, 5])]
    #[TestWith([Outcome::Finished, 5, 5])]
    #[TestWith([Outcome::Timeout, 5, null])]
    #[TestWith([Outcome::Destroyed, null, null])]
    public function testAResultIsEitherAFinishWithATimeOrAFailureWithADistance(Outcome $outcome, ?int $ms, ?int $reached): void
    {
        $this->expectException(\InvalidArgumentException::class);
        new Result($outcome, 0, [], $ms, $reached);
    }

    private static function finished(int $ms, int $hp = 100): Result
    {
        return new Result(Outcome::Finished, $hp, [[100, 100]], ms: $ms);
    }

    private static function failed(int $gates, int $reached = 0, int $hp = 0): Result
    {
        return new Result(0 === $hp ? Outcome::Destroyed : Outcome::Timeout, $hp, $gates ? array_map(static fn (int $gate) => [$gate * 100, 100], range(1, $gates)) : [], reached: $reached);
    }

    private static function at(string $time): \DateTimeImmutable
    {
        return new \DateTimeImmutable($time);
    }

    private function attempts(string $accounts = '1', string $challenge = '1', int $atOnce = 1000, string $admin = '0'): Attempts
    {
        $settings = new Settings('prod', false, $accounts, [], ['SITE_URL' => ''], new Site('/app'), $challenge, $admin);

        return new Attempts($this->entities, $settings, new Races($this->entities, $settings), $this->triesOfADay(), $atOnce);
    }

    private function view(string $challenge = '1'): View
    {
        return new View($this->entities, new Races($this->entities, new Settings('prod', false, '1', [], ['SITE_URL' => ''], new Site('/app'), $challenge)), $this->triesOfADay());
    }

    private function triesOfADay(): Tries
    {
        return new Tries($this->entities, 'a secret');
    }

    /** @return list<array{used: int, refused: int}> */
    private function tries(): array
    {
        return $this->entities->getConnection()->fetchAllAssociative('SELECT used, refused FROM tries_of_a_day ORDER BY day, used');
    }

    private function hex(): string
    {
        return bin2hex($this->player->getId()->toBinary());
    }

    /**
     * Another request at the same moment. It has done this, and needs one more second to finish.
     *
     * @return resource
     */
    private function meanwhile(string ...$statements)
    {
        $process = proc_open(['php', '-r', <<<'PHP'
            $database = new PDO('mysql:host='.getenv('DATABASE_HOST').';dbname='.getenv('DATABASE_NAME'), getenv('DATABASE_USER'), getenv('DATABASE_PASSWORD'));
            $database->beginTransaction();
            foreach (array_slice($argv, 1) as $statement) {
                $database->query($statement)->fetchAll();
            }
            echo "started\n";
            sleep(1);
            $database->commit();
            PHP, ...$statements], [1 => ['pipe', 'w']], $pipes);
        self::assertSame("started\n", fgets($pipes[1]));

        return $process;
    }

    private function race(string $opens, string $closes, string $kind = 'motion 7'): Race
    {
        $this->entities->persist($race = new Race(self::at($opens), self::at($closes), $kind));
        $this->entities->flush();

        return $race;
    }

    private function player(?string $email = null): Player
    {
        $this->entities->persist($player = new Player(new SignUp($email ?? 'racer-'.bin2hex(random_bytes(8)).'@example.test', 'none')));
        $this->entities->flush();

        return $player;
    }

    private function send(string $when = '2031-05-10', ?string $brain = null, string $drone = 'pip', string $kind = 'motion 7', ?Player $player = null): Attempt|Refusal
    {
        $attempt = $this->attempts->enter($player ?? $this->player, $kind, $brain ?? random_bytes(100), $drone, self::at($when));
        if ($attempt instanceof Attempt) {
            $this->sent[] = $attempt->id->toBinary();
        }

        return $attempt;
    }

    /** Sends a brain and records how it flew. Without an answer, a question stays open. */
    private function fly(Result $result, string $when = '2031-05-10', ?string $brain = null, string $drone = 'pip', ?Player $player = null, ?bool $answer = null): Uuid
    {
        $attempt = $this->send($when, $brain, $drone, player: $player);
        self::assertInstanceOf(Attempt::class, $attempt, $attempt instanceof Refusal ? $attempt->name : '');
        $this->attempts->record($attempt->id, $result, self::FLIGHT, self::at($when));
        if (null !== $answer) {
            self::assertTrue($this->attempts->answer($player ?? $this->player, $attempt->id, $answer, self::at($when)));
        }

        return $attempt->id;
    }

    /** @return list<array<string, mixed>> what the database holds about the player's attempts, in the order of $sent */
    private function rows(?Player $player = null): array
    {
        $rows = $this->entities->getConnection()->fetchAllAssociative('SELECT * FROM attempt WHERE player_id = ?', [($player ?? $this->player)->getId()->toBinary()]);
        usort($rows, fn (array $a, array $b) => array_search($a['id'], $this->sent, true) <=> array_search($b['id'], $this->sent, true));

        return $rows;
    }

    /** @return list<array{string, ?string}> */
    private function said(?Player $player = null): array
    {
        return array_map(static fn (array $row) => [$row['state'], $row['verdict']], $this->rows($player));
    }
}

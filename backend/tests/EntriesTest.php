<?php

namespace App\Tests;

use Symfony\Component\Uid\Uuid;

/** What a signed-in player can ask of the monthly challenge, through real requests. ChallengeTest has the rules. */
final class EntriesTest extends OnAHost
{
    protected const DATABASE = 'entries';
    protected const WEB_PORT = 8500;
    private const OPEN = ['CHALLENGE_ENABLED' => '1'];
    private const BRAIN_BYTES = 26_752;

    public static function setUpBeforeClass(): void
    {
        self::start('one');
        self::prepare('one');
    }

    protected function setUp(): void
    {
        self::fillIn(self::OPEN + self::settings());
        self::sql('DELETE FROM race');
    }

    /** The order counts too: whoever isn't signed in doesn't even hear whether the challenge is open. */
    public function testOnlyASignedInPlayerGetsInAndOnlyWhileTheChallengeIsOpen(): void
    {
        self::race();
        [$guest, $player] = [self::visitor(), self::player()];
        foreach (self::requests() as $name => $request) {
            self::assertSame('401 not_signed_in', $request($guest)->outcome(), $name);
            $token = $player->token;
            $player->token = 'another one';
            self::assertSame('403 invalid_csrf', $request($player)->outcome(), $name);
            $player->token = $token;
            self::assertSame('403 invalid_csrf', $request($player, ['Origin: https://another.starbugstone.com'])->outcome(), $name);
        }
        foreach ([['CHALLENGE_ENABLED' => '0'], []] as $closed) {
            self::fillIn($closed + array_diff_key(self::settings(), $closed ? [] : self::OPEN));
            foreach (self::requests() as $name => $request) {
                self::assertSame(['401 not_signed_in', '503 challenge_closed'], [$request($guest)->outcome(), $request($player)->outcome()], $name);
            }
        }
        self::fillIn(['ACCOUNTS_ENABLED' => '0'] + self::OPEN + self::settings());
        foreach (self::requests() as $name => $request) {
            self::assertSame('503 accounts_disabled', $request($player)->outcome(), $name);
        }
    }

    public function testThePlayerSeesTheRace(): void
    {
        $player = self::player();
        self::assertSame('{"race":null,"lastRace":null,"triesLeft":null}', $player->challenge()->body);
        self::race();
        self::assertSame(
            '{"race":{"state":"open","opensAt":"2026-12-01T00:00:00Z","closesAt":"2099-02-01T00:00:00Z","brainKind":"motion 7, inputs 3, network 3","latest":null,"saved":null,"normal":[],"advanced":[]},"lastRace":null,"triesLeft":5}',
            $player->challenge()->body,
        );
    }

    /** The job flies her in between. FlightsTest and the rehearsal have that part. */
    public function testABotGoesInAndThePlayerChoosesWhichRunToKeep(): void
    {
        self::race();
        $player = self::player();
        $sent = $player->sendBot($brain = random_bytes(self::BRAIN_BYTES));
        self::assertSame(200, $sent->status, $sent->body);
        self::assertSame($player->challenge()->body, $sent->body);
        ['race' => ['latest' => $first, 'saved' => $saved], 'triesLeft' => $left] = $sent->data;
        self::assertSame([['id', 'sentAt', 'drone', 'division', 'state'], 'pip', 'waiting', null, 4], [array_keys($first), $first['drone'], $first['state'], $saved, $left]);
        self::assertSame([[$brain, 0]], self::database()->query('SELECT brain, starts FROM '.self::DATABASE.'.attempt')->fetchAll(\PDO::FETCH_NUM));

        self::lands($first['id'], 'asks', "'destroyed', 0, '[[8392,100]]', NULL, 1234567, 'first'");
        $chosen = $player->chooseRun($first['id'], 'new');
        self::assertSame(200, $chosen->status, $chosen->body);
        ['latest' => $latest, 'saved' => $saved] = $chosen->data['race'];
        self::assertSame($latest, $saved);
        self::assertSame(['saved', 'destroyed', [['time' => 8.3, 'hp' => 100]], 'first'], [$saved['state'], $saved['outcome'], $saved['gates'], $saved['verdict']]);

        self::sql('UPDATE attempt SET sent_at = sent_at - INTERVAL 1 HOUR'); // A real one takes until a full minute.
        $second = $player->sendBot(random_bytes(self::BRAIN_BYTES))->data['race']['latest']['id'];
        self::lands($second, 'asks', "'finished', 82, '[[8392,100],[17992,82]]', 26117, NULL, 'better'");
        $chosen = $player->chooseRun($second, 'saved')->data;
        self::assertSame([$second, 'not_saved', 26.11, $first['id'], 3], [$chosen['race']['latest']['id'], $chosen['race']['latest']['state'], $chosen['race']['latest']['time'], $chosen['race']['saved']['id'], $chosen['triesLeft']]);
    }

    /** With its own words each time. Nothing is kept, and no try is used. */
    public function testWhatTheServerDoesntTake(): void
    {
        $player = self::player();
        $bot = random_bytes(self::BRAIN_BYTES);
        self::assertSame('409 no_race', $player->sendBot($bot)->outcome());
        self::race();
        self::assertSame('409 other_brain_kind', $player->sendBot($bot, ['brainKind' => 'motion 8, inputs 3, network 3'])->outcome());
        $first = $player->sendBot($bot)->data['race']['latest']['id'];
        self::assertSame('409 still_flying', $player->sendBot(strrev($bot))->outcome());
        self::lands($first, 'not_saved', "'timeout', 9, '[]', NULL, 5, 'not_as_far'", '2099-01-01');
        self::assertSame('409 still_flying', $player->sendBot(strrev($bot))->outcome(), 'Its minute has not come.');
        self::lands($first, 'asks', "'timeout', 9, '[]', NULL, 5, 'first'");
        self::assertSame('409 answer_first', $player->sendBot(strrev($bot))->outcome());
        self::assertSame(200, $player->chooseRun($first, 'new')->status);
        self::assertSame('409 same_bot', $player->sendBot($bot)->outcome());
        self::sql('UPDATE tries_of_a_day SET used = 5');
        self::assertSame('409 no_tries_left', $player->sendBot(strrev($bot))->outcome());
        self::assertSame(1, self::database()->query('SELECT COUNT(*) FROM '.self::DATABASE.'.attempt')->fetchColumn());

        $admin = self::player();
        self::assertSame(0, self::console('one', "app:player:role $admin->email admin")[0]);
        $admin->signIn();
        self::assertSame('403 admins_cannot_enter', $admin->sendBot($bot)->outcome());
        self::assertSame(5, $admin->challenge()->data['triesLeft']);
        self::fillIn(['ADMIN_CAN_COMPETE' => '1'] + self::OPEN + self::settings());
        self::assertSame(200, $admin->sendBot($bot)->status);
    }

    public function testWhatIsNoBotIsRefused(): void
    {
        self::race();
        $player = self::player();
        $bot = random_bytes(self::BRAIN_BYTES);
        foreach ([
            '400 invalid_request' => [['brain' => null], ['brainKind' => null], ['drone' => null], ['brain' => str_repeat('a', 1001)]],
            '400 unexpected_input' => [['brain' => 'aaaa'], ['brain' => base64_encode(random_bytes(29_300))], ['brain' => str_repeat('-', 2000)], ['division' => 'normal'], ['drone' => 'pip2'], ['time' => 1], ['gates' => [[1, 100]]]],
        ] as $outcome => $faults) {
            foreach ($faults as $fault) {
                self::assertSame($outcome, $player->sendBot($bot, $fault)->outcome(), json_encode($fault, \JSON_PARTIAL_OUTPUT_ON_ERROR));
            }
        }
        self::assertSame('400 invalid_request', $player->sendBot($bot, ['more' => str_repeat('a', 6000)])->outcome(), 'More than 40 KB.');
        self::assertSame('400 invalid_request', $player->chooseRun(Uuid::v4(), str_repeat('a', 16_384))->outcome(), 'Every other request stays small.');
        self::assertSame([null, 5], [$player->challenge()->data['race']['latest'], $player->challenge()->data['triesLeft']]);
    }

    /** So a player can't find out anything about the attempt of someone else, or about one whose minute hasn't come. */
    public function testWhatCantBeChosenAlwaysGetsTheSameAnswer(): void
    {
        $race = self::race();
        [$player, $other] = [self::player(), self::player()];
        $theirs = $other->sendBot(random_bytes(self::BRAIN_BYTES))->data['race']['latest']['id'];
        self::lands($theirs, 'asks', "'timeout', 9, '[]', NULL, 5, 'first'");
        $own = $player->sendBot(random_bytes(self::BRAIN_BYTES))->data['race']['latest']['id'];
        $refused = static fn (string $attempt, string $why) => self::assertSame('409 nothing_to_choose', $player->chooseRun($attempt, 'new')->outcome(), $why);
        $refused(Uuid::v4(), 'There is none.');
        $refused($theirs, 'It belongs to someone else.');
        $refused($own, 'It still flies.');
        self::lands($own, 'asks', "'timeout', 9, '[]', NULL, 5, 'first'", '2099-01-01');
        $refused($own, 'Its minute has not come.');
        self::lands($own, 'asks', "'timeout', 9, '[]', NULL, 5, 'first'");
        self::assertSame(200, $player->chooseRun($own, 'saved')->status);
        $refused($own, 'It was answered before.');
        self::sql("UPDATE race SET closes_at = '2026-12-02'");
        self::assertSame('409 nothing_to_choose', $other->chooseRun($theirs, 'new')->outcome(), 'The race is over.');
        self::assertSame('asks', $other->challenge()->data['lastRace']['latest']['state'], 'The job settles it.');
    }

    public function testAPlayerCanChangeSomethingTenTimesAMinuteAndLookSixtyTimes(): void
    {
        $player = self::player();
        for ($i = 0; $i < 10; ++$i) {
            self::assertSame('409', substr($i % 2 ? $player->sendBot(random_bytes(1000))->outcome() : $player->chooseRun(Uuid::v4(), 'new')->outcome(), 0, 3));
        }
        foreach ([$player->sendBot(random_bytes(1000)), $player->chooseRun(Uuid::v4(), 'new')] as $reply) {
            self::assertSame('429 too_many_attempts', $reply->outcome());
            self::assertThat((int) $reply->headers['retry-after'], self::logicalAnd(self::greaterThan(0), self::lessThanOrEqual(60)));
        }
        for ($i = 0; $i < 60; ++$i) {
            self::assertSame(200, $player->challenge()->status, 'Looking counts by itself.');
        }
        self::assertSame('429 too_many_attempts', $player->challenge()->outcome());
        self::assertSame('409 no_race', self::player()->sendBot(random_bytes(1000))->outcome());
    }

    /** @return array<string, \Closure(Browser, list<string>=): Reply> each request about the challenge */
    private static function requests(): array
    {
        return [
            'look' => static fn (Browser $browser, array $headers = []) => $browser->send('GET', '/api/challenge', headers: $headers),
            'send' => static fn (Browser $browser, array $headers = []) => $browser->send('POST', '/api/challenge/attempts', headers: $headers),
            'choose' => static fn (Browser $browser, array $headers = []) => $browser->send('POST', '/api/challenge/choice', headers: $headers),
        ];
    }

    /** What the job would write. */
    private static function lands(string $attempt, string $state, string $flight, string $shownAt = '2026-12-02'): void
    {
        self::sql("REPLACE INTO attempt (id, race_id, player_id, sent_at, drone, fingerprint, brain, starts, state, outcome, hp, gates, ms, reached, verdict, shown_at) SELECT id, race_id, player_id, sent_at, drone, fingerprint, brain, 1, '$state', $flight, '$shownAt' FROM attempt WHERE id = ".Uuid::fromString($attempt)->toHex());
    }

    private static function race(string $opens = '2026-12-01', string $closes = '2099-02-01'): Uuid
    {
        $id = Uuid::v4();
        self::sql("INSERT INTO race (id, opens_at, closes_at, brain_kind) VALUES ({$id->toHex()}, '$opens', '$closes', 'motion 7, inputs 3, network 3')");

        return $id;
    }

    private static function visitor(): Browser
    {
        return new Browser(server: self::address('one'));
    }

    /** Signed up, confirmed and signed in. */
    private static function player(): Browser
    {
        $player = self::visitor();
        $player->signUp();
        self::assertSame(200, $player->confirm(self::DATABASE)->status);

        return $player;
    }

    private static function sql(string $statement): void
    {
        $database = self::database();
        $database->exec('USE '.self::DATABASE);
        $database->exec($statement);
    }
}

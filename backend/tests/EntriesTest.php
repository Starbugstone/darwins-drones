<?php

namespace App\Tests;

use Symfony\Component\Uid\Uuid;

/** What a signed-in player can ask of the monthly challenge, through real requests. ChallengeTest has the rules. */
final class EntriesTest extends OnAHost
{
    protected const DATABASE = 'entries';
    protected const WEB_PORT = 8500;
    private const OPEN = ['CHALLENGE_ENABLED' => '1'];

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
            '{"race":{"state":"open","opensAt":"2026-12-01T00:00:00Z","closesAt":"2099-02-01T00:00:00Z","brainKind":"motion 7, inputs 3, network 3","latest":null,"saved":null},"lastRace":null,"triesLeft":5}',
            $player->challenge()->body,
        );
    }

    /** @return array<string, \Closure(Browser, list<string>=): Reply> each request about the challenge */
    private static function requests(): array
    {
        return [
            'look' => static fn (Browser $browser, array $headers = []) => $browser->send('GET', '/api/challenge', headers: $headers),
        ];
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

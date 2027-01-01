<?php

namespace App\Tests;

use App\Account\Garage;
use App\Kernel;
use PHPUnit\Framework\TestCase;

/** Real HTTP requests and a separate session for each device. */
final class GarageTest extends TestCase
{
    private const PART = 393_216;
    private const EMPTY = ['nickname' => null, 'bots' => []];

    public function testTheProfileIsOptionalAndPrivateAndAStaleTabCannotClearIt(): void
    {
        $visitor = new Browser();
        foreach (GateTest::routes() as [, $method, $path]) {
            if ('/api/profile' === $path || str_starts_with($path, '/api/garage')) {
                self::assertSame('401 not_signed_in', $visitor->send($method, $path)->outcome(), "$method $path");
            }
        }
        $player = Browser::player();
        $other = Browser::player();
        $phone = $player->secondDevice();
        self::assertSame(self::EMPTY, self::view($player));
        $name = 'Étoile 🌟';
        foreach (['', "Bad\nname", "\u{202e}", ' space', 'end ', str_repeat('e', 25), ['role' => 'admin']] as $invalid) {
            self::assertSame('400 unexpected_input', $player->send('PUT', '/api/profile', ['nickname' => $invalid, 'previous' => ''])->outcome());
        }
        self::assertSame('400 invalid_request', $player->send('PUT', '/api/profile', ['nickname' => null, 'previous' => ''])->outcome());
        self::assertSame('@'.$name, $player->send('PUT', '/api/profile', ['nickname' => $name, 'previous' => ''])->data['nickname']);
        self::assertSame('@'.$name, self::view($phone)['nickname']);
        self::assertSame(self::EMPTY, self::view($other));
        self::assertSame('@8412', $phone->send('PUT', '/api/profile', ['nickname' => '8412', 'previous' => $name])->data['nickname']);
        self::assertSame('409 save_conflict', $player->send('DELETE', '/api/profile', ['previous' => $name])->outcome());
        self::assertSame('409 save_conflict', $other->send('DELETE', '/api/profile', ['previous' => '8412'])->outcome());
        self::assertSame('@8412', $player->export()->data['nickname']);
        self::assertSame(self::EMPTY, $phone->send('DELETE', '/api/profile', ['previous' => '8412'])->data);
        self::assertSame(self::EMPTY, self::view($player));
    }

    public function testAllFiveSlotsKeepEveryByteAndOnlyTheirOwnerCanReadOrChangeThem(): void
    {
        $player = Browser::player();
        $phone = $player->secondDevice();
        $other = Browser::player();
        $saves = ["\0", "\xff\x00", str_repeat("\xff", self::PART), random_bytes(self::PART + 1), random_bytes(2 * self::PART + 72)];
        foreach ($saves as $i => $bytes) {
            $upload = self::start($player, $i + 1, $bytes);
            self::assertSame('409 save_conflict', self::part($other, $upload, 0, substr($bytes, 0, self::PART))->outcome());
            self::sendAll($player, $upload, $bytes);
            self::assertSame('409 save_conflict', self::commit($other, $upload)->outcome());
            self::assertSame('404 not_found', self::partOf($player, $upload, 0)->outcome(), 'A pending save is never visible.');
            self::assertSame('200', self::commit($player, $upload)->outcome());
        }
        self::assertSame(self::EMPTY, self::view($other));
        $bots = self::view($phone)['bots'];
        self::assertCount(5, $bots);
        self::assertSame($bots, $player->export()->data['bots']);
        foreach ($bots as $i => $bot) {
            $slot = $i + 1;
            $bytes = $saves[$i];
            $revision = $bot['revision'];
            self::assertSame([$slot, '@Pip '.$slot, \strlen($bytes).' B', hash('sha256', $bytes)], [$bot['slot'], $bot['name'], $bot['size'], $bot['sha256']]);
            self::assertEqualsWithDelta(time(), strtotime($bot['updatedAt']), 60);
            foreach (str_split($bytes, self::PART) as $index => $expected) {
                self::assertSame('data:application/octet-stream;base64,'.base64_encode($expected), self::partOf($phone, $revision, $index)->data['data']);
            }
            self::assertSame('404 not_found', self::partOf($other, $revision, 0)->outcome());
            self::assertSame('409 save_conflict', self::release($other, $slot, $revision)->outcome());
        }
        foreach ([0, 6, '1', 1.5] as $slot) {
            self::assertSame('400 unexpected_input', $player->send('POST', '/api/garage/upload', ['slot' => $slot])->outcome());
        }
        self::assertSame('400 invalid_request', $player->send('DELETE', '/api/garage', ['slot' => 1])->outcome());
        self::assertSame('400 unexpected_input', $player->send('DELETE', '/api/garage', ['slot' => 1, 'revision' => ''])->outcome());
        $big = ['slot' => 1, 'revision' => $bots[0]['revision'], 'name' => 'Big', 'sha256' => hash('sha256', 'payload')];
        $remaining = 100_000_000 - array_sum(array_map(strlen(...), array_slice($saves, 1)));
        self::assertSame('409 storage_full', $player->send('POST', '/api/garage/upload', $big + ['size' => $remaining + 1])->outcome());
        self::assertSame('200', $player->send('POST', '/api/garage/upload', $big + ['size' => $remaining])->outcome());
        self::assertSame($bots, self::view($player)['bots']);
        self::assertSame('200', $player->deleteAccount()->outcome());
    }

    /** A 1,024-pilot checkpoint can be about 55 MB. Neither end needs all its bytes in one HTTP request. */
    public function testALargeSaveComesBackIntactOnAnotherDevice(): void
    {
        $player = Browser::player();
        $phone = $player->secondDevice();
        $part = static fn (int $i): string => pack('N', $i).str_repeat("\x00\xff", (self::PART - 4) / 2);
        $digest = hash_init('sha256');
        $count = 140;
        for ($i = 0; $i < $count; ++$i) {
            hash_update($digest, $part($i));
        }
        $start = $player->send('POST', '/api/garage/upload', [
            'slot' => 1, 'revision' => '', 'name' => 'Comet', 'size' => $count * self::PART, 'sha256' => hash_final($digest),
        ]);
        self::assertSame('200', $start->outcome());
        $upload = $start->data['upload'];
        for ($i = 0; $i < $count; ++$i) {
            self::assertSame('200', self::part($player, $upload, $i, $part($i))->outcome());
        }
        self::assertSame('200', self::commit($player, $upload)->outcome());
        $bot = self::view($phone)['bots'][0];
        self::assertSame('55050240 B', $bot['size']);
        for ($i = 0; $i < $count; ++$i) {
            $read = self::partOf($phone, $bot['revision'], $i);
            self::assertSame('200', $read->outcome());
            self::assertSame('data:application/octet-stream;base64,'.base64_encode($part($i)), $read->data['data']);
        }
        self::assertSame('200', $player->deleteAccount()->outcome());
    }

    public function testTwoSimultaneousCommitsCanOnlyChangeASlotOnce(): void
    {
        $player = Browser::player();
        $phone = $player->secondDevice();
        $upload = self::start($player, 1, 'new');
        self::sendAll($player, $upload, 'new');
        $commit = static fn (Browser $browser) => $browser->request('POST', '/api/garage/commit', ['upload' => $upload]);
        $replies = Reply::together([$commit($player), $commit($phone)]);
        self::assertEqualsCanonicalizing(['200', '409 save_conflict'], array_map(static fn (Reply $reply) => $reply->outcome(), $replies));
        self::assertSame($upload, self::view($phone)['bots'][0]['revision']);
    }

    public function testInterruptedCorruptOrConflictingReplacementsCannotOverwriteABrain(): void
    {
        $player = Browser::player();
        $phone = $player->secondDevice();
        $old = self::start($player, 2, 'old');
        self::sendAll($player, $old, 'old');
        $saved = self::commit($player, $old)->data;
        $new = random_bytes(self::PART + 1);
        $upload = self::start($player, 2, $new, $old);
        self::assertSame('400 invalid_request', self::part($player, $upload, 1, 'a')->outcome(), 'Out of order.');
        self::assertSame('400 invalid_request', self::part($player, $upload, 0, 'short')->outcome());
        self::assertSame('400 invalid_request', self::commit($player, $upload)->outcome(), 'Incomplete.');
        self::sendAll($player, $upload, $new ^ str_repeat("\xff", \strlen($new)));
        self::assertSame('400 invalid_request', self::commit($player, $upload)->outcome(), 'Wrong hash.');
        self::assertSame($saved, self::view($phone));
        self::assertSame('data:application/octet-stream;base64,b2xk', self::partOf($phone, $old, 0)->data['data']);
        $replacement = self::start($phone, 2, $new, $old);
        self::assertSame('409 save_conflict', self::commit($player, $upload)->outcome());
        self::sendAll($phone, $replacement, $new);
        self::assertSame('200', self::commit($phone, $replacement)->outcome());
        self::assertSame('404 not_found', self::partOf($player, $old, 0)->outcome());
        self::assertSame('409 save_conflict', self::release($player, 2, $old)->outcome());
        foreach (['', $old] as $revision) {
            self::assertSame('409 save_conflict', self::offer($player, 2, 'stale', $revision)->outcome());
        }
        $pending = self::start($player, 2, 'other', $replacement);
        self::sendAll($player, $pending, 'other');
        self::assertSame(self::EMPTY, self::release($phone, 2, $replacement)->data);
        $reused = self::start($phone, 2, 'reused');
        self::sendAll($phone, $reused, 'reused');
        self::assertSame('200', self::commit($phone, $reused)->outcome());
        self::assertSame('409 save_conflict', self::commit($player, $pending)->outcome());
        self::assertSame('409 save_conflict', self::release($player, 2, $replacement)->outcome());
        self::assertSame($reused, self::view($player)['bots'][0]['revision']);
    }

    public function testCleanupDeletesOnlyExpiredUploadsIncludingTheirParts(): void
    {
        $player = Browser::player();
        $kernel = new Kernel('prod', false);
        $kernel->boot();
        $db = $kernel->getContainer()->get('doctrine')->getConnection();
        $old = self::start($player, 5, 'old');
        self::sendAll($player, $old, 'old');
        self::assertSame('200', self::commit($player, $old)->outcome());
        $pending = self::start($player, 5, 'new', $old);
        self::sendAll($player, $pending, 'new');
        $clean = new Garage($db);
        $count = static fn () => (int) $db->fetchOne('SELECT COUNT(*) FROM garage_chunk WHERE save_id IN (?, ?)', [$old, $pending]);
        $clean->removeOld();
        self::assertSame(2, $count());
        $db->executeStatement('UPDATE garage_save SET updated_at = UTC_TIMESTAMP() - INTERVAL 1 HOUR WHERE id IN (?, ?)', [$old, $pending]);
        self::assertSame('409 save_conflict', self::commit($player, $pending)->outcome());
        $clean->removeOld();
        self::assertSame(1, $count());
        self::assertSame($old, self::view($player)['bots'][0]['revision']);
        self::assertSame('200', $player->deleteAccount()->outcome());
        self::assertSame(0, $count());
    }

    private static function view(Browser $browser): array
    {
        $view = $browser->send('GET', '/api/garage');
        self::assertSame('200', $view->outcome());

        return $view->data;
    }

    private static function offer(Browser $browser, int $slot, string $bytes, string $revision): Reply
    {
        return $browser->send('POST', '/api/garage/upload', [
            'slot' => $slot, 'name' => 'Pip '.$slot, 'revision' => $revision,
            'size' => \strlen($bytes), 'sha256' => hash('sha256', $bytes),
        ]);
    }

    private static function start(Browser $browser, int $slot, string $bytes, string $revision = ''): string
    {
        $reply = self::offer($browser, $slot, $bytes, $revision);
        self::assertSame('200', $reply->outcome());

        return $reply->data['upload'];
    }

    private static function sendAll(Browser $browser, string $upload, string $bytes): void
    {
        foreach (str_split($bytes, self::PART) as $index => $part) {
            self::assertSame('200', self::part($browser, $upload, $index, $part)->outcome());
        }
    }

    private static function part(Browser $browser, string $upload, int $index, string $bytes): Reply
    {
        return $browser->send('PUT', '/api/garage/upload', ['upload' => $upload, 'index' => $index, 'data' => base64_encode($bytes)]);
    }

    private static function partOf(Browser $browser, string $revision, int $index): Reply
    {
        return $browser->send('GET', "/api/garage/chunk?revision=$revision&index=$index");
    }

    private static function commit(Browser $browser, string $upload): Reply
    {
        return $browser->send('POST', '/api/garage/commit', ['upload' => $upload]);
    }

    private static function release(Browser $browser, int $slot, string $revision): Reply
    {
        return $browser->send('DELETE', '/api/garage', ['slot' => $slot, 'revision' => $revision]);
    }
}

<?php

namespace App\Tests;

use PHPUnit\Framework\Attributes\TestWith;
use Symfony\Component\Uid\Uuid;

/** What players can do with their own account: change the password, read everything about them, and delete it all. */
final class OwnDataTest extends EmailTestCase
{
    protected const DATABASE = 'own_data';
    protected const WEB_PORT = 8400;
    /**
     * These hold nothing about players: the site's name, the changes to the database that have run, when a race is open,
     * and how many tries somebody has used. ChallengeTest shows that the last one names nobody, and goes after two days.
     */
    private const NOT_ABOUT_PLAYERS = ['site', 'doctrine_migration_versions', 'race', 'tries_of_a_day'];
    /** Every column is in one of these three lists. This one says where the export shows it. */
    private const EXPORTED = [
        'player.id' => 'account.id',
        'player_profile.id' => 'account.id',
        'garage_save.player_id' => 'account.id',
        'garage_save.id' => 'bots.revision',
        'garage_save.sha256' => 'bots.sha256',
        'garage_save.updated_at' => 'bots.updatedAt',
        'garage_chunk.save_id' => 'bots.revision',
        'player.email' => 'account.email',
        'player.role' => 'account.role',
        'player.role_changed_at' => 'account.roleChangedAt',
        'player.created_at' => 'account.createdAt',
        'sign_up.email' => 'account.email',
        'sign_up.created_at' => 'signUps.createdAt',
        'waiting_email.recipient' => 'account.email',
        'waiting_email.kind' => 'waitingEmails.kind',
        'waiting_email.lang' => 'waitingEmails.lang',
        'waiting_email.created_at' => 'waitingEmails.createdAt',
        'attempt.player_id' => 'account.id',
        'attempt.sent_at' => 'attempts.sentAt',
        'attempt.drone' => 'attempts.drone',
        'attempt.division' => 'attempts.division',
        'attempt.fingerprint' => 'attempts.fingerprint',
        'attempt.state' => 'attempts.state',
        'attempt.outcome' => 'attempts.outcome',
        'attempt.hp' => 'attempts.hp',
        'attempt.verdict' => 'attempts.verdict',
    ];
    /** These have another form there. The export tests compare these with the database or the player's view. */
    private const EXPORTED_DIFFERENTLY = [
        'player_profile.nickname' => 'nickname',
        'garage_save.slot' => 'bots.slot',
        'garage_save.name' => 'bots.name',
        'garage_save.size' => 'bots.size',
        'garage_chunk.bytes' => 'GET /api/garage/chunk',
        'garage_chunk.part' => 'GET /api/garage/chunk?index',
        'attempt.race_id' => 'attempts.raceOpensAt',
        'attempt.brain' => 'attempts.brain',
        'attempt.ms' => 'attempts.time',
        'attempt.gates' => 'attempts.gates',
    ];
    /** And this one says why the export leaves it out. */
    private const NOT_EXPORTED = [
        'garage_save.pending' => 'Only complete saves enter the export. An unfinished upload expires after one hour.',
        'player.password' => 'A hash. The player knows the password, and nobody else should have a hash to guess it from.',
        'sign_up.password' => 'The same. It can also be the password of a stranger who typed this address.',
        'sign_up.id' => 'A working link is made from it.',
        'waiting_email.id' => 'It only tells two emails apart.',
        'waiting_email.sign_up_id' => 'See sign_up.id.',
        'waiting_email.next_try_at' => 'How far the server has got with this email. It says nothing about the player.',
        'waiting_email.refusals' => 'The same.',
        'waiting_email.unfinished' => 'The same.',
        'attempt.id' => 'It only tells two attempts apart.',
        'attempt.starts' => 'How often the server had to start this flight. It says something about the server, not about the player.',
        'attempt.shown_at' => 'From which minute on the player may see the result. It says something about the server, not about the player.',
        'attempt.reached' => 'It would tell where the walls of the secret cave are. The rules of the challenge keep it on the server.',
        'attempt.recording' => 'It shows the secret cave. After the race, the game shows this flight itself.',
    ];

    /** Of the bots in release 5 of the game. */
    private const BRAIN_BYTES = 26_752;

    #[TestWith(['en', "Your Darwin's Drones password has changed"])]
    #[TestWith(['fr', "Votre mot de passe Darwin's Drones a changé"])]
    public function testAPlayerChangesThePasswordAndStaysSignedInOnlyHere(string $lang, string $warning): void
    {
        [$player, $other] = [self::player(), self::player()];
        $phone = self::onAnotherDevice($player);
        self::visitor()->askNewPassword(['email' => $player->email]);
        self::work();
        $emails = self::emailsTo($player);
        $link = self::link(end($emails), 'new-password');
        [$cookie, $token] = [$player->sessionId(), $player->token];

        $new = 'a new one '.bin2hex(random_bytes(8));
        self::assertSame('422 password_too_short', $player->changePassword('too short')->outcome());
        self::assertSame($player->token, $token);
        $reply = $player->changePassword($new, lang: $lang);
        self::assertSame([200, $player->email], [$reply->status, $reply->data['user']['email'] ?? null], $reply->body);
        self::assertSame($reply->data['user'], $player->session()->data['user'], 'This browser stays signed in.');
        self::assertNotSame($token, $player->token, 'A tab from before has to look again.');
        self::assertNull($phone->session()->data['user']);
        self::assertNull(self::user($cookie), 'Nor does a copy of the old cookie work.');
        self::assertNotNull($other->session()->data['user'], 'Another player stays signed in.');

        self::assertSame('410 link_expired', self::visitor()->newPassword($link, 'by the older link')->outcome());
        self::assertSame('401 invalid_credentials', $phone->signIn()->outcome());
        $phone->password = $new;
        self::assertSame(200, $phone->signIn()->status);

        self::assertSame('', self::work());
        self::assertCount(\count($emails) + 1, self::emailsTo($player));
        self::assertSame($warning, self::emailsTo($player)[\count($emails)]['subject']);
    }

    /** Both had the right password when they came. Only the first one counts. */
    public function testOfTwoChangesAtTheSameMomentOneCounts(): void
    {
        $player = self::player();
        $first = self::meanwhile("UPDATE player SET password = 'changed' WHERE email = '$player->email'");
        self::assertSame('403 wrong_password', $player->changePassword('a new password')->outcome());
        self::assertSame(0, proc_close($first));
        self::assertNull($player->session()->data['user']);
        self::assertSame(0, self::rows('waiting_email'));
    }

    /** Each change sends an email. So one visitor with a few accounts could use up what the whole site may send. */
    public function testAVisitorCanOnlyGetFiveEmailsAnHourLikeThis(): void
    {
        [$player, $other] = [self::player(), self::player()];
        for ($i = 0; $i < 3; ++$i) {
            self::assertSame(202, $player->askNewPassword(['email' => $other->email])->status);
        }
        foreach (['the second one', 'the third one'] as $new) {
            self::assertSame(200, $player->changePassword($new)->status);
            $player->password = $new;
        }
        $reply = $player->changePassword('the fourth one');
        self::assertSame('429 too_many_attempts', $reply->outcome());
        self::assertGreaterThan(60, (int) $reply->headers['retry-after'][0], 'It is not the limit for guesses.');
        self::assertSame('429 too_many_attempts', $player->askNewPassword()->outcome());
        self::assertSame(200, $player->signIn()->status, 'The password stays the same.');
        self::assertSame(200, self::onAnotherDevice($player)->changePassword('the fourth one')->status);
    }

    /** Someone may sit down at a computer on which a player is still signed in. */
    public function testEveryActionNeedsASignedInPlayerAndThePassword(): void
    {
        [$player, $other] = [self::player(), self::player()];
        $actions = [
            static fn (Browser $browser, ?string $password = null) => $browser->changePassword('a new password', $password)->outcome(),
            static fn (Browser $browser, ?string $password = null) => $browser->export($password)->outcome(),
            static fn (Browser $browser, ?string $password = null) => $browser->deleteAccount($password)->outcome(),
        ];
        $everyone = self::everything();
        $visitor = self::visitor();
        [$visitor->email, $visitor->password] = [$player->email, $player->password];
        foreach ($actions as $action) {
            self::assertSame('401 not_signed_in', $action($visitor), 'Knowing the password is not enough here.');
            self::assertSame('403 wrong_password', $action($player, $other->password));
        }
        $token = $player->token;
        $player->token = 'another one';
        foreach ($actions as $action) {
            self::assertSame('403 invalid_csrf', $action($player));
        }
        $player->token = $token;
        self::assertSame($everyone, self::everything(), 'Nothing has changed.');

        // Three tries are gone. Every action and every device counts for the same player.
        $phone = self::onAnotherDevice($player);
        self::assertSame('403 wrong_password', $phone->export('')->outcome());
        self::assertSame(200, $phone->export()->status);
        foreach ($actions as $action) {
            self::assertSame('429 too_many_attempts', $action($player));
        }
        self::assertSame(200, $other->export()->status, 'Another player can go on.');
    }

    /** Fails for a new table or column, until someone has decided about it. */
    public function testTheExportHoldsEverything(): void
    {
        $player = self::withSomethingEverywhere();
        $reply = $player->export();
        self::assertSame(200, $reply->status, $reply->body);
        self::assertSame(['exportedAt', 'account', 'signUps', 'waitingEmails', 'attempts', 'nickname', 'bots'], array_keys($reply->data));
        self::assertEqualsWithDelta(time(), strtotime($reply->data['exportedAt']), 60);
        self::assertSame(['account.role' => 'admin', 'signUps' => 1, 'waitingEmails' => ['new_password', 'password_changed', 'sign_up']], [
            'account.role' => $reply->data['account']['role'],
            'signUps' => \count($reply->data['signUps']),
            'waitingEmails' => array_column($reply->data['waitingEmails'], 'kind'),
        ]);

        $columns = [];
        foreach (self::about($player) as $table => $rows) {
            self::assertNotSame([], $rows, "Fill the table $table in withSomethingEverywhere().");
            foreach (array_keys($rows[0]) as $column) {
                $columns["$table.$column"] = array_values(array_unique(array_map(self::asExported(...), array_filter(array_column($rows, $column), \is_string(...)))));
                self::assertNotSame([], $columns["$table.$column"], "Fill $table.$column in withSomethingEverywhere().");
            }
        }
        self::assertEqualsCanonicalizing(array_keys(self::EXPORTED + self::EXPORTED_DIFFERENTLY + self::NOT_EXPORTED), array_keys($columns), 'Add each new column to OwnData::export() and to EXPORTED, or say in NOT_EXPORTED why not.');
        foreach (self::EXPORTED as $column => $place) {
            [$part, $name] = explode('.', $place);
            $shown = array_column('account' === $part ? [$reply->data[$part]] : $reply->data[$part], $name);
            self::assertEqualsCanonicalizing($columns[$column], array_values(array_unique($shown)), "$column is not in $place.");
        }
        $bot = $reply->data['bots'][0];
        self::assertSame('@'.$columns['player_profile.nickname'][0], $reply->data['nickname']);
        self::assertSame('@'.$columns['garage_save.name'][0], $bot['name']);
        self::assertSame((int) $columns['garage_save.slot'][0], $bot['slot']);
        self::assertSame($columns['garage_save.size'][0].' B', $bot['size']);
        $part = $player->send('GET', '/api/garage/chunk?revision='.$bot['revision'].'&index='.$columns['garage_chunk.part'][0]);
        self::assertSame('data:application/octet-stream;base64,'.base64_encode($columns['garage_chunk.bytes'][0]), $part->data['data']);
        foreach (array_keys(self::NOT_EXPORTED) as $column) {
            foreach ($columns[$column] as $value) {
                self::assertStringNotContainsString('"'.$value.'"', $reply->body, "$column is in the export.");
            }
        }
        self::assertStringNotContainsString('$2y$', $reply->body);
    }

    /** The rounded times, the brain as it was sent, and nothing that tells where the walls are. */
    public function testTheExportShowsAttemptsAsThePlayerSeesThem(): void
    {
        $player = self::withSomethingEverywhere();
        $export = $player->export();
        self::assertSame(200, $export->status, $export->body);
        [$saved, $failed, $waiting, $refused, $crashed] = $export->data['attempts'];
        self::assertSame(self::BRAIN_BYTES, \strlen($brain = base64_decode($saved['brain'], true)));
        self::assertSame([
            'raceOpensAt' => '2027-01-01T00:00:00Z', 'sentAt' => '2027-01-10T03:04:05Z', 'drone' => 'pip', 'division' => 'advanced', 'brain' => base64_encode($brain), 'fingerprint' => hash('sha256', "pip\0$brain"), 'state' => 'saved',
            'outcome' => 'finished', 'time' => 26.1, 'hp' => 82, 'gates' => [['time' => 8.3, 'hp' => 100], ['time' => 17.9, 'hp' => 82]], 'verdict' => 'first',
        ], $saved);
        self::assertSame(['not_saved', null, 'destroyed', null, 0, [['time' => 0, 'hp' => 91]], 'worse'], [$failed['state'], $failed['brain'], $failed['outcome'], $failed['time'], $failed['hp'], $failed['gates'], $failed['verdict']]);
        self::assertSame(['raceOpensAt', 'sentAt', 'drone', 'division', 'fingerprint', 'state'], array_keys($waiting));
        self::assertSame(['could_not_fly', null, 'crashed', null], [$refused['state'], $refused['brain'], $crashed['state'], $crashed['brain']]);
        self::assertStringNotContainsString('7654321', $export->body);

        self::sql("UPDATE attempt SET shown_at = '2099-01-01' WHERE state IN ('not_saved', 'could_not_fly', 'crashed')");
        [, $failed, , $refused, $crashed] = $player->export()->data['attempts'];
        foreach ([$failed, $refused, $crashed] as $landed) {
            self::assertSame([array_keys($waiting), 'waiting'], [array_keys($landed), $landed['state']], 'Its minute has not come, so it looks as if it still flew.');
        }
    }

    /** Searches every column of every table and every file of the site, so it also finds what a later table forgets. */
    public function testADeletedAccountLeavesNothing(): void
    {
        $other = self::player();
        $player = self::withSomethingEverywhere();
        $other->askNewPassword();
        self::sql("UPDATE player SET role = 'player' WHERE email = '$player->email'"); // The only admin has to stay.
        $player->signIn();
        $phone = self::onAnotherDevice($player);
        $id = $player->session()->data['user']['id'];
        $others = self::about($player, false);
        self::assertSame([], self::filesWith($player->email), 'Not even now. A session file can stay for some hours.');
        $sessions = static fn (Browser ...$browsers) => array_map(static fn (Browser $browser) => self::$site.'/shared/server/sessions/sess_'.$browser->sessionId(), $browsers);
        self::assertEqualsCanonicalizing($sessions($player, $phone), self::filesWith($id), 'Only a session names the player.');

        $cookie = $player->sessionId();
        $reply = $player->deleteAccount();
        self::assertSame([200, null], [$reply->status, $reply->data['user']], $reply->body);
        self::assertSame($others, self::everything(), 'Everything of the player is gone, and nothing else.');
        self::assertSame([], self::filesWith($player->email));
        self::assertSame($sessions($phone), self::filesWith($id), 'Cleanup deletes this one after some hours, if the phone never comes back.');
        self::assertSame([null, null, null], [$player->session()->data['user'], $phone->session()->data['user'], self::user($cookie)]);
        self::assertSame([], self::filesWith($id));
        self::assertSame('401 not_signed_in', $phone->export()->outcome());
        self::assertSame('401 invalid_credentials', $player->signIn()->outcome());
        $sent = \count(self::emailsTo($player));
        self::assertSame('', self::work());
        self::assertCount($sent, self::emailsTo($player), 'No email follows.');

        $player->signUp();
        self::work();
        $emails = self::emailsTo($player);
        self::assertSame(200, $player->confirmLink(self::link(end($emails)))->status, 'The address is free again.');
        self::assertNotSame($id, $player->session()->data['user']['id']);
    }

    /** For someone who can't sign in, or while accounts are closed. */
    public function testTheOwnerReadsAndDeletesForAPlayer(): void
    {
        $other = self::player();
        $player = self::withSomethingEverywhere();
        self::sql("UPDATE player SET role = 'player' WHERE email = '$player->email'");
        $player->signIn();
        $export = $player->export()->data;
        $others = self::about($player, false);
        $everyone = self::everything();
        self::fillIn(['ACCOUNTS_ENABLED' => '0'] + self::settings());

        $asks = "\nType the email address of the account. To stop, press Enter: ";
        [$exit, $said] = self::owner(' '.strtoupper($player->email), '');
        self::assertSame([0, true], [$exit, str_ends_with($said, "To keep it, press Enter: Nothing was deleted.\n$asks")], $said);
        $shown = json_decode(substr($said, $from = strpos($said, '{'), strrpos($said, '}') + 1 - $from), true, flags: \JSON_THROW_ON_ERROR);
        self::assertStringContainsString('"time": 8.3,', $said, 'Not 8.3000000000000007, as some hosts would write it.');
        // Nobody can read a brain, so the owner doesn't get them either.
        $brains = array_filter(array_column($export['attempts'], 'brain'));
        self::assertCount(1, $brains);
        self::assertStringNotContainsString(substr($brains[0], 0, 100), $said);
        self::assertStringContainsString("\nThe brains of the player's bots are left out.", $said);
        $export['attempts'] = array_map(static fn (array $attempt) => (isset($attempt['brain']) ? ['brain' => 'Left out here. The download on the account page has it.'] : []) + $attempt, $export['attempts']);
        self::assertEquals(['exportedAt' => $shown['exportedAt']] + $export, $shown, 'Otherwise the same as on the account page.');
        $number = static fn (string $said): string => preg_match('/\nThe number for this player is ([1-9]\d{5})\. /', $said, $found) ? $found[1] : self::fail($said);
        self::assertSame($number($said), $number(self::owner($player->email)[1]), 'The answer can come days later.');
        self::assertNotSame($number($said), $number($theirs = self::owner($other->email)[1]));
        self::assertStringNotContainsString('left out', $theirs, 'This player never sent one.');
        foreach ([$player->email, "delete $other->email", 'delete', 'yes'] as $wrong) {
            self::assertStringEndsWith("To keep it, press Enter: This is not what it asked for. Nothing was deleted.\n$asks", self::owner($player->email, $wrong)[1]);
        }
        // Someone who sees nothing happen may type it all again, before the question is there.
        self::assertStringEndsWith("To keep it, press Enter: Nothing was deleted.\n$asks", self::owner("$player->email\n$player->email\ndelete $player->email")[1]);
        self::assertSame($everyone, self::everything());

        // It goes on after a mistake. At the Terminal's own prompt, an address could do harm.
        [$exit, $said] = self::owner('pip`date`@example.test', $player->email, "Delete  $player->email ");
        self::assertStringStartsWith(substr($asks, 1).'No account has this address. If you copied it, type it by hand', $said);
        self::assertSame([0, true], [$exit, str_contains($said, 'press Enter: The account is deleted')], $said);
        self::assertSame($others, self::everything());
        self::assertSame([], self::filesWith($player->email));
        self::assertSame(1, self::owner($player->email)[0], 'It is gone.');
        self::fillIn(self::settings());
        self::assertSame([null, $other->email], [$player->session()->data['user'], $other->session()->data['user']['email'] ?? null]);
    }

    /** The owner may read for long before the second answer. */
    public function testWhatChangesWhileTheOwnerReadsCounts(): void
    {
        self::database()->exec("UPDATE own_data.player SET role = 'player'");
        $player = self::player();
        [$exit, $said] = self::owner($player->email, static function () use ($player): void {
            self::sql("UPDATE player SET role = 'admin' WHERE email = '$player->email'");
            // Many hosts end a connection that does nothing for a while.
            $waiting = self::database()->query("SELECT id FROM information_schema.processlist WHERE db = 'own_data'")->fetchAll(\PDO::FETCH_COLUMN);
            self::assertNotSame([], $waiting);
            array_map(static fn (string $connection) => self::database()->exec("KILL $connection"), $waiting);
        }, "delete $player->email");
        self::assertSame([1, true], [$exit, str_contains($said, 'This is the only admin, so nothing was deleted.')], $said);
        self::sql("UPDATE player SET role = 'player' WHERE email = '$player->email'");
        self::assertStringContainsString('press Enter: The player has deleted that account and made a new one. Nothing was deleted.', self::owner($player->email, static fn () => self::sql("UPDATE player SET id = UNHEX(MD5('new')) WHERE email = '$player->email'"), "delete $player->email")[1]);
        self::assertStringContainsString('press Enter: The account is already gone.', self::owner($player->email, static fn () => self::sql("DELETE FROM player WHERE email = '$player->email'"), "delete $player->email")[1]);
    }

    /** The connection breaks at the worst moment. The owner reads that they should look again, so that has to work. */
    public function testADeletionCanBeTriedAgainAfterTheDatabaseFailed(): void
    {
        [$player, $other] = [self::player(), self::player()];
        self::database()->exec("UPDATE own_data.player SET role = 'player'");
        [$exit, $said] = self::owner(
            $player->email,
            static fn () => self::database()->exec('CREATE TRIGGER own_data.breaks AFTER DELETE ON own_data.player FOR EACH ROW KILL CONNECTION_ID()'),
            "delete $player->email",
            static function () use ($player): void {
                self::database()->exec('DROP TRIGGER own_data.breaks');
                self::assertSame($player->email, $player->session()->data['user']['email'] ?? null, 'The database took it back.');
            },
            $player->email,
            "delete $player->email",
        );
        self::assertMatchesRegularExpression('/press Enter: The database gives no answer.*"email": "'.$player->email.'".*press Enter: The account is deleted/s', $said);
        self::assertSame(0, $exit, $said);
        self::assertSame([null, $other->email], [$player->session()->data['user'], $other->session()->data['user']['email'] ?? null]);
    }

    /** Symfony would log a command that fails with all its words. tearDown() looks for an address in the log. */
    public function testAFailedCommandAboutAPlayerLogsNoAddress(): void
    {
        self::fillIn(['DATABASE_HOST' => '127.0.0.1'] + self::settings());
        [$exit, $said] = self::owner('pip@example.test');
        self::assertSame([1, true], [$exit, str_contains($said, 'press Enter: The database gives no answer, or not the right one. "control server check" says more.')], $said);
        foreach (['app:player:role pip@example.test admin' => 'Connection refused', 'app:player:role pip@example.test pilot -vvv' => 'pilot', 'app:player:roles pip@example.test admin' => 'app:player:roles', 'app:playr:role pip@example.test admin' => 'app:playr', 'app:check nobody' => 'nobody'] as $command => $wrong) {
            // Many hosts write PHP's log into a file, also for the Terminal.
            $said = [];
            exec('cd '.escapeshellarg(self::$site.'/releases/one')." && env -i PATH=\"\$PATH\" php -d error_log=var/error.log bin/console $command 2>&1", $said, $exit);
            self::assertNotSame(0, $exit);
            self::assertStringContainsString($wrong, implode("\n", $said), 'The Terminal still shows it.');
        }
        self::assertStringContainsString('app:check nobody', file_get_contents(self::$site.'/releases/one/var/error.log'), 'Any other command is still logged.');
    }

    /** The emails have no index for the address, so a careless DELETE waits for those of everyone else, or the other way round. */
    public function testADeletionDoesNotTouchTheEmailsOfOthers(): void
    {
        [$player, $other] = [self::player(), self::player()];
        self::assertSame([202, 202], [$other->askNewPassword()->status, $player->askNewPassword()->status]);
        $job = self::database();
        $id = $job->query("SELECT HEX(id) FROM own_data.waiting_email WHERE recipient = '$other->email'")->fetchColumn();
        $job->beginTransaction();
        self::assertSame(1, $job->exec("UPDATE own_data.waiting_email SET refusals = refusals + 1 WHERE id = UNHEX('$id')"));
        self::assertSame('200', $player->deleteAccount()->outcome(), 'It had to wait for the email of another player.');
        $job->commit();
        self::assertSame([[1, 0]], self::waiting());
    }

    /** Only a command on the host makes an admin, so nobody could look after the players without one. */
    public function testTheOnlyAdminStays(): void
    {
        self::database()->exec("UPDATE own_data.player SET role = 'player'"); // Another test may have left one.
        [$first, $second] = [self::player(), self::player()];
        foreach ([$first, $second] as $admin) {
            self::assertSame(0, self::console('one', "app:player:role $admin->email admin")[0]);
            $admin->signIn();
        }
        self::assertSame(200, $first->deleteAccount()->status, 'There is another one.');
        self::assertSame('409 last_admin', $second->deleteAccount()->outcome());
        self::assertSame($second->email, $second->session()->data['user']['email'] ?? null);

        $third = self::player();
        self::assertSame(0, self::console('one', "app:player:role $third->email admin")[0]);
        $leaves = self::meanwhile("DELETE FROM player WHERE email = '$third->email'");
        self::assertSame('409 last_admin', $second->deleteAccount()->outcome());
        self::assertSame(0, proc_close($leaves));
        self::assertSame([$second->email], self::database()->query("SELECT email FROM own_data.player WHERE role = 'admin'")->fetchAll(\PDO::FETCH_COLUMN));

        self::assertSame(0, self::console('one', "app:player:role $second->email player")[0]);
        $second->signIn();
        self::assertSame(200, $second->deleteAccount()->status, 'Whoever gives up the role on the host can go.');
    }

    /** Each new session is a file. A visitor who already has one never notices. */
    public function testOneVisitorCannotFillTheDiskWithSessions(): void
    {
        $visitor = new Browser($network = Browser::network(), self::address('one')); // This is the first of the twenty.
        $sessions = static fn () => \count(glob(self::$site.'/shared/server/sessions/sess_*'));
        $before = $sessions();
        // Half of them come with a cookie that nobody gave them.
        $new = static fn (int $i) => Reply::from(curl_init('http://'.self::address('one').'/api/session'), [\CURLOPT_INTERFACE => $network] + ($i % 2 ? [\CURLOPT_COOKIE => '__Host-dd_session='.bin2hex(random_bytes(16))] : []))->outcome();
        self::assertSame(array_fill(0, 19, '200') + array_fill(19, 3, '429 too_many_attempts'), array_map($new, range(0, 21)));
        self::assertSame($before + 19, $sessions());
        self::assertSame(200, $visitor->session()->status);
        self::assertSame(202, $visitor->signUp()->status);
        self::assertSame(200, self::visitor()->session()->status);
    }

    /** The second one waits for the session's file. By then, the first one has deleted it. */
    public function testSigningOutTwiceAtTheSameMomentLeavesNoFile(): void
    {
        $player = self::player();
        $sessions = self::$site.'/shared/server/sessions/sess_';
        $before = glob("$sessions*");
        $file = $sessions.$player->sessionId();
        $first = proc_open(['php', '-r', <<<'PHP'
            flock($session = fopen($argv[1], 'r+'), LOCK_EX);
            echo "started\n";
            $waits = '/-> FLOCK .*:'.fstat($session)['ino'].' /';
            for ($i = 0; $i < 5000 && !preg_match($waits, file_get_contents('/proc/locks')); ++$i) {
                usleep(1000);
            }
            unlink($argv[1]);
            exit($i < 5000 ? 0 : 1);
            PHP, $file], [1 => ['pipe', 'w']], $pipes);
        self::assertSame("started\n", fgets($pipes[1]));
        self::assertSame('403 invalid_csrf', $player->signOut()->outcome(), 'The session is over.');
        self::assertSame(0, proc_close($first), 'The second one did not wait.');
        self::assertSame(array_values(array_diff($before, [$file])), glob("$sessions*"));
    }

    /** Each limit locks its count. With a file for each player and visitor, these would stay for good. */
    public function testTheLocksOfTheLimitsNameNobody(): void
    {
        $elsewhere = glob(sys_get_temp_dir().'/sf.*');
        for ($i = 0; $i < 3; ++$i) {
            self::assertSame(200, self::player()->export()->status);
        }
        $locks = glob(self::$site.'/shared/server/locks/*');
        self::assertNotSame([], $locks);
        self::assertSame([], preg_grep('~/sf\.\d\d?\.[\w+-]{7}\.lock$~D', $locks, \PREG_GREP_INVERT), 'Everyone shares a hundred files.');
        self::assertSame(0, array_sum(array_map(filesize(...), $locks)));
        self::assertSame($elsewhere, glob(sys_get_temp_dir().'/sf.*'));
    }

    /**
     * Symfony signs out whoever it can't read again. That's right only for someone who wants to sign out, because the
     * next person at that computer would be signed in once the database is back.
     */
    #[TestWith([['DATABASE_HOST' => '127.0.0.1']])]
    #[TestWith([['DATABASE_USER' => 'crowded']])]
    public function testWhileTheDatabaseIsAwayAPlayerStaysSignedInButCanSignOut(array $away): void
    {
        [$player, $leaving] = [self::player(), self::player()];
        $only = new \PDO('mysql:host='.getenv('DATABASE_HOST'), 'crowded', getenv('DATABASE_PASSWORD'));
        self::fillIn($away + self::settings());
        self::assertSame(['503 unavailable', '503 unavailable'], [$player->session()->outcome(), $player->export()->outcome()]);
        self::assertSame('503 unavailable', $leaving->signOut()->outcome());
        self::fillIn(self::settings());
        self::assertSame($player->email, $player->session()->data['user']['email'] ?? null);
        self::assertSame(200, $player->export()->status, 'The page needs no new token either.');
        self::assertSame([200, null], [$leaving->session()->status, $leaving->session()->data['user']]);
    }

    /** The folder isn't part of a release, so refusing the release wouldn't help. */
    #[TestWith(['locks'])]
    #[TestWith(['sessions'])]
    #[TestWith(['pools'])]
    public function testWithoutAFolderNobodyGetsPastALimitAndOnlyTheCheckFails(string $name): void
    {
        $folder = self::$site."/shared/server/$name";
        [$player, $visitor] = [self::player(), self::visitor()];
        $says = static function (string $accounts): array {
            self::fillIn(['ACCOUNTS_ENABLED' => $accounts] + self::settings());
            $check = proc_open([...\array_slice(self::job(), 0, -1), 'app:check'], [1 => ['pipe', 'w']], $pipes, self::$site.'/releases/one');
            preg_match('/\nFiles: (.*? sign in)\. .*\n(Not ready|Ready, but ask about the warning)/s', $text = stream_get_contents($pipes[1]), $found);
            proc_close($check);
            self::assertSame('1' === $accounts ? 1 : 0, substr_count($text, 'NOT READY'), "Nothing else is wrong: $text");

            return [...\array_slice($found, 1), Reply::to('GET', '/api/health', 'http://'.self::address('one'))->status];
        };
        rename($folder, "$folder.away");
        file_put_contents($folder, ''); // Nobody can make the folder now, not even root.
        try {
            $wrong = "The server can't use its folder shared/server/$name, so nobody could sign up or sign in";
            self::assertSame(["WARNING: $wrong", 'Ready, but ask about the warning', 200], $says('0'));
            self::assertSame(["NOT READY. $wrong", 'Not ready', 200], $says('1'));
            self::assertSame('sessions' === $name ? 500 : 200, $player->session()->status, 'Whoever is signed in can go on as long as the session is there.');
            // Each try would be the first one, so nobody would ever have to wait.
            $tries = [
                self::visitor()->session(), $visitor->signUp(), $visitor->askNewPassword(), $visitor->confirmLink('x'), $visitor->newPassword('x', 'a new password'),
                $player->changePassword('a new password'), $player->export(), $player->deleteAccount(), ...array_map(static fn () => $visitor->signIn(['email' => $player->email]), range(1, 20)),
            ];
            self::assertSame(['500 server_error'], array_values(array_unique(array_map(static fn (Reply $reply) => $reply->outcome(), $tries))));
        } finally {
            unlink($folder);
        }
        self::assertSame([200, 200], [$player->session()->status, $player->signIn()->status], 'The server makes a new one, as the check says.');
        self::assertDirectoryExists($folder);
        exec('rm -r -- '.escapeshellarg("$folder.away"));
    }

    private static function onAnotherDevice(Browser $player): Browser
    {
        $device = self::visitor();
        [$device->email, $device->password] = [$player->email, $player->password];
        self::assertSame(200, $device->signIn()->status);

        return $device;
    }

    /** Who a browser with this cookie would be. */
    private static function user(string $cookie): ?array
    {
        return Reply::to('GET', '/api/session', 'http://'.self::address('one'), ["Cookie: __Host-dd_session=$cookie"])->data['user'];
    }

    /**
     * The owner's command, and what it says.
     *
     * @param string|\Closure(): void ...$answers what the owner types, or what happens before that
     *
     * @return array{int, string}
     */
    private static function owner(string|\Closure ...$answers): array
    {
        $command = proc_open(['env', '-i', 'PATH='.getenv('PATH'), 'php', 'bin/console', 'app:player:data'], [['pipe', 'r'], ['pipe', 'w'], ['redirect', 1]], $pipes, self::$site.'/releases/one');
        [$said, $asked] = ['', 0];
        foreach ($answers as $answer) {
            while (substr_count($said, 'press Enter: ') === $asked && !feof($pipes[1])) {
                $said .= fread($pipes[1], 8192);
            }
            if ($answer instanceof \Closure) {
                $answer();
                continue;
            }
            fwrite($pipes[0], "$answer\n");
            ++$asked;
        }
        fclose($pipes[0]);
        $said .= stream_get_contents($pipes[1]);

        return [proc_close($command), $said];
    }

    /** A signed-in player with a row in every table, and a value in every column. */
    private static function withSomethingEverywhere(): Browser
    {
        $player = self::player();
        self::assertSame(0, self::console('one', "app:player:role $player->email admin")[0]);
        $player->signIn();
        $new = 'a new password';
        self::assertSame(200, $player->changePassword($new)->status);
        $player->password = $new;
        self::assertSame(202, self::visitor()->askNewPassword(['email' => $player->email])->status);
        self::assertSame(202, self::visitor()->signUp(['email' => $player->email])->status);
        self::assertSame('200', $player->send('PUT', '/api/profile', ['nickname' => 'Pilot', 'previous' => ''])->outcome());
        $raw = "training\xff\0";
        $begin = $player->send('POST', '/api/garage/upload', [
            'slot' => 3, 'name' => 'Comet', 'revision' => '', 'size' => \strlen($raw), 'sha256' => hash('sha256', $raw),
        ]);
        self::assertSame('200', $begin->outcome());
        self::assertSame('200', $player->send('PUT', '/api/garage/upload', $begin->data + ['index' => 0, 'data' => base64_encode($raw)])->outcome());
        self::assertSame('200', $player->send('POST', '/api/garage/commit', $begin->data)->outcome());
        // Otherwise the tests could take one time for another.
        self::sql("UPDATE player SET created_at = '2027-01-02 03:04:05', role_changed_at = '2027-01-03 03:04:05' WHERE email = '$player->email'");
        self::sql("UPDATE waiting_email SET next_try_at = '2027-01-09 03:04:05' WHERE recipient = '$player->email'");
        self::sql("UPDATE sign_up SET created_at = '2027-01-04 03:04:05' WHERE email = '$player->email'");
        self::sql("UPDATE waiting_email SET created_at = '2027-01-05 03:04:05' + INTERVAL FIND_IN_SET(kind, 'new_password,password_changed,sign_up') DAY WHERE recipient = '$player->email'");

        // A finish has a time, a failed flight has a distance, one hasn't flown yet, and two never will.
        self::database()->exec("INSERT INTO own_data.race (id, opens_at, closes_at, brain_kind) SELECT UNHEX(REPLACE(UUID(), '-', '')), '2027-01-01', '2027-02-01', 'usual' WHERE NOT EXISTS (SELECT 1 FROM own_data.race)");
        foreach ([
            ['2027-01-10 03:04:05', 'saved', "'finished', 82, '[[8392,100],[17992,82]]', 26100, NULL, 'first', 'the flight', '2026-12-10 03:06'"],
            ['2027-01-11 03:04:05', 'not_saved', "'destroyed', 0, '[[92,91]]', NULL, 7654321, 'worse', NULL, '2026-12-11 03:06'"],
            ['2027-01-12 03:04:05', 'waiting', 'NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL'],
            ['2027-01-13 03:04:05', 'could_not_fly', "NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-13 03:06'"],
            ['2027-01-14 03:04:05', 'crashed', "NULL, NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-14 03:06'"],
        ] as [$sent, $state, $flight]) {
            $brain = random_bytes(self::BRAIN_BYTES);
            self::sql("INSERT INTO attempt (id, race_id, player_id, sent_at, drone, fingerprint, state, brain, outcome, hp, gates, ms, reached, verdict, recording, shown_at) SELECT UNHEX(REPLACE(UUID(), '-', '')), race.id, player.id, '$sent', 'pip', '".hash('sha256', "pip\0$brain")."', '$state', ".(\in_array($state, ['saved', 'waiting'], true) ? '0x'.bin2hex($brain) : 'NULL').", $flight FROM race, player WHERE email = '$player->email'");
        }

        return $player;
    }

    /**
     * Each row with the account ID, save ID or address of this player in any column, as text or as bytes.
     *
     * @return array<string, list<array<string, ?string>>> by table. With false, all other rows.
     */
    private static function about(Browser $player, bool $theirs = true): array
    {
        $id = $player->session()->data['user']['id'];
        $all = self::everything();
        $traces = [str_replace('-', '', $id), bin2hex($id), bin2hex($player->email)];
        // Chunks belong to a player through the save, so look for its ID too.
        foreach ($all['garage_save'] as $save) {
            if (bin2hex($save['player_id']) === $traces[0]) {
                $traces[] = bin2hex($save['id']);
            }
        }
        $traces = implode('|', $traces);
        $match = static fn (array $row): bool => $theirs === (bool) preg_match("/$traces/", implode(' ', array_map(static fn (?string $value) => bin2hex((string) $value), $row)));

        return array_map(static fn (array $rows) => array_values(array_filter($rows, $match)), $all);
    }

    /** @return array<string, list<array<string, ?string>>> */
    private static function everything(): array
    {
        $database = self::database();
        $database->exec('USE '.self::DATABASE);
        $all = [];
        foreach (array_diff($database->query('SHOW TABLES')->fetchAll(\PDO::FETCH_COLUMN), self::NOT_ABOUT_PLAYERS) as $table) {
            $key = 'garage_chunk' === $table ? 'save_id, part' : 'id';
            $all[$table] = array_map(static fn (array $row) => array_map(static fn ($value) => null === $value ? null : (string) $value, $row), $database->query("SELECT * FROM $table ORDER BY $key")->fetchAll(\PDO::FETCH_ASSOC));
        }

        return $all;
    }

    /** The export has no bytes, and says that a time is in UTC. */
    private static function asExported(string $value): string
    {
        return match (true) {
            16 === \strlen($value) && !mb_check_encoding($value, 'ASCII') => Uuid::fromBinary($value)->toRfc4122(),
            1 === preg_match('/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/', $value) => str_replace(' ', 'T', $value).'Z',
            default => $value,
        };
    }

    /** @return list<string> the files of the site that hold this address or ID in any form, such as sessions, counts and logs */
    private static function filesWith(string $who): array
    {
        $forms = [$who, bin2hex($who), base64_encode($who), rawurlencode($who)];
        if (Uuid::isValid($who)) {
            $forms = [...$forms, str_replace('-', '', $who), Uuid::fromString($who)->toBinary(), Uuid::fromString($who)->toBase58(), Uuid::fromString($who)->toBase32()];
        }
        $found = [];
        foreach (['shared', 'logs', 'releases/one/var'] as $folder) {
            foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(self::$site."/$folder", \FilesystemIterator::SKIP_DOTS)) as $file) {
                $text = file_get_contents($file->getPathname());
                [] === array_filter($forms, static fn (string $form) => str_contains($text, $form)) || $found[] = $file->getPathname();
            }
        }

        return $found;
    }
}

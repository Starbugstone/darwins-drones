<?php

namespace App\Tests;

use App\Email\LinkToken;
use PHPUnit\Framework\Attributes\TestWith;
use Symfony\Component\Uid\Uuid;

/** A player who has forgotten the password chooses a new one. */
final class PasswordsTest extends EmailTestCase
{
    protected const DATABASE = 'passwords';
    protected const WEB_PORT = 8300;

    #[TestWith(['en', "Choose a new password for Darwin's Drones", "Your Darwin's Drones password has changed"])]
    #[TestWith(['fr', "Choisissez un nouveau mot de passe pour Darwin's Drones", "Votre mot de passe Darwin's Drones a changé"])]
    public function testAPlayerChoosesANewPassword(string $lang, string $subject, string $warning): void
    {
        [$player, $other] = [self::player(), self::player()];
        $phone = self::visitor();
        [$phone->email, $phone->password] = [$player->email, $player->password];
        $phone->signIn();
        $before = \count(self::emailsTo($player));

        $browser = self::visitor();
        // A visitor chooses the host name of a request, so the link must not take it from there.
        $reply = $browser->send('POST', '/api/password-reset', ['email' => ' '.strtoupper($player->email), 'lang' => $lang], ['Host: elsewhere.example.test', 'Cookie: __Host-dd_session='.$browser->sessionId()]);
        self::assertSame([202, '{"status":"requested"}'], [$reply->status, $reply->body]);
        self::assertCount($before, self::emailsTo($player), 'The request itself sends nothing.');
        self::assertSame('', self::work());
        self::assertSame([], self::waiting());
        $email = self::emailsTo($player)[$before];
        self::assertSame($subject, $email['subject']);
        self::assertMatchesRegularExpression('~\n\n'.preg_quote(self::ADDRESS).'/#/new-password/[A-Za-z0-9_-]{43}[0-9a-f]{8}\n\n~', $email['text']);
        self::assertSame(1, substr_count($email['text'], '://'));
        self::assertNotNull($player->session()->data['user'], 'Asking changes nothing.');

        $link = self::link($email, 'new-password');
        self::assertSame('405 method_not_allowed', $browser->send('GET', '/api/password-reset')->outcome(), 'A mail scanner only opens links.');
        self::assertSame('422 password_too_short', $browser->newPassword($link, 'too short')->outcome());
        $new = 'a new one '.bin2hex(random_bytes(8));
        $reply = $browser->send('PUT', '/api/password-reset', ['token' => $link, 'password' => $new, 'lang' => $lang]);
        self::assertSame([200, '{"status":"changed"}'], [$reply->status, $reply->body]);
        self::assertSame('410 link_expired', $browser->newPassword($link, 'yet another one')->outcome(), 'It works once.');

        self::assertSame([null, null, null], array_map(static fn (Browser $device) => $device->session()->data['user'], [$player, $phone, $browser]), 'Everybody is signed out, and nobody is signed in.');
        self::assertNotNull($other->session()->data['user'], 'Another player stays signed in.');
        self::assertSame('401 invalid_credentials', $player->signIn()->outcome());
        $player->password = $new;
        self::assertSame(200, $player->signIn()->status);

        self::assertSame('', self::work());
        self::assertSame($warning, self::emailsTo($player)[$before + 1]['subject']);
        self::assertStringContainsString("\n\n".self::ADDRESS."/\n\n", self::emailsTo($player)[$before + 1]['text']);
        self::assertSame([], self::waiting());
        self::assertSame('', self::work());
        self::assertCount($before + 2, self::emailsTo($player));
    }

    /** An unknown address, one that waits to be confirmed, and one with an account. */
    public function testNobodyLearnsWhetherAnAddressHasAnAccount(): void
    {
        $player = self::player();
        $before = \count(self::emailsTo($player));
        ($waiting = self::visitor())->signUp();
        self::work();
        self::assertSame(1, self::rows('sign_up'));
        $replies = [];
        foreach ([$player, $waiting, $unknown = self::visitor()] as $someone) {
            $reply = self::visitor()->askNewPassword(['email' => $someone->email]);
            $replies[] = [$reply->status, $reply->body, array_keys($reply->headers)];
        }
        self::assertSame([$replies[0], $replies[0]], [$replies[1], $replies[2]]);
        self::assertSame(3, self::rows('waiting_email'), 'The request does not look it up, because that would take longer.');
        self::assertSame('', self::work());
        self::assertSame([$before + 1, 1, 0], array_map(static fn (Browser $someone) => \count(self::emailsTo($someone)), [$player, $waiting, $unknown]));
        self::assertSame(0, self::rows('waiting_email'), 'The server forgets the other addresses.');
    }

    /** A password that is too short shows that the link is good, and doesn't use it up. */
    public function testALinkWorksForAnHour(): void
    {
        $player = self::player();
        foreach ([3590 => '422 password_too_short', 3610 => '410 link_expired'] as $age => $outcome) {
            self::assertSame($outcome, self::visitor()->newPassword(self::made($player, time() - $age), 'short')->outcome());
        }
        // The same for the email itself, for example if the mail server was away.
        $before = \count(self::emailsTo($player));
        foreach (['59' => 1, '61' => 0] as $age => $emails) {
            $player->askNewPassword();
            self::sql("UPDATE waiting_email SET created_at = created_at - INTERVAL $age MINUTE");
            self::assertSame('', self::work());
            self::assertCount($before += $emails, self::emailsTo($player));
            self::assertSame([], self::waiting());
        }
    }

    public function testOnlyALinkFromThisServerCounts(): void
    {
        [$player, $other] = [self::player(), self::player()];
        $link = self::made($player, $time = time());
        $signature = substr(base64_decode(strtr(substr($link, 0, 43), '-_', '+/')), 16);
        $id = self::id($player);
        $tokens = new LinkToken(getenv('APP_SECRET'));
        foreach ([
            'cut short' => substr($link, 0, -1),
            'with more behind it' => $link.'0',
            'changed' => substr_replace($link, 'A' === $link[40] ? 'B' : 'A', 40, 1),
            'with a later hour' => substr($link, 0, 43).dechex($time + 60),
            'from another server' => self::made($player, $time, new LinkToken('x'.getenv('APP_SECRET'))),
            'for another password' => $tokens->make(LinkToken::NEW_PASSWORD, $id, "$time:$player->email:").dechex($time),
            'for something else' => $tokens->make(LinkToken::CONFIRM, $id).dechex($time),
            'with the ID of another player' => rtrim(strtr(base64_encode(self::id($other)->toBinary().$signature), '+/', '-_'), '=').dechex($time),
            'without a player' => $tokens->make(LinkToken::NEW_PASSWORD, Uuid::v4(), "$time:").dechex($time),
            'empty' => '',
        ] as $case => $token) {
            self::assertSame('410 link_expired', self::visitor()->newPassword($token, 'a good password')->outcome(), $case);
        }
        self::assertSame('400 unexpected_input', self::visitor()->newPassword('a.b', 'a good password')->outcome());
        self::assertSame('410 link_expired', self::visitor()->send('PUT', '/api/password-reset')->outcome());
        self::assertSame('422 password_too_short', self::visitor()->send('PUT', '/api/password-reset', ['token' => $link])->outcome());
        self::assertSame('400 invalid_request', self::visitor()->send('PUT', '/api/password-reset', ['token' => $link, 'password' => 'a good password'])->outcome());
        self::assertSame([200, 200], [$player->signIn()->status, $other->signIn()->status], 'Nothing has changed.');
        self::assertSame('200', self::visitor()->newPassword($link, 'a good password')->outcome());
    }

    /** The second request finds the old password, and has to wait for the first one to finish. */
    public function testTheSameLinkWorksOnceEvenAtTheSameMoment(): void
    {
        $player = self::player();
        $link = self::made($player, time());
        $first = proc_open(['php', '-r', <<<'PHP'
            $database = new PDO('mysql:dbname=passwords;host='.getenv('DATABASE_HOST'), getenv('DATABASE_USER'), getenv('DATABASE_PASSWORD'));
            $database->beginTransaction();
            $database->prepare("UPDATE player SET password = 'changed' WHERE email = ?")->execute([$argv[1]]);
            echo "started\n";
            sleep(2);
            $database->commit();
            PHP, $player->email], [1 => ['pipe', 'w']], $pipes);
        self::assertSame("started\n", fgets($pipes[1]));
        $start = microtime(true);
        self::assertSame('410 link_expired', self::visitor()->newPassword($link, 'a good password')->outcome());
        self::assertGreaterThan(1, microtime(true) - $start);
        self::assertSame(0, proc_close($first));
        self::assertSame([0, 'changed'], [self::rows('waiting_email'), self::database()->query("SELECT password FROM passwords.player WHERE email = '$player->email'")->fetchColumn()]);
    }

    public function testANewPasswordEndsEveryOtherLink(): void
    {
        $player = self::player();
        $before = \count(self::emailsTo($player));
        $player->askNewPassword();
        $player->askNewPassword();
        self::work();
        $links = array_map(static fn (array $email) => self::link($email, 'new-password'), \array_slice(self::emailsTo($player), $before));
        self::assertCount(2, $links);
        $player->askNewPassword(); // This one still waits to be sent.
        self::assertSame('200', self::visitor()->newPassword($links[1], 'a good password')->outcome());
        self::assertSame('410 link_expired', self::visitor()->newPassword($links[0], 'another password')->outcome());
        self::work();
        $emails = self::emailsTo($player);
        self::assertCount($before + 3, $emails);
        self::assertSame("Your Darwin's Drones password has changed", end($emails)['subject']);
    }

    /** No request can change an address yet. Once one can, whoever reads the old mailbox must not get in anymore. */
    public function testAnotherAddressEndsEveryLink(): void
    {
        $player = self::player();
        $player->askNewPassword();
        self::work();
        $emails = self::emailsTo($player);
        $link = self::link(end($emails), 'new-password');
        self::sql("UPDATE player SET email = 'new-$player->email' WHERE email = '$player->email'");
        self::assertSame('410 link_expired', self::visitor()->newPassword($link, 'a good password')->outcome());
        self::sql("UPDATE player SET email = '$player->email' WHERE email = 'new-$player->email'");
        self::assertSame('200', self::visitor()->newPassword($link, 'a good password')->outcome());
    }

    /** Only the exact address counts, and sign-ups don't. Otherwise a stranger could leave a player without an email. */
    public function testAPlayerGetsThreeLinksAnHour(): void
    {
        $player = self::player();
        for ($i = 0; $i < 4; ++$i) {
            self::visitor()->signUp(['email' => $player->email]);
            self::assertSame('202', self::visitor()->askNewPassword(['email' => str_replace('@', '+x@', $player->email)])->outcome());
        }
        self::work();
        $before = \count(self::emailsTo($player));
        for ($i = 0; $i < 5; ++$i) {
            $reply = self::visitor()->askNewPassword(['email' => $player->email]);
            self::assertSame([202, '{"status":"requested"}'], [$reply->status, $reply->body], 'A stranger must not learn that somebody has asked.');
        }
        self::assertSame(3, self::rows('waiting_email'));
        self::work();
        self::assertCount($before + 3, self::emailsTo($player));
    }

    /** An answer that comes sooner would tell that somebody has asked for this address. The disk takes most of that time. */
    public function testARequestThatIsNotKeptIsTheSameWork(): void
    {
        $email = self::visitor()->email;
        for ($i = 0; $i < 3; ++$i) {
            self::visitor()->askNewPassword(['email' => $email]);
        }
        $database = self::database();
        $database->exec('USE passwords');
        // This table keeps what a rollback would take back.
        $database->exec('CREATE TABLE done (what VARCHAR(30)) ENGINE=MyISAM');
        try {
            foreach (['INSERT', 'DELETE'] as $what) {
                $database->exec("CREATE TRIGGER done_$what AFTER $what ON waiting_email FOR EACH ROW INSERT INTO done VALUES ('$what')");
            }
            self::assertSame('202', self::visitor()->askNewPassword(['email' => $email])->outcome());
            self::assertSame(['INSERT', 'DELETE'], $database->query('SELECT what FROM done')->fetchAll(\PDO::FETCH_COLUMN));
        } finally {
            $database->exec('DROP TRIGGER IF EXISTS done_INSERT');
            $database->exec('DROP TRIGGER IF EXISTS done_DELETE');
            $database->exec('DROP TABLE done');
        }
    }

    public function testAVisitorCanAskFiveTimesAnHour(): void
    {
        $visitor = self::visitor();
        for ($i = 0; $i < 5; ++$i) {
            self::assertSame('202', $visitor->askNewPassword(['email' => self::visitor()->email])->outcome());
        }
        $refused = $visitor->askNewPassword();
        self::assertSame('429 too_many_attempts', $refused->outcome());
        self::assertGreaterThan(3000, (int) $refused->headers['retry-after'][0]);
        self::assertSame('422 invalid_email', $visitor->askNewPassword(['email' => 'nope'])->outcome());
        self::assertSame('400 invalid_request', self::visitor()->send('POST', '/api/password-reset', ['email' => $visitor->email])->outcome());
    }

    /** Neither by their number, nor by what they leave of an hour's emails. */
    public function testSignUpsKeepNoPlayerWaiting(): void
    {
        [$player, $other] = [self::player(), self::player()];
        $emails = static fn () => \count(self::emailsTo($player)) + \count(self::emailsTo($other));
        $before = $emails();
        self::sql("INSERT INTO sign_up (id, email, password, created_at) SELECT UNHEX(MD5(seq)), CONCAT(seq, '@example.test'), '', UTC_TIMESTAMP() FROM seq_1_to_150");
        self::sql("INSERT INTO waiting_email (id, kind, recipient, lang, sign_up_id, created_at, next_try_at) SELECT id, 'sign_up', email, 'en', id, UTC_TIMESTAMP(), UTC_TIMESTAMP() - INTERVAL 1 HOUR FROM sign_up");
        exec('rm -r -- '.escapeshellarg(self::$site.'/shared/server/pools')); // The counts so far.
        self::fillIn(['EMAILS_PER_HOUR' => '10'] + self::settings());
        $limit = 'The site has sent as many emails%s as it may in an hour. The others wait. See EMAILS_PER_HOUR.'."\n";

        $player->askNewPassword();
        self::assertSame(\sprintf($limit, ' for sign-ups'), self::work(1));
        self::assertSame([$before + 1, 143], [$emails(), self::rows('waiting_email')], 'Seven of the first eight were for sign-ups.');
        $other->askNewPassword();
        self::assertSame(\sprintf($limit, ' for sign-ups'), self::work(1));
        self::assertSame($before + 2, $emails());
        $player->askNewPassword();
        $other->askNewPassword();
        self::assertSame(\sprintf($limit, ''), self::work(1), 'The tenth was the last one.');
        self::assertSame($before + 3, $emails());
    }

    /** Five refusals in a row end the turn of the players or that of the sign-ups, never both. */
    public function testRefusedEmailsOfPlayersHoldUpNoSignUp(): void
    {
        self::sql("INSERT INTO player (id, email, password, created_at) SELECT UNHEX(MD5(seq)), CONCAT('gone-', seq, '@example.test'), '', UTC_TIMESTAMP() FROM seq_1_to_6");
        self::sql("INSERT INTO waiting_email (id, kind, recipient, lang, created_at, next_try_at) SELECT id, 'new_password', email, 'en', UTC_TIMESTAMP(), UTC_TIMESTAMP() FROM player WHERE email LIKE 'gone-%'");
        ($visitor = self::visitor())->signUp();
        self::$server->behave("only $visitor->email");
        self::assertSame("The mail server refused 5 emails in a row, so the others wait. Its last error has the number 550.\n", self::work(1));
        self::assertCount(1, self::emailsTo($visitor));
        self::assertSame([[0, 0], ...array_fill(0, 5, [1, 0])], self::waiting('refusals'));
    }

    /** Players come first, and some mail servers break the connection because of an address. So this must not end the whole run. */
    #[TestWith(['break at RCPT', [1, 0]])]
    #[TestWith(['break', [0, 1]])]
    #[TestWith(['recipient ?', [1, 0]])]
    public function testABreakEndsOnlyTheTurnOfThePlayersOrThatOfTheSignUps(string $mode, array $tried): void
    {
        foreach ([self::player(), self::player()] as $player) {
            $player->askNewPassword();
        }
        self::visitor()->signUp();
        self::visitor()->signUp();
        exec('rm -r -- '.escapeshellarg(self::$site.'/shared/server/pools')); // The counts so far.
        self::fillIn(['EMAILS_PER_HOUR' => '2'] + self::settings());
        self::$server->behave($mode);
        self::assertSame("The connection to the mail server broke while it took an email.\n", self::work(1));
        $of = static fn (string $which) => self::database()->query("SELECT refusals, unfinished FROM passwords.waiting_email WHERE kind $which 'sign_up' ORDER BY refusals + unfinished")->fetchAll(\PDO::FETCH_NUM);
        self::assertSame([[0, 0], $tried], $of('<>'), 'The other player waits for the next run.');
        self::assertSame([[0, 0], $tried], $of('='), 'A sign-up had its turn too.');
        self::$server->behave();
        [$exit, $says] = 'break' === $mode ? [1, "The site has sent as many emails as it may in an hour. The others wait. See EMAILS_PER_HOUR.\n"] : [0, ''];
        self::assertSame($says, self::work($exit), 'Only an email that may have arrived counts for the hour.');
    }

    /** It took the address of the player before that. So what it says about the sign-up can't mean the sender. */
    public function testARefusalAfterABreakIsNoFaultOfTheSender(): void
    {
        self::player()->askNewPassword();
        ($visitor = self::visitor())->signUp();
        self::$server->behave("break at DATA\nnot $visitor->email");
        self::assertSame("The connection to the mail server broke while it took an email.\n", self::work(1));
        self::assertSame([[1, 0], [1, 0]], self::waiting());
    }

    /** The mail server doesn't take them, or accounts are closed again. Nothing else would ever delete them. */
    #[TestWith(['0'])]
    #[TestWith(['1'])]
    public function testNoEmailWaitsForEver(string $accounts): void
    {
        $player = self::player();
        $player->askNewPassword();
        self::sql('UPDATE waiting_email SET created_at = created_at - INTERVAL 61 MINUTE');
        foreach (['23:59', '24:01'] as $age) {
            self::sql("INSERT INTO waiting_email (id, kind, recipient, lang, created_at, next_try_at) VALUES (UNHEX(MD5('$age')), 'password_changed', '$player->email', 'en', UTC_TIMESTAMP() - INTERVAL '$age' HOUR_MINUTE, UTC_TIMESTAMP() + INTERVAL 1 HOUR)");
        }
        self::fillIn(['ACCOUNTS_ENABLED' => $accounts] + self::settings());
        self::assertSame('', self::work());
        self::assertSame(1, self::rows('waiting_email'));
        self::assertGreaterThan(0, self::database()->exec("DELETE FROM passwords.waiting_email WHERE id = UNHEX(MD5('23:59'))"), 'That one still has a minute.');
    }

    /** A link that this server would send, without waiting for its email. */
    private static function made(Browser $player, int $time, ?LinkToken $tokens = null): string
    {
        $password = self::database()->query("SELECT password FROM passwords.player WHERE email = '$player->email'")->fetchColumn();

        return ($tokens ?? new LinkToken(getenv('APP_SECRET')))->make(LinkToken::NEW_PASSWORD, self::id($player), "$time:$player->email:$password").dechex($time);
    }

    private static function id(Browser $player): Uuid
    {
        return Uuid::fromBinary(self::database()->query("SELECT id FROM passwords.player WHERE email = '$player->email'")->fetchColumn());
    }
}

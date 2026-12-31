<?php

namespace App\Tests;

use App\Email\Letters;
use App\Email\LinkToken;
use PHPUnit\Framework\Attributes\TestWith;
use Symfony\Component\Uid\Uuid;

/** Everything between a sign-up and a confirmed address. app:work runs by hand here, so that nothing leaves by itself. */
final class EmailsTest extends OnAHost
{
    protected const DATABASE = 'emails';
    protected const WEB_PORT = 8200;
    /** The only one on which Symfony encrypts from the start. CheckTest needs it too, so both are in one test suite. */
    private const PORT = 465;
    private const ADDRESS = 'https://drones.example.test';
    private static MailServer $server;
    /** What a job on a host would write into its log. */
    private static string $said = '';

    public static function setUpBeforeClass(): void
    {
        self::$server = new MailServer([self::PORT => 'ssl']);
        self::start('one');
        file_put_contents(self::$site.'/releases/one/config/packages/test.yaml', <<<'YAML'
            # So that a test can let an hour pass for this limit, but not for the one of a day.
            framework: { rate_limiter: { sign_up_address_hour: { policy: sliding_window, limit: '%env(int:SIGN_UPS_AN_HOUR)%', interval: '1 hour' } } }
            # Most of the time here would go into passwords. AccountsTest has the real cost.
            security: { password_hashers: { App\Entity\Player: { algorithm: auto, cost: 4 } } }
            YAML);
        self::prepare('one');
    }

    public static function tearDownAfterClass(): void
    {
        self::$server->stop();
        parent::tearDownAfterClass();
    }

    protected static function settings(): array
    {
        return ['MAIL_HOST' => 'localhost', 'MAIL_PORT' => self::PORT, 'MAIL_USER' => MailServer::USER, 'MAIL_PASSWORD' => self::$server->password, 'SITE_URL' => self::ADDRESS, 'EMAILS_PER_HOUR' => '10000', 'SIGN_UPS_AN_HOUR' => '100'] + parent::settings();
    }

    /** No log may hold an address, a link or its token, whatever went wrong. */
    protected function tearDown(): void
    {
        $log = self::$site.'/releases/one/var/error.log';
        $written = self::$said.(is_file($log) ? file_get_contents($log) : '');
        self::assertDoesNotMatchRegularExpression('~@|/confirm|[A-Za-z0-9_-]{43}|marmalade~', $written);
        self::$server->behave();
        self::fillIn(self::settings());
        self::database()->exec('DELETE FROM emails.sign_up');
        self::database()->exec('DELETE FROM emails.waiting_email');
    }

    #[TestWith(['en', "Confirm your email address for Darwin's Drones"])]
    #[TestWith(['fr', "Confirmez votre adresse e-mail pour Darwin's Drones"])]
    public function testAPlayerConfirmsTheAddressWithTheLinkAndThePassword(string $lang, string $subject): void
    {
        $player = self::visitor();
        // A visitor chooses the host name of a request, so the link must not take it from there.
        self::assertSame('202', $player->send('POST', '/api/account', ['lang' => $lang] + $player->newAccount(), ['Host: elsewhere.example.test', 'Cookie: __Host-dd_session='.$player->sessionId()])->outcome());
        self::assertSame([], self::emailsTo($player), 'The request itself sends nothing.');
        self::assertSame('', self::work());
        self::assertSame([], self::waiting());

        [$email] = self::emailsTo($player);
        self::assertSame($subject, $email['subject']);
        self::assertStringContainsString("\nFrom: Darwin's Drones <".getenv('MAIL_FROM').">\n", $email['head']);
        self::assertStringContainsString("\nContent-Type: text/plain; charset=utf-8\n", $email['head']);
        self::assertStringContainsString("\nAuto-Submitted: auto-generated\n", $email['head']);
        self::assertMatchesRegularExpression('~\n\n'.preg_quote(self::ADDRESS).'/#/confirm/[A-Za-z0-9_-]{43}\n\n~', $email['text']);
        self::assertSame(1, substr_count($email['text'], '://'));

        $link = self::link($email);
        self::assertSame('405 method_not_allowed', $player->send('GET', '/api/account/confirmation')->outcome(), 'A mail scanner only opens links.');
        self::assertSame('401 invalid_credentials', $player->signIn()->outcome(), 'Not before the address is confirmed.');
        self::assertSame('403 wrong_password', $player->confirmLink($link, 'another password')->outcome());
        self::assertNull($player->session()->data['user']);
        $before = $player->sessionId();
        $reply = $player->confirmLink($link);
        self::assertSame([200, $player->email], [$reply->status, $reply->data['user']['email'] ?? null]);
        self::assertSame($reply->data['user'], $player->session()->data['user'], 'The player is signed in.');
        self::assertNotSame($before, $player->sessionId());

        self::assertSame('410 link_expired', $player->confirmLink($link)->outcome(), 'It works once.');
        self::assertSame('410 link_expired', self::visitor()->confirmLink($link, $player->password)->outcome());
        self::assertSame(200, $player->signIn()->status);
        self::assertSame('', self::work());
        self::assertCount(1, self::emailsTo($player));
    }

    /** The one important rule: whoever has the mailbox gets in, and never with a stranger's password. */
    public function testAStrangersSignUpNeverOpensTheAccount(): void
    {
        [$owner, $stranger] = [self::visitor(), self::visitor()];
        $stranger->email = $owner->email;
        $stranger->signUp();
        // The owner tries the stranger's link first, because the right one ends all others. The database only keeps seconds.
        self::sql('UPDATE waiting_email SET next_try_at = next_try_at - INTERVAL 1 SECOND');
        $owner->signUp();
        self::work();
        $emails = self::emailsTo($owner);
        self::assertCount(2, $emails);
        $outcomes = [];
        foreach ($emails as $email) {
            $outcomes[self::link($email)] = $owner->confirmLink(self::link($email))->outcome();
        }
        self::assertSame(['403 wrong_password', '200'], array_values($outcomes));
        self::assertSame($owner->email, $owner->session()->data['user']['email']);
        // Not even with the stranger's link and the stranger's password.
        self::assertSame('410 link_expired', $stranger->confirmLink(array_key_first($outcomes))->outcome());
        self::assertSame('401 invalid_credentials', $stranger->signIn()->outcome());
        self::assertSame(200, $owner->signIn()->status);
    }

    public function testOnlyTheMailboxLearnsThatAnAddressHasAnAccount(): void
    {
        $player = self::player();
        $stranger = self::visitor();
        $new = $stranger->signUp();
        $stranger->email = $player->email;
        foreach (['en' => 'You already have', 'fr' => 'Vous avez déjà'] as $lang => $subject) {
            $known = $stranger->signUp(['lang' => $lang]);
            self::assertSame([$new->status, $new->body, array_keys($new->headers)], [$known->status, $known->body, array_keys($known->headers)]);
            self::assertSame('', self::work());
            $emails = self::emailsTo($player);
            $email = end($emails);
            self::assertStringStartsWith($subject, $email['subject']);
            self::assertStringContainsString("\n\n".self::ADDRESS."/\n\n", $email['text']);
            self::assertStringNotContainsString('confirm', $email['text']);
        }
        self::assertSame(1, self::rows('sign_up'), 'Nobody can confirm the last two, so they go.');
        self::assertSame(200, $player->signIn()->status);
    }

    /** Two sign-ups for one address, and both emails are open in the mailbox. The second link is too late. */
    public function testAfterOneSignUpIsConfirmedTheOthersAreGone(): void
    {
        $player = self::visitor();
        $player->signUp();
        $player->signUp();
        self::work();
        $player->signUp(); // This one still waits to be sent.
        [$first, $second] = self::emailsTo($player);
        self::assertSame(200, $player->confirmLink(self::link($first))->status);
        self::assertSame('410 link_expired', $player->confirmLink(self::link($second))->outcome());
        self::assertSame([], self::waiting());
        self::work();
        self::assertCount(2, self::emailsTo($player));
    }

    public function testALinkSignsOutWhoeverWasSignedInBefore(): void
    {
        $someone = self::player();
        $before = $someone->sessionId();
        $player = self::visitor();
        $player->signUp();
        self::work();
        $reply = $someone->confirmLink(self::link(self::emailsTo($player)[0]), $player->password);
        self::assertSame($player->email, $reply->data['user']['email']);
        self::assertNull(Reply::to('GET', '/api/session', 'http://'.self::address('one'), ["Cookie: __Host-dd_session=$before"])->data['user']);
    }

    public function testALinkWorksForADay(): void
    {
        [$early, $late, $unsent] = [self::visitor(), self::visitor(), self::visitor()];
        $early->signUp();
        $late->signUp();
        self::work();
        $unsent->signUp();
        foreach ([[$early, '23:59'], [$late, '24:01'], [$unsent, '24:01']] as [$player, $age]) {
            self::sql("UPDATE sign_up SET created_at = created_at - INTERVAL '$age' HOUR_MINUTE WHERE email = '$player->email'");
        }
        self::assertSame(200, $early->confirmLink(self::link(self::emailsTo($early)[0]))->status);
        self::assertSame('410 link_expired', $late->confirmLink(self::link(self::emailsTo($late)[0]))->outcome(), 'Even before the job removes it.');
        self::work();
        self::assertSame([0, []], [self::rows('sign_up'), self::emailsTo($unsent)], 'An email with a link that no longer works must not leave.');
    }

    /** Checking the password takes a moment, and the day can end in it. */
    public function testALinkThatEndsWhileItIsUsedIsTooOld(): void
    {
        $player = self::visitor();
        $player->signUp();
        self::work();
        // At this cost, one check takes longer than the two seconds that are left.
        $slow = password_hash($player->password, \PASSWORD_BCRYPT, ['cost' => 16]);
        self::sql("UPDATE sign_up SET password = '$slow', created_at = UTC_TIMESTAMP() - INTERVAL 1 DAY + INTERVAL 2 SECOND");
        $start = microtime(true);
        self::assertSame('410 link_expired', $player->confirmLink(self::link(self::emailsTo($player)[0]))->outcome());
        self::assertGreaterThan(2, microtime(true) - $start, 'Otherwise it was too old from the start, or this computer needs a higher cost.');
    }

    public function testOnlyALinkFromThisServerCounts(): void
    {
        $player = self::visitor();
        $player->signUp();
        self::work();
        $link = self::link(self::emailsTo($player)[0]);
        $id = Uuid::fromBinary(self::database()->query('SELECT id FROM emails.sign_up')->fetchColumn());
        $secret = getenv('APP_SECRET');
        self::assertSame($link, (new LinkToken($secret))->make(LinkToken::CONFIRM, $id));
        foreach ([
            'cut short' => substr($link, 0, -1),
            'with more behind it' => $link.'A',
            'changed' => substr_replace($link, 'A' === $link[40] ? 'B' : 'A', 40, 1),
            'the same bytes, written differently' => substr($link, 0, -1).\chr(\ord($link[42]) + 1),
            'for something else' => (new LinkToken($secret))->make('reset', $id),
            'from another server' => (new LinkToken($secret.'x'))->make(LinkToken::CONFIRM, $id),
            'without a sign-up' => (new LinkToken($secret))->make(LinkToken::CONFIRM, Uuid::v4()),
            'the ID alone' => rtrim(strtr(base64_encode($id->toBinary()), '+/', '-_'), '='),
            'empty' => '',
        ] as $case => $token) {
            self::assertSame('410 link_expired', self::visitor()->confirmLink($token, $player->password)->outcome(), $case);
        }
        self::assertSame('400 unexpected_input', $player->confirmLink('a.b')->outcome());
        self::assertSame('410 link_expired', $player->send('POST', '/api/account/confirmation')->outcome());
        self::assertSame('403 wrong_password', $player->send('POST', '/api/account/confirmation', ['token' => $link])->outcome());
        self::assertSame(200, $player->confirmLink($link)->status);
    }

    /** Some mail programs leave out a dash at the end of a link. */
    public function testALinkAlwaysEndsWithALetterOrADigit(): void
    {
        $tokens = new LinkToken('secret');
        for ($i = 0; $i < 500; ++$i) {
            self::assertMatchesRegularExpression('/^[A-Za-z0-9_-]{42}[A-Za-z0-9]$/D', $tokens->make(LinkToken::CONFIRM, $id = Uuid::v4()));
            self::assertTrue($id->equals($tokens->read(LinkToken::CONFIRM, $tokens->make(LinkToken::CONFIRM, $id))));
        }
    }

    public function testThePasswordForALinkCanOnlyBeGuessedFiveTimesAMinute(): void
    {
        [$player, $other] = [self::visitor(), self::visitor()];
        $player->signUp();
        $other->signUp();
        self::work();
        $link = self::link(self::emailsTo($player)[0]);
        for ($i = 0; $i < 5; ++$i) {
            self::assertSame('403 wrong_password', self::visitor()->confirmLink($link, "a guess, number $i")->outcome());
        }
        $refused = self::visitor()->confirmLink($link, $player->password);
        self::assertSame('429 too_many_attempts', $refused->outcome());
        self::assertGreaterThan(0, (int) $refused->headers['retry-after'][0]);
        self::assertSame(200, $other->confirmLink(self::link(self::emailsTo($other)[0]))->status, 'Another link still works.');
        // One visitor can't try many links either.
        for ($i = 0; $i < 24; ++$i) {
            $other->confirmLink('a');
        }
        self::assertSame('429 too_many_attempts', $other->confirmLink('a')->outcome());
    }

    /** The answer stays the same, so nobody learns that somebody has just tried this address. */
    public function testAnAddressGetsTenEmailsADay(): void
    {
        $email = self::visitor()->email;
        // The first hour keeps three. The others get no email, so they must not use up the day.
        foreach (['3' => 3, '100' => 10] as $anHour => $kept) {
            self::fillIn(['SIGN_UPS_AN_HOUR' => (string) $anHour] + self::settings());
            for ($i = 0; $i < 12; ++$i) {
                self::assertSame('202', self::visitor()->signUp(['email' => $email])->outcome());
            }
            self::assertSame($kept, self::rows('sign_up'));
        }
        self::assertSame(10, self::rows('waiting_email'));
    }

    /** An answer that comes sooner would tell that somebody has just tried this address. The disk takes most of that time. */
    public function testASignUpThatIsNotKeptIsTheSameWork(): void
    {
        self::fillIn(['SIGN_UPS_AN_HOUR' => '1'] + self::settings());
        $database = self::database();
        $database->exec('USE emails');
        // This table keeps what a rollback would take back.
        $database->exec('CREATE TABLE done (what VARCHAR(30)) ENGINE=MyISAM');
        try {
            foreach (['INSERT ON sign_up', 'INSERT ON waiting_email', 'DELETE ON sign_up'] as $i => $what) {
                $database->exec("CREATE TRIGGER done_$i AFTER $what FOR EACH ROW INSERT INTO done VALUES ('$what')");
            }
            $email = self::visitor()->email;
            self::assertSame('202', self::visitor()->signUp(['email' => $email])->outcome());
            self::assertSame('202', self::visitor()->signUp(['email' => $email])->outcome());
            self::assertSame(1, self::rows('sign_up'));
            self::assertSame(['INSERT ON sign_up', 'INSERT ON waiting_email', 'INSERT ON sign_up', 'INSERT ON waiting_email', 'DELETE ON sign_up'], $database->query('SELECT what FROM done')->fetchAll(\PDO::FETCH_COLUMN));
        } finally {
            foreach ([0, 1, 2] as $i) {
                $database->exec("DROP TRIGGER IF EXISTS done_$i");
            }
            $database->exec('DROP TABLE done');
        }
    }

    /**
     * It said no, so the email hasn't arrived, and it's safe to try again. No number proves that the address is wrong, so
     * the email only goes with its sign-up.
     */
    #[TestWith(['recipient 451', 0])]
    #[TestWith(['recipient 421', 0])]
    #[TestWith(['recipient 550', 0])]
    #[TestWith(['content 451', 7])]
    #[TestWith(['content 550', 7])]
    public function testARefusedEmailIsTriedForADay(string $mode, int $taken): void
    {
        self::visitor()->signUp();
        self::$server->behave($mode);
        $before = \count(self::$server->emails());
        foreach ([1, 5, 30, 120, 120, 120, 120] as $i => $minutes) {
            self::assertSame('The mail server refused an email. Its error has the number '.substr($mode, -3).".\n", self::work(1));
            self::assertSame([[$i + 1, 0]], self::waiting());
            self::later($minutes);
        }
        self::assertCount($before + $taken, self::$server->emails());
        self::sql("UPDATE sign_up SET created_at = created_at - INTERVAL '24:01' HOUR_MINUTE");
        self::assertSame('', self::work());
        self::assertSame([], self::waiting());
    }

    /**
     * For example, the host has stopped this mail account. A run ends after five refusals, so the others wait no longer
     * than they must. If the five have false addresses, everybody else comes before them from then on.
     */
    public function testAMailServerThatRefusesEverybodyCostsNobodyTheEmail(): void
    {
        $players = [];
        for ($i = 0; $i < 7; ++$i) {
            ($players[] = self::visitor())->signUp();
            self::sql('UPDATE waiting_email SET created_at = created_at - INTERVAL 1 SECOND, next_try_at = next_try_at - INTERVAL 1 SECOND');
        }
        self::$server->behave('recipient 550');
        self::assertSame("The mail server refused 5 emails in a row, so this run ended. Its last error has the number 550.\n", self::work(1));
        self::assertSame([[1, 0], [1, 0], [1, 0], [1, 0], [1, 0], [0, 0], [0, 0]], self::waiting());

        self::sql('UPDATE waiting_email SET next_try_at = next_try_at - INTERVAL 1 MINUTE');
        self::$server->behave('only '.$players[6]->email);
        self::assertSame("The mail server refused 5 emails in a row, so this run ended. Its last error has the number 550.\n", self::work(1));
        self::assertCount(1, self::emailsTo($players[6]));

        self::$server->behave();
        self::sql('UPDATE waiting_email SET next_try_at = next_try_at - INTERVAL 5 MINUTE');
        self::assertSame('', self::work());
        self::assertSame(array_fill(0, 7, 1), array_map(static fn (Browser $player) => \count(self::emailsTo($player)), $players));
    }

    /** The mail server also refuses the one mailbox that has to exist, but it takes emails for others. */
    public function testOneRefusedEmailHoldsUpNoOther(): void
    {
        [$player, $other] = [self::visitor(), self::visitor()];
        $player->signUp();
        self::sql('UPDATE waiting_email SET created_at = created_at - INTERVAL 1 SECOND, next_try_at = next_try_at - INTERVAL 1 SECOND');
        $other->signUp();
        self::$server->behave("not $player->email");
        self::assertSame("The mail server refused an email. Its error has the number 550.\n", self::work(1));
        self::assertCount(1, self::emailsTo($other));
        self::later(10);
        self::assertSame("No email can leave. The mail server takes none from MAIL_FROM. Its error has the number 550.\n", self::work(1));
        // It waits again, or it would be the first in every run.
        self::assertSame([[0, 0]], self::waiting());
        ($next = self::visitor())->signUp();
        self::assertSame('', self::work());
        self::assertCount(1, self::emailsTo($next));
    }

    public function testARefusedEmailArrivesOnceTheServerTakesIt(): void
    {
        [$player, $other] = [self::visitor(), self::visitor()];
        $player->signUp();
        self::$server->behave('recipient 451');
        self::work(1);
        self::$server->behave();
        $other->signUp();
        self::assertSame('', self::work());
        self::assertCount(1, self::emailsTo($other), 'The others need not wait for it.');
        self::later(1);
        self::assertSame('', self::work());
        self::assertSame(200, $player->confirmLink(self::link(self::emailsTo($player)[0]))->status);
    }

    /** Before the mail server has all of it, no email arrives. So this is no repeat, and nobody may lose the email. */
    #[TestWith(['break at MAIL', 0])]
    #[TestWith(['break at RCPT', 1])]
    #[TestWith(['break at DATA', 1])]
    #[TestWith(['recipient ?', 1])]
    public function testAnEmailThatCannotHaveArrivedIsNotLost(string $mode, int $lost): void
    {
        $player = self::visitor();
        $player->signUp();
        self::$server->behave($mode);
        $says = $lost ? 'The connection to the mail server broke while it took an email.' : 'No email can leave. The mail server gives no answer, or it refuses the sign-in. app:check says which.';
        foreach ([1, 5] as $i => $minutes) {
            self::assertSame("$says\n", self::work(1));
            self::assertSame([[$lost * ($i + 1), 0]], self::waiting());
            $lost && self::later($minutes);
        }
        self::assertSame([], self::emailsTo($player));
        self::$server->behave();
        self::assertSame('', self::work());
        self::assertCount(1, self::emailsTo($player));
    }

    /** Each break ends a run. So a few addresses at which the connection breaks could hold up all new players. */
    #[TestWith(['refusals'])]
    #[TestWith(['unfinished'])]
    public function testNewEmailsComeBeforeThoseThatFailed(string $failed): void
    {
        self::visitor()->signUp();
        self::sql("UPDATE waiting_email SET $failed = 1, created_at = created_at - INTERVAL 1 MINUTE");
        self::visitor()->signUp();
        self::$server->behave('break at RCPT');
        self::work(1);
        self::assertSame(['refusals' => [1, 0], 'unfinished' => [0, 1]][$failed], self::waiting()[0], 'The old one was not tried.');
        self::assertSame([1, 0], self::waiting()[1]);
    }

    /** One that was put back is older, but not due for as long. Otherwise a few of them could stand in front for good. */
    public function testTheEmailThatIsDueForLongestComesFirst(): void
    {
        self::visitor()->signUp();
        self::sql('UPDATE waiting_email SET created_at = created_at - INTERVAL 1 HOUR');
        self::visitor()->signUp();
        self::sql('UPDATE waiting_email SET next_try_at = next_try_at - INTERVAL 1 MINUTE WHERE created_at > UTC_TIMESTAMP() - INTERVAL 30 MINUTE');
        self::$server->behave('break at RCPT');
        self::work(1);
        self::assertSame([[0, 0], [1, 0]], self::waiting());
    }

    /** Without this, the same player could get the same email every minute. */
    #[TestWith(['break'])]
    #[TestWith(['kill'])]
    public function testAnEmailWithAnUnknownEndIsRepeatedOnlyOnce(string $end): void
    {
        $player = self::visitor();
        $player->signUp();
        $interrupted = static function () use ($end, $player): void {
            self::$server->behave('kill' === $end ? 'hang' : 'break');
            if ('break' === $end) {
                self::assertSame("The connection to the mail server broke while it took an email.\n", self::work(1));

                return;
            }
            // The mail server has the email, and the job dies before it hears so.
            $before = \count(self::emailsTo($player));
            $job = proc_open(self::job(), [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes, self::$site.'/releases/one');
            for ($i = 0; $i < 200 && \count(self::emailsTo($player)) === $before; ++$i) {
                usleep(50_000);
            }
            proc_terminate($job, 9);
            proc_close($job);
        };
        $interrupted();
        self::assertSame([[0, 1]], self::waiting());
        self::$server->behave();
        // Until then, nobody knows whether the first run still goes on.
        self::later(10);
        self::assertCount(1, self::emailsTo($player));
        $interrupted();
        self::assertSame([[0, 2]], self::waiting());
        self::later(10);
        self::$server->behave();
        self::assertSame('', self::work());
        self::assertSame([], self::waiting());
        [$first, $second] = $emails = self::emailsTo($player);
        self::assertCount(2, $emails);
        self::assertSame($first['id'], $second['id'], 'A mailbox can tell that it is the same one.');
        self::assertSame(200, $player->confirmLink(self::link($second))->status);
    }

    /** Neither the visitor nor the job may wait for long. */
    public function testAMailServerThatHangsHoldsUpNobody(): void
    {
        [$player, $other] = [self::visitor(), self::visitor()];
        $player->signUp();
        self::$server->behave('hang at DATA');
        $start = microtime(true);
        $job = proc_open(self::job(), [1 => ['pipe', 'w']], $pipes, self::$site.'/releases/one');
        for ($i = 0; $i < 200 && [[0, 1]] !== self::waiting(); ++$i) {
            usleep(50_000);
        }
        $asked = microtime(true);
        self::assertSame('202', $other->signUp()->outcome());
        self::assertLessThan(3, microtime(true) - $asked);
        self::$said .= $text = stream_get_contents($pipes[1]);
        self::assertSame(1, proc_close($job));
        self::assertSame("The connection to the mail server broke while it took an email.\n", $text);
        self::assertLessThan(20, microtime(true) - $start);
        self::assertEqualsCanonicalizing([[1, 0], [0, 0]], self::waiting());
    }

    /** It looks for viruses, for example. Giving up after ten seconds would send the email twice. */
    public function testAMailServerMayThinkAtTheEnd(): void
    {
        $player = self::visitor();
        $player->signUp();
        self::$server->behave('slow');
        self::assertSame('', self::work());
        self::assertSame([], self::waiting());
        self::assertCount(1, self::emailsTo($player));
    }

    #[TestWith([['MAIL_PASSWORD' => 'another one']])]
    #[TestWith([['MAIL_PORT' => '466']])]
    #[TestWith([[], 'no sign-in'])]
    #[TestWith([[], '454'])]
    #[TestWith([[], 'sender 550', 'The mail server takes none from MAIL_FROM. Its error has the number 550.'])]
    #[TestWith([[], 'late sender 550', 'The mail server takes none from MAIL_FROM. Its error has the number 550.'])]
    #[TestWith([[], 'late sender 451', 'The mail server takes none from MAIL_FROM. Its error has the number 451.'])]
    #[TestWith([[], 'sender 421', 'The mail server takes none from MAIL_FROM. Its error has the number 421.'])]
    public function testEmailsWaitWhileTheMailServerCannotBeUsed(array $settings, string $mode = '', string $why = 'The mail server gives no answer, or it refuses the sign-in. app:check says which.'): void
    {
        $player = self::visitor();
        $player->signUp();
        self::fillIn($settings + self::settings());
        self::$server->behave($mode);
        for ($i = 0; $i < 7; ++$i) {
            self::assertSame("No email can leave. $why\n", self::work(1));
            // At the recipient, the number could also mean this address. So the others must get their turn.
            str_starts_with($mode, 'late') && self::later(10);
        }
        self::assertSame([[0, 0]], self::waiting(), 'That is not the fault of this email.');
        self::fillIn(self::settings());
        self::$server->behave();
        self::assertSame('', self::work());
        self::assertCount(1, self::emailsTo($player));
    }

    /** The host's job starts every minute, even if the one before still runs. */
    public function testJobsAtTheSameMomentSendEachEmailOnce(): void
    {
        $players = [];
        for ($i = 0; $i < 6; ++$i) {
            ($players[] = self::visitor())->signUp();
        }
        self::assertSame(['', '', '', ''], self::workAtOnce(4));
        self::assertSame(array_fill(0, 6, 1), array_map(static fn (Browser $player) => \count(self::emailsTo($player)), $players));
        self::assertSame([], self::waiting());

        // Both know of this email before either gets to send it. The first can't tell whether it arrived.
        ($player = self::visitor())->signUp();
        self::$server->behave('late break');
        self::assertEqualsCanonicalizing(["The connection to the mail server broke while it took an email.\n", ''], self::workAtOnce(2));
        self::assertCount(1, self::emailsTo($player));
        self::assertSame([[0, 1]], self::waiting());
    }

    /** A visitor's sign-up isn't finished yet when the job looks. Neither may wait for the other. */
    #[TestWith(['0'])]
    #[TestWith(['1'])]
    public function testASignUpAndTheJobDoNotHoldUpEachOther(string $accounts): void
    {
        ($old = self::visitor())->signUp();
        self::sql("UPDATE sign_up SET created_at = created_at - INTERVAL 25 HOUR WHERE email = '$old->email'");
        self::fillIn(['ACCOUNTS_ENABLED' => $accounts] + self::settings());
        $visitor = self::database();
        $visitor->exec('USE emails');
        $visitor->beginTransaction();
        $visitor->exec("INSERT INTO sign_up (id, email, password, created_at) VALUES (UNHEX(MD5('x')), 'pip@example.test', '', UTC_TIMESTAMP())");
        $visitor->exec("INSERT INTO waiting_email (id, kind, recipient, lang, sign_up_id, created_at, next_try_at) VALUES (UNHEX(MD5('x')), 'sign_up', 'pip@example.test', 'en', UNHEX(MD5('x')), UTC_TIMESTAMP(), UTC_TIMESTAMP())");
        self::assertSame('', self::work());
        $visitor->commit();
        self::assertSame(1, self::rows('sign_up'), 'Only the old one is gone.');
    }

    /**
     * Two changes that wait for each other can't be arranged here, so a trigger says what the database would say. After
     * an email has left, it must not be sent again because of that.
     */
    public function testADeadlockRepeatsNoEmailAndEndsNoJob(): void
    {
        ($player = self::visitor())->signUp();
        self::deadlocks('DELETE ON waiting_email', times: 2);
        self::deadlocks('UPDATE ON waiting_email', times: 1);
        try {
            self::assertSame('', self::work());
        } finally {
            self::noDeadlocks();
        }
        self::assertSame([], self::waiting());
        self::assertCount(1, self::emailsTo($player));
    }

    /** It undoes everything, so the visitor can try again. */
    public function testAfterADeadlockAVisitorCanTryAgain(): void
    {
        $player = self::visitor();
        try {
            self::deadlocks('INSERT ON waiting_email', times: 1);
            self::assertSame(['503 unavailable', 0, '202', 1], [$player->signUp()->outcome(), self::rows('sign_up'), $player->signUp()->outcome(), self::rows('sign_up')]);
            self::work();
            $link = self::link(self::emailsTo($player)[0]);
            self::deadlocks('DELETE ON sign_up', times: 1);
            self::assertSame(['503 unavailable', '200'], [$player->confirmLink($link)->outcome(), $player->confirmLink($link)->outcome()]);
        } finally {
            self::noDeadlocks();
        }
        self::assertSame($player->email, $player->session()->data['user']['email'] ?? null);
    }

    /** Otherwise false sign-ups could use up the hour, and no player could get a new password. */
    public function testSignUpsLeaveTheLastFifthOfAnHoursEmails(): void
    {
        exec('rm -r -- '.escapeshellarg(self::$site.'/shared/server/pools')); // The counts so far.
        self::fillIn(['EMAILS_PER_HOUR' => '10'] + self::settings());
        // Two visitors can sign up ten times with addresses that don't work. That must not stop everybody else.
        foreach (['recipient 550', 'recipient 451', 'content 451', 'sender 550', 'break at DATA'] as $mode) {
            for ($i = 0; $i < 2; ++$i) {
                self::visitor()->signUp();
            }
            self::$server->behave($mode);
            self::work(1);
        }
        self::$server->behave();
        self::sql('DELETE FROM waiting_email');
        $before = \count(self::$server->emails());
        for ($i = 0; $i < 9; ++$i) {
            self::visitor()->signUp();
        }
        $limit = "The site has sent as many emails for sign-ups as it may in an hour. The others wait. See EMAILS_PER_HOUR.\n";
        self::assertSame([$limit, $limit], [self::work(1), self::work(1)]);
        self::assertCount($before + 8, self::$server->emails());
        self::assertSame([[0, 0]], self::waiting());
        self::fillIn(['EMAILS_PER_HOUR' => '20'] + self::settings());
        self::assertSame('', self::work());
        self::assertCount($before + 9, self::$server->emails());
    }

    /** An earlier release can find these after a rollback. */
    public function testAnEmailOfAnotherReleaseIsLeftAlone(): void
    {
        self::sql("INSERT INTO waiting_email (id, kind, recipient, lang, created_at, next_try_at) VALUES (UNHEX(MD5('x')), 'from_later', 'pip@example.test', 'en', UTC_TIMESTAMP() - INTERVAL 1 DAY, UTC_TIMESTAMP() - INTERVAL 1 DAY)");
        $player = self::visitor();
        $player->signUp();
        self::assertSame('', self::work());
        self::assertCount(1, self::emailsTo($player));
        self::assertSame([[0, 0]], self::waiting());
    }

    /** This is how a host runs until its owner opens accounts, or after they have closed them again. */
    public function testNoEmailLeavesWhileAccountsAreClosed(): void
    {
        $player = self::visitor();
        $player->signUp();
        $old = static function (): void {
            self::fillIn(self::settings());
            ($other = self::visitor())->signUp();
            self::sql("UPDATE sign_up SET created_at = created_at - INTERVAL '24:01' HOUR_MINUTE WHERE email = '$other->email'");
            self::assertSame(2, self::rows('sign_up'));
        };
        $old();
        self::fillIn(['ACCOUNTS_ENABLED' => '0'] + self::settings());
        self::assertSame('', self::work());
        self::assertSame('', self::console('one', 'app:work -v')[1]);
        self::assertSame([[], [[0, 0]]], [self::emailsTo($player), self::waiting()]);
        self::assertSame(1, self::rows('sign_up'), 'Old sign-ups go all the same.');
        $old();
        // Even with the mail settings of the example, or with a typing mistake.
        $wrong = ['MAIL_PASSWORD' => 'change-me', 'EMAILS_PER_HOUR' => 'fifty'];
        self::fillIn(['ACCOUNTS_ENABLED' => '0'] + $wrong + self::settings());
        self::assertSame('', self::work());
        self::assertSame(1, self::rows('sign_up'));
        self::fillIn($wrong + self::settings());
        self::assertSame("MAIL_PASSWORD still has its example value.\nEMAILS_PER_HOUR must be a number, such as 50.\n", self::work(1));
    }

    /** bin/local up has a real mail server, which reads an email as strictly as others do. */
    public function testAnotherMailServerReadsTheSame(): void
    {
        self::fillIn(array_intersect_key(parent::settings(), ['MAIL_HOST' => 0, 'MAIL_PORT' => 0, 'MAIL_USER' => 0, 'MAIL_PASSWORD' => 0]) + self::settings());
        $player = self::visitor();
        $player->signUp(['lang' => 'fr']);
        self::assertSame('', self::work());
        $read = static fn (string $address) => json_decode(file_get_contents("http://mail:8025/api/v1/$address"), true);
        $found = $read('search?query='.urlencode("to:$player->email"))['messages'];
        self::assertCount(1, $found);
        $email = $read('message/'.$found[0]['ID']);
        self::assertSame(["Darwin's Drones", '', "Confirmez votre adresse e-mail pour Darwin's Drones"], [$email['From']['Name'], $email['HTML'], $email['Subject']]);
        self::assertStringContainsString("a été faite avec cette adresse e-mail. Pour la confirmer, ouvrez ce lien et saisissez le mot de passe choisi à l'inscription\u{A0}:", $email['Text']);
        self::assertSame(200, $player->confirmLink(self::link(['text' => str_replace("\r\n", "\n", $email['Text'])]))->status);
    }

    /** They are for people, and a mail program may not wrap long lines. */
    public function testEveryTextIsShortAndPlain(): void
    {
        foreach (['en', 'fr'] as $lang) {
            foreach ([Letters::confirm($lang, 'LINK'), Letters::known($lang, 'LINK')] as $letter) {
                self::assertNull($letter->getHtmlBody());
                self::assertLessThan(600, \strlen($letter->getTextBody()));
                self::assertLessThan(60, mb_strlen($letter->getSubject()));
                self::assertStringContainsString("\n\nLINK\n\n", $letter->getTextBody());
                // In French, a space belongs before these, and no line may start with one of them.
                self::assertSame('fr' === $lang ? 1 : 0, preg_match('/\x{A0}[:?]/u', $letter->getTextBody()));
                self::assertDoesNotMatchRegularExpression('/ [:;?!]/', $letter->getSubject().$letter->getTextBody());
            }
        }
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
        self::work();
        self::assertSame(200, $player->confirmLink(self::link(self::emailsTo($player)[0]))->status);

        return $player;
    }

    /** @return list<string> */
    private static function job(): array
    {
        return ['env', '-i', 'PATH='.getenv('PATH'), 'SSL_CERT_FILE='.self::$server->certificate, 'php', 'bin/console', 'app:work'];
    }

    /** Runs the job once. */
    private static function work(int $expected = 0): string
    {
        $job = proc_open(self::job(), [1 => ['pipe', 'w'], 2 => ['redirect', 1]], $pipes, self::$site.'/releases/one');
        self::$said .= $text = stream_get_contents($pipes[1]);
        self::assertSame($expected, proc_close($job), $text);

        return $text;
    }

    /** @return list<string> what each of them says. One without a fault says nothing. */
    private static function workAtOnce(int $jobs): array
    {
        $started = array_map(static fn () => [proc_open(self::job(), [1 => ['pipe', 'w'], 2 => ['redirect', 1]], $pipes, self::$site.'/releases/one'), $pipes[1]], range(1, $jobs));

        return array_map(static function (array $job): string {
            self::$said .= $text = stream_get_contents($job[1]);
            self::assertSame('' === $text ? 0 : 1, proc_close($job[0]), $text);

            return $text;
        }, $started);
    }

    /** @return list<array{id: string, subject: string, head: string, text: string}> */
    private static function emailsTo(Browser $player): array
    {
        $found = [];
        foreach (self::$server->emails() as $email) {
            [$head, $body] = explode("\n\n", $email, 2);
            if (str_contains($head, "\nTo: $player->email\n")) {
                preg_match('/^Message-ID: (.+)$/m', $head, $id);
                $found[] = ['id' => $id[1], 'subject' => iconv_mime_decode_headers($head, 0, 'UTF-8')['Subject'], 'head' => "\n$head\n", 'text' => quoted_printable_decode($body)];
            }
        }

        return $found;
    }

    /** @param array{text: string} $email */
    private static function link(array $email): string
    {
        self::assertSame(1, preg_match('~/#/confirm/(\S+)\n~', $email['text'], $link));

        return $link[1];
    }

    /** @return list<array{int, int}> how often each waiting email was refused, and how many tries had no known end */
    private static function waiting(): array
    {
        return self::database()->query('SELECT refusals, unfinished FROM emails.waiting_email ORDER BY created_at')->fetchAll(\PDO::FETCH_NUM);
    }

    /** @param string $change such as DELETE ON waiting_email */
    private static function deadlocks(string $change, int $times): void
    {
        $name = 'deadlock_'.md5($change);
        $database = self::database();
        $database->exec('USE emails');
        // This table keeps the count when the change is undone.
        $database->exec("CREATE TABLE $name (what INT) ENGINE=MyISAM");
        $database->exec("CREATE TRIGGER $name BEFORE $change FOR EACH ROW IF (SELECT COUNT(*) FROM $name) < $times THEN INSERT INTO $name VALUES (1); SIGNAL SQLSTATE '40001' SET MYSQL_ERRNO = 1213; END IF");
    }

    private static function noDeadlocks(): void
    {
        $database = self::database();
        foreach ($database->query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'emails' AND table_name LIKE 'deadlock\_%'")->fetchAll(\PDO::FETCH_COLUMN) as $name) {
            $database->exec("DROP TRIGGER IF EXISTS emails.$name");
            $database->exec("DROP TABLE emails.$name");
        }
    }

    private static function later(int $minutes): void
    {
        self::sql("UPDATE waiting_email SET next_try_at = next_try_at - INTERVAL $minutes * 60 - 20 SECOND");
        self::assertSame('', self::work(), "Not before $minutes minutes have passed.");
        self::sql('UPDATE waiting_email SET next_try_at = next_try_at - INTERVAL 20 SECOND');
    }

    private static function rows(string $table): int
    {
        return (int) self::database()->query("SELECT COUNT(*) FROM emails.$table")->fetchColumn();
    }

    private static function sql(string $statement): void
    {
        $database = self::database();
        $database->exec('USE emails');
        self::assertGreaterThan(0, $database->exec($statement));
    }
}

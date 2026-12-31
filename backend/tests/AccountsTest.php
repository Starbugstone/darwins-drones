<?php

namespace App\Tests;

use App\Http\AccountGuard;
use App\Http\ApiProblem;
use App\Http\PlayerFields;
use App\Http\Problem;
use App\Http\SessionView;
use App\Kernel;
use App\Settings;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Psr\Log\AbstractLogger;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\HttpKernelInterface;
use Symfony\Component\Security\Csrf\CsrfTokenManager;

final class AccountsTest extends TestCase
{
    public function testAConfirmedPlayerSignsInOnTwoDevicesAndSignsOutOfOne(): void
    {
        $first = Browser::player();
        $user = $first->session()->data['user'];
        self::assertSame($first->email, $user['email']);
        $second = $first->secondDevice();
        self::assertSame($user, $second->session()->data['user']);

        self::assertSame([200, null], [($out = $second->signOut())->status, $out->data['user']]);
        self::assertNull($second->session()->data['user']);
        self::assertSame($user, $first->session()->data['user'], 'The other device stays signed in.');
        self::assertSame(200, $second->signIn(['email' => ' '.strtoupper($first->email)])->status, 'Capitals and spaces make no difference.');
    }

    public function testOnlyTheHostsCommandMakesAnAdminAndOnlyAnAdminReachesAnAdminRoute(): void
    {
        $player = Browser::player();
        self::assertSame('player', self::database()->fetchOne('SELECT role FROM player WHERE email = ?', [$player->email]));
        $visit = static fn (Browser $browser) => $browser->send('GET', '/admin-route.php')->outcome();
        self::assertSame('404 not_found', $visit(new Browser()));
        self::assertSame('404 not_found', $visit($player));

        self::assertSame(0, Browser::command('app:player:role', $player->email, 'admin')[0]);
        $player->session();
        self::assertSame('404 not_found', $visit($player), 'A session from before has no new rights.');
        $player->signIn();
        // The admin gets through to the route. The gate still keeps its answer back, because no list has it.
        self::assertSame('500 server_error', $visit($player));

        self::assertSame(0, Browser::command('app:player:role', $player->email, 'player')[0]);
        $player->session();
        self::assertSame('404 not_found', $visit($player), 'The rights end at once.');

        self::assertNotSame(0, Browser::command('app:player:role', $player->email, 'owner')[0]);
        self::assertSame(1, Browser::command('app:player:role', (new Browser())->email, 'admin')[0]);
    }

    /** Each request reads the player again, so nobody has to find the player's sessions first. */
    #[TestWith(['DELETE FROM player WHERE email = ?'])]
    #[TestWith(["UPDATE player SET role = 'admin' WHERE email = ?"])]
    #[TestWith(["UPDATE player SET password = 'changed' WHERE email = ?"])]
    public function testAChangeToAPlayerEndsEverySessionAtOnce(string $change): void
    {
        $first = Browser::player();
        $second = $first->secondDevice();
        $other = Browser::player();
        self::database()->executeStatement($change, [$first->email]);
        foreach ([$first, $second] as $device) {
            $reply = $device->session();
            self::assertSame([200, null], [$reply->status, $reply->data['user']]);
        }
        self::assertNotNull($other->session()->data['user'], 'Another player stays signed in.');
    }

    /** What a stranger can see must be the same for an address with an account, one that waits, and a new one. */
    public function testSigningUpAndInNeverTellWhetherAnAddressIsKnown(): void
    {
        $player = Browser::player();
        $waiting = new Browser();
        $waiting->signUp();
        $new = new Browser();

        $seen = [];
        foreach ([$player, $waiting, $new] as $known) {
            $stranger = new Browser();
            $stranger->email = $known->email;
            $up = $stranger->signUp();
            self::assertNull($stranger->session()->data['user'], 'Signing up signs nobody in.');
            $in = $stranger->signIn();
            $seen[] = [$up->status, $up->body, array_keys($up->headers), $in->status, $in->body, array_keys($in->headers)];
        }
        self::assertSame([202, '{"status":"unconfirmed"}', 401], [$seen[0][0], $seen[0][1], $seen[0][3]]);
        self::assertSame($seen[0], $seen[1]);
        self::assertSame($seen[0], $seen[2]);
        self::assertSame(200, $player->signIn()->status, 'The stranger did not change the password.');
    }

    public function testTheAnswerTakesAsLongForAnUnknownAddress(): void
    {
        $player = Browser::player();
        $time = static function (\Closure $send): float {
            $times = [];
            for ($i = 0; $i < 3; ++$i) {
                $browser = new Browser();
                $start = hrtime(true);
                $send($browser);
                $times[] = (hrtime(true) - $start) / 1e6;
            }

            return min($times);
        };
        $wrong = $time(static fn (Browser $stranger) => $stranger->signIn(['email' => $player->email]));
        $unknown = $time(static fn (Browser $stranger) => $stranger->signIn());
        self::assertGreaterThan(20, $wrong, 'Checking a password must be slow enough to stop guessing.');
        self::assertEqualsWithDelta(1, $unknown / $wrong, 0.4, "$unknown ms for an unknown address, $wrong ms for a known one");
    }

    public function testOnlyTheOwnersSignUpCanBeConfirmed(): void
    {
        $owner = new Browser();
        self::assertSame(1, Browser::confirm($owner->email)[0], 'Nothing waits yet.');
        $owner->signUp();
        $stranger = new Browser();
        $stranger->email = $owner->email;
        $stranger->signUp();
        [$exit, $text] = Browser::confirm($owner->email);
        self::assertSame(1, $exit);
        self::assertStringContainsString('found 2', $text);

        $player = Browser::player();
        $player->signUp();
        [$exit, $text] = Browser::confirm($player->email);
        self::assertSame(1, $exit);
        self::assertStringContainsString('already has an account', $text);
    }

    public function testPasswordsAreHashedAndOldSignUpsGo(): void
    {
        $browser = new Browser();
        $browser->signUp();
        $database = self::database();
        self::assertStringStartsWith('$2y$', $database->fetchOne('SELECT password FROM sign_up WHERE email = ?', [$browser->email]));

        $database->executeStatement('UPDATE sign_up SET created_at = created_at - INTERVAL 25 HOUR WHERE email = ?', [$browser->email]);
        (new Browser())->signUp();
        self::assertSame(0, (int) $database->fetchOne('SELECT COUNT(*) FROM sign_up WHERE email = ?', [$browser->email]));
    }

    #[TestWith([['email' => null], '422 invalid_email'])]
    #[TestWith([['email' => ''], '422 invalid_email'])]
    #[TestWith([['email' => 'nope'], '422 invalid_email'])]
    #[TestWith([['email' => '<b>@example.test'], '422 invalid_email'])]
    #[TestWith([['roles' => 'ROLE_ADMIN'], '400 unexpected_input'])]
    #[TestWith([['role' => 'admin'], '400 unexpected_input'])]
    public function testAnUnusableSignUpIsRefused(array $changes, string $outcome): void
    {
        self::assertSame($outcome, (new Browser())->signUp($changes)->outcome());
    }

    public function testAPasswordNeedsTwelveCharactersOfText(): void
    {
        $browser = new Browser();
        foreach ([null, '', substr($browser->password, 0, 11), str_repeat('é', 11)] as $short) {
            self::assertSame('422 password_too_short', $browser->signUp(['password' => $short])->outcome());
        }
        foreach ([random_int(10 ** 12, 10 ** 13), [$browser->password], str_repeat($browser->password, 43)] as $unreadable) {
            self::assertSame('400 unexpected_input', $browser->signUp(['password' => $unreadable])->outcome());
        }
        self::assertSame('202', $browser->signUp(['password' => substr($browser->password, 0, 12)])->outcome());
    }

    public function testAnAddressThatIsTooLongIsRefused(): void
    {
        self::assertSame('422 invalid_email', (new Browser())->signUp(['email' => str_repeat('a', 60).'@'.str_repeat('b.', 60).'test'])->outcome());
    }

    public function testTheSessionCookieIsPrivateAndReplacedOnSignIn(): void
    {
        $player = Browser::player();
        $browser = new Browser();
        $before = $browser->token;
        $reply = $browser->signIn($player->credentials());

        self::assertCount(1, $reply->headers['set-cookie']);
        self::assertMatchesRegularExpression('~^__Host-dd_session=[^;]{20,}; path=/; secure; httponly; samesite=strict$~i', $reply->headers['set-cookie'][0]);
        $browser->token = $before;
        self::assertSame('403 invalid_csrf', $browser->signOut()->outcome(), 'A tab from before cannot act for this player.');
        self::assertNotNull($browser->session()->data['user']);
    }

    public function testEveryRequestNeedsTheSessionsTokenAndThisSitesPage(): void
    {
        $player = Browser::player();
        $token = $player->token;
        foreach (GateTest::routes() as $name => [$route, $method, $address]) {
            $body = PlayerFields::ACCEPTED[$route] && 'GET' !== $method ? $player->credentials() : null;
            // The owner's other sites share the main domain, so their requests carry the strict cookie.
            foreach (['http://other.localhost', 'https://localhost.example.test', 'http://localhost:81', 'null'] as $origin) {
                self::assertSame('403 invalid_csrf', $player->send($method, $address, $body, ["Origin: $origin"])->outcome(), "$name from $origin");
            }
            if (!\in_array($route, ['api_health', 'api_session'], true)) {
                foreach (['', 'wrong', (new Browser())->token] as $player->token) {
                    self::assertSame('403 invalid_csrf', $player->send($method, $address, $body)->outcome(), "$name with another token");
                }
                $player->token = $token;
            }
        }
        self::assertNotNull($player->session()->data['user']);
        self::assertSame(200, $player->send('DELETE', '/api/session', null, ['Origin: http://localhost'])->status, 'This page may.');
    }

    /** Sent at the same moment, because a limit that only counts one after another is no limit. */
    public function testPasswordsCanOnlyBeGuessedFiveTimesAMinute(): void
    {
        $player = Browser::player();
        $network = Browser::network();
        $guesses = array_map(static fn () => new Browser($network), range(1, 12));
        $replies = Reply::together(array_map(static fn (Browser $guess) => $guess->request('POST', '/api/session', ['email' => $player->email] + $guess->credentials()), $guesses));
        self::assertEquals(['401 invalid_credentials' => 5, '429 too_many_attempts' => 7], array_count_values(array_map(static fn (Reply $reply) => $reply->outcome(), $replies)));

        $refused = $guesses[0]->signIn($player->credentials());
        self::assertSame('429 too_many_attempts', $refused->outcome(), 'Not even with the right one.');
        self::assertSame(['60'], $refused->headers['retry-after']);
        self::assertSame(200, $player->signIn()->status, 'The player, elsewhere, is not locked out.');
    }

    public function testSignUpsAreLimitedForAVisitorAndForAnAddress(): void
    {
        $network = Browser::network();
        $visitors = array_map(static fn () => new Browser($network), range(1, 9));
        $replies = Reply::together(array_map(static fn (Browser $visitor) => $visitor->request('POST', '/api/account', $visitor->credentials()), $visitors));
        self::assertEquals(['202' => 5, '429 too_many_attempts' => 4], array_count_values(array_map(static fn (Reply $reply) => $reply->outcome(), $replies)));

        $email = (new Browser())->email;
        $outcomes = array_map(static fn () => (new Browser())->signUp(['email' => $email])->outcome(), range(1, 4));
        self::assertSame(['202', '202', '202', '429 too_many_attempts'], $outcomes);
    }

    /** The server trusts no proxy, so a visitor can't pretend to be someone else to get around a limit. */
    public function testAVisitorCannotForgeAnotherAddress(): void
    {
        $network = Browser::network();
        foreach ([...array_fill(0, 5, '202'), '429 too_many_attempts'] as $i => $outcome) {
            $visitor = new Browser($network);
            $forged = Browser::network();
            $reply = $visitor->send('POST', '/api/account', $visitor->credentials(), ["X-Forwarded-For: $forged", "Forwarded: for=$forged", "X-Real-IP: $forged", "Client-IP: $forged"]);
            self::assertSame($outcome, $reply->outcome(), "Sign-up $i");
        }
        self::assertGreaterThan(3000, (int) $reply->headers['retry-after'][0]);
        self::assertLessThanOrEqual(3600, (int) $reply->headers['retry-after'][0]);
    }

    /** Otherwise someone could give a player a session ID that they know, and use it after the player signs in. */
    public function testTheServerNeverTakesASessionIdThatItDidNotMake(): void
    {
        $made = bin2hex(random_bytes(16));
        $reply = Reply::to('GET', '/api/session', sent: ["Cookie: __Host-dd_session=$made"]);
        self::assertSame(200, $reply->status);
        self::assertCount(1, $reply->headers['set-cookie']);
        self::assertStringNotContainsString($made, $reply->headers['set-cookie'][0]);
    }

    public function testARequestWithoutItsFieldsIsRefused(): void
    {
        $browser = new Browser();
        self::assertSame('400 invalid_request', $browser->send('POST', '/api/session')->outcome());
        self::assertSame('400 invalid_request', $browser->send('POST', '/api/session', ['email' => $browser->email])->outcome());
        self::assertSame('422 invalid_email', $browser->send('POST', '/api/account')->outcome());
    }

    /** This is how preprod runs until release 5. */
    public function testAccountsAreOffByDefaultAndThenOnlyTheHealthCheckAnswers(): void
    {
        foreach (['.env', '.env.example'] as $file) {
            self::assertStringContainsString("\nACCOUNTS_ENABLED=0\n", file_get_contents(__DIR__.'/../'.$file), $file);
        }
        self::with(['ACCOUNTS_ENABLED' => '0'], static function (): void {
            foreach ([...GateTest::routes(), 'missing' => ['', 'GET', '/api/missing']] as $name => [$route, $method, $address]) {
                $answer = (new Kernel('prod', false))->handle(Request::create($address, $method));
                if ('api_health' === $route) {
                    self::assertSame('{"status":"ok"}', $answer->getContent());
                } else {
                    self::assertSame([503, 'accounts_disabled'], [$answer->getStatusCode(), json_decode($answer->getContent())->error->code], $name);
                }
                self::assertSame([], $answer->headers->getCookies(), $name);
            }
        });
    }

    /** The deploy controller asks for the health check, so such a release is never kept. */
    #[TestWith(['APP_SECRET', ''])]
    #[TestWith(['APP_SECRET', 'change-me'])]
    #[TestWith(['APP_SECRET', 'short'])]
    #[TestWith(['DATABASE_PASSWORD', ''])]
    public function testAServerWithoutASettingItNeedsAnswersNothing(string $name, string $value): void
    {
        $this->expectErrorLog();
        foreach (['0', '1'] as $accounts) {
            self::with([$name => $value, 'ACCOUNTS_ENABLED' => $accounts], static function (): void {
                foreach (GateTest::routes() as $route => [, $method, $address]) {
                    $answer = (new Kernel('prod', false))->handle(Request::create($address, $method));
                    self::assertSame([503, json_encode(Problem::Unavailable->body())], [$answer->getStatusCode(), $answer->getContent()], $route);
                }
            });
        }
    }

    public function testTheLogNamesTheSettingThatKeepsTheServerClosed(): void
    {
        $gate = static function (string $mail): string {
            $settings = new Settings(true, ['APP_SECRET' => str_repeat('a', 32)], ['MAIL_PASSWORD' => $mail]);
            $log = new class extends AbstractLogger {
                public string $text = '';

                public function log($level, string|\Stringable $message, array $context = []): void
                {
                    $this->text .= $message.' '.json_encode($context);
                }
            };
            $guard = new AccountGuard($settings, new SessionView(new CsrfTokenManager()), $log);
            try {
                $guard->requireReadyServer(new RequestEvent(new Kernel('prod', false), Request::create('/api/session'), HttpKernelInterface::MAIN_REQUEST));
            } catch (ApiProblem $problem) {
                return $problem->problem->value.' '.$log->text;
            }

            return 'open';
        };
        self::assertSame('open', $gate('anything'));
        $refused = $gate('change-me');
        self::assertStringStartsWith('unavailable ', $refused);
        self::assertStringContainsString('MAIL_PASSWORD still has its example value.', $refused);
        self::assertStringNotContainsString('change-me', $refused);
    }

    public function testALostDatabaseIsReportedAsTemporary(): void
    {
        $browser = new Browser(server: 'offline');
        self::assertSame('503 unavailable', $browser->signUp()->outcome());
        self::assertSame('503 unavailable', $browser->signIn()->outcome());
    }

    /** MariaDB keeps the first half of a migration that fails, and then it can't run again. */
    public function testEachMigrationMakesOneChange(): void
    {
        $files = glob(__DIR__.'/../migrations/Version*.php');
        self::assertNotEmpty($files);
        foreach ($files as $file) {
            [$up] = explode('function down(', explode('function up(', file_get_contents($file))[1]);
            self::assertSame(1, substr_count($up, 'addSql('), basename($file));
        }
    }

    /** @param array<string, string> $settings that hold while $try runs */
    private static function with(array $settings, \Closure $try): void
    {
        $before = $_ENV;
        $_ENV = $settings + $_ENV;
        try {
            $try();
        } finally {
            $_ENV = $before;
        }
    }

    private static function database(): Connection
    {
        $kernel = new Kernel('prod', false);
        $kernel->boot();

        return $kernel->getContainer()->get('doctrine.dbal.default_connection');
    }
}

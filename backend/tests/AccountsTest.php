<?php

namespace App\Tests;

use App\Account\Role;
use App\Account\SignUps;
use App\Entity\Player;
use App\Entity\SignUp;
use App\Http\ApiProblem;
use App\Http\JsonAuthentication;
use App\Http\PlayerFields;
use App\Http\Problem;
use App\Http\SessionView;
use App\Kernel;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\PasswordHasher\Hasher\PasswordHasherFactory;
use Symfony\Component\Security\Core\Exception\TooManyLoginAttemptsAuthenticationException;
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
        $changed = static fn () => self::database()->fetchOne('SELECT TIMESTAMPDIFF(SECOND, role_changed_at, UTC_TIMESTAMP()) FROM player WHERE email = ?', [$player->email]);
        self::assertNull($changed());
        $visit = static fn (Browser $browser, string $method = 'GET') => $browser->send($method, '/admin-route.php/api/admin/test')->outcome();
        foreach (['GET', 'POST', 'DELETE'] as $method) {
            self::assertSame('404 not_found', $visit(new Browser(), $method));
            self::assertSame('404 not_found', $visit($player, $method));
        }

        self::assertSame(0, Browser::command('app:player:role', $player->email, 'admin')[0]);
        self::assertSame('404 not_found', $visit($player), 'A session from before has no new rights.');
        self::assertEqualsWithDelta(0, $changed(), 60);
        $player->signIn();
        // The admin gets through to the route. The gate still keeps its answer back, because no list has it.
        self::assertSame('500 server_error', $visit($player));

        self::database()->executeStatement('UPDATE player SET role_changed_at = role_changed_at - INTERVAL 1 DAY WHERE email = ?', [$player->email]);
        self::assertSame(0, Browser::command('app:player:role', $player->email, 'admin')[0]);
        self::assertGreaterThan(80_000, $changed(), 'Nothing has changed, so the date stays.');
        self::assertSame(0, Browser::command('app:player:role', $player->email, 'player')[0]);
        self::assertSame('404 not_found', $visit($player), 'The rights end at once.');
        self::assertEqualsWithDelta(0, $changed(), 60);

        $admin = new Player(new SignUp($player->email, ''));
        $admin->setRole(Role::Admin);
        self::assertSame(['ROLE_PLAYER', 'ROLE_ADMIN'], $admin->getRoles(), 'A setting may let an admin compete.');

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
        $wrong = $unknown = \INF;
        // In turns, because other work on the computer can slow down several requests in a row.
        for ($i = 0; $i < 5; ++$i) {
            foreach ([['email' => $player->email], []] as $address) {
                $stranger = new Browser();
                $start = hrtime(true);
                $stranger->signIn($address);
                $took = (hrtime(true) - $start) / 1e6;
                $address ? $wrong = min($wrong, $took) : $unknown = min($unknown, $took);
            }
        }
        self::assertGreaterThan(20, $wrong, 'Checking a password must be slow enough to stop guessing.');
        self::assertEqualsWithDelta(1, $unknown / $wrong, 0.4, "$unknown ms for an unknown address, $wrong ms for a known one");
    }

    /** app:work sends no link for such a sign-up. But it could already be on its way when another one is confirmed. */
    public function testASignUpForAnAccountCannotBeConfirmed(): void
    {
        $player = Browser::player();
        $stranger = new Browser();
        $stranger->email = $player->email;
        $stranger->signUp();
        self::assertSame('410 link_expired', $stranger->confirm()->outcome());
        self::assertSame(200, $player->signIn()->status);
        self::assertSame($player->email, (new SignUp(' '.strtoupper($player->email), ''))->email, 'The database would take capitals for another address.');
    }

    /** It may still be in the table, because only app:work removes it. */
    public function testAnOldSignUpCanNoLongerBeConfirmed(): void
    {
        $old = (new \ReflectionClass(SignUp::class))->newInstanceWithoutConstructor();
        (new \ReflectionProperty($old, 'createdAt'))->setValue($old, new \DateTimeImmutable('-25 hours'));
        $this->expectException(\DomainException::class);
        (new SignUps($this->createStub(EntityManagerInterface::class), new PasswordHasherFactory([])))->confirm($old);
    }

    /** The tests' own server has the clock of a host in France. A month of the challenge ends at midnight UTC. */
    public function testEveryTimeIsKeptInUtc(): void
    {
        self::assertSame('Europe/Paris', \ini_get('date.timezone'));
        $player = Browser::player();
        (new Browser())->signUp(['email' => $player->email]);
        // The test of the admin's role looks at a time that a command writes.
        foreach (['sign_up', 'player'] as $table) {
            $age = self::database()->fetchOne("SELECT TIMESTAMPDIFF(SECOND, created_at, UTC_TIMESTAMP()) FROM $table WHERE email = ?", [$player->email]);
            self::assertEqualsWithDelta(0, $age, 60, $table);
        }
    }

    public function testPasswordsAreHashed(): void
    {
        $browser = new Browser();
        $browser->signUp();
        self::assertStringStartsWith('$2y$', self::database()->fetchOne('SELECT password FROM sign_up WHERE email = ?', [$browser->email]));
    }

    #[TestWith([['email' => null], '422 invalid_email'])]
    #[TestWith([['email' => ''], '422 invalid_email'])]
    #[TestWith([['email' => 'nope'], '422 invalid_email'])]
    #[TestWith([['email' => '<b>@example.test'], '422 invalid_email'])]
    #[TestWith([['email' => 'a..b@example.test'], '422 invalid_email'])] // No email could go there.
    #[TestWith([['email' => '.a@example.test'], '422 invalid_email'])]
    #[TestWith([['lang' => null], '400 invalid_request'])]
    #[TestWith([['lang' => 'de'], '400 unexpected_input'])]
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

    public function testPasswordRotationPreservesTheOriginalRememberedDeadline(): void
    {
        $player = Browser::player();
        $player->signOut();
        $player->signIn(['remember' => true]);
        $old = $player->sessionId();
        $folder = __DIR__.'/../var/share/sessions/sess_';
        $deadline = time() + 86400;
        file_put_contents($folder.$old, preg_replace('/(?<="rememberUntil";i:)[0-9]+/', (string) $deadline, file_get_contents($folder.$old)));
        $reply = $player->changePassword('a different long password');
        self::assertSame('200', $reply->outcome());
        self::assertNotSame($old, $player->sessionId());
        self::assertMatchesRegularExpression('~max-age=86[34][0-9]{2};~i', $reply->headers['set-cookie'][0]);
        self::assertStringContainsString('"rememberUntil";i:'.$deadline.';', file_get_contents($folder.$player->sessionId()));
    }

    public function testRememberingIsOptionalAndHasAFixedDeadline(): void
    {
        $player = Browser::player();
        $player->signOut();
        self::assertSame('400 unexpected_input', $player->signIn(['remember' => 'true'])->outcome());
        $cookie = $player->signIn(['remember' => true])->headers['set-cookie'][0];
        self::assertMatchesRegularExpression('~max-age=259[12][0-9]{3}; path=/; secure; httponly; samesite=strict~i', $cookie);
        $file = __DIR__.'/../var/share/sessions/sess_'.$player->sessionId();
        $data = preg_replace_callback('/(?<="u";i:)[0-9]+/', static fn (array $last) => $last[0] - 86400, file_get_contents($file));
        file_put_contents($file, $data);
        self::assertNotNull($player->session()->data['user']);
        file_put_contents($file, preg_replace('/(?<="rememberUntil";i:)[0-9]+/', (string) (time() - 1), file_get_contents($file)));
        self::assertNull($player->session()->data['user']);
        $reply = $player->signIn(['remember' => false]);
        self::assertStringNotContainsString('expires=', strtolower($reply->headers['set-cookie'][0]));
    }

    /** Someone may have put the old one there, or have seen it. */
    public function testSigningInAndOutEndTheSessionBefore(): void
    {
        $user = static fn (string $id) => Reply::to('GET', '/api/session', sent: ["Cookie: __Host-dd_session=$id"])->data['user'];
        $browser = Browser::player();
        $signedIn = $browser->sessionId();
        self::assertSame($browser->email, $user($signedIn)['email']);
        $browser->signOut();
        self::assertNull($user($signedIn));

        $before = $browser->sessionId();
        $browser->signIn();
        self::assertNotSame($before, $browser->sessionId());
        self::assertNull($user($before));
    }

    #[TestWith([11, true])]
    #[TestWith([13, false])]
    public function testASessionEndsTwelveHoursAfterItsLastUse(int $hours, bool $signedIn): void
    {
        $player = Browser::player();
        $file = __DIR__.'/../var/share/sessions/sess_'.$player->sessionId();
        $aged = preg_replace_callback('/(?<="u";i:)[0-9]+/', static fn (array $last) => $last[0] - 3600 * $hours, file_get_contents($file), count: $times);
        self::assertSame(1, $times);
        file_put_contents($file, $aged);
        self::assertSame($signedIn, null !== $player->session()->data['user']);
    }

    public function testEveryRequestNeedsTheSessionsTokenAndThisSitesPage(): void
    {
        $player = Browser::player();
        $token = $player->token;
        foreach (GateTest::routes() as $name => [$route, $method, $address]) {
            $body = 'GET' === $method ? null : (array_intersect_key($player->newAccount(), PlayerFields::ACCEPTED[$route]) ?: null);
            // The owner's other sites share the main domain, so their requests carry the strict cookie.
            foreach (['http://other.localhost', 'https://localhost.example.test', 'http://localhost:81', 'localhost', 'null'] as $origin) {
                self::assertSame('403 invalid_csrf', $player->send($method, $address, $body, ["Origin: $origin"])->outcome(), "$name from $origin");
            }
            foreach (['cross-site', 'same-site'] as $from) {
                $reply = $player->send($method, $address, $body, ["Sec-Fetch-Site: $from"]);
                self::assertSame('403 invalid_csrf', $reply->outcome(), "$name, $from");
                self::assertArrayNotHasKey('set-cookie', $reply->headers, 'A new session would sign the player out.');
            }
            if (!\in_array($route, ['api_health', 'api_session'], true)) {
                foreach (['', 'wrong', (new Browser())->token] as $player->token) {
                    self::assertSame('403 invalid_csrf', $player->send($method, $address, $body)->outcome(), "$name with another token");
                }
                $player->token = $token;
            }
        }
        self::assertNotNull($player->session()->data['user']);
        self::assertSame(200, $player->send('GET', '/api/session', null, ['Sec-Fetch-Site: none'])->status, 'The address typed by hand.');
        self::assertSame(200, $player->send('DELETE', '/api/session', null, ['Origin: http://localhost', 'Sec-Fetch-Site: same-origin'])->status, 'This page may.');
    }

    /** Someone on the same network can change a page that comes over HTTP. */
    #[TestWith(['https://localhost', 'https://localhost', 200])]
    #[TestWith(['https://localhost', 'http://localhost', 403])]
    #[TestWith(['http://localhost', 'http://localhost', 200])]
    #[TestWith(['http://localhost', 'https://localhost', 200])]
    public function testAnHttpPageCannotUseTheHttpsSite(string $server, string $page, int $status): void
    {
        $request = Request::create("$server/api/health", server: ['HTTP_ORIGIN' => $page]);
        self::assertSame($status, (new Kernel('prod', false))->handle($request)->getStatusCode());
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
        $replies = Reply::together(array_map(static fn (Browser $visitor) => $visitor->request('POST', '/api/account', $visitor->newAccount()), $visitors));
        self::assertEquals(['202' => 5, '429 too_many_attempts' => 4], array_count_values(array_map(static fn (Reply $reply) => $reply->outcome(), $replies)));

    }

    /** An error would tell a stranger that somebody has just tried to sign up with this address. */
    public function testAnAddressWithTooManySignUpsGetsTheSameAnswer(): void
    {
        $email = (new Browser())->email;
        // All of these reach the same mailbox.
        $replies = array_map(static fn (string $tag) => (new Browser())->signUp(['email' => str_replace('@', "$tag@", $email)]), ['', '+0', '+a.b+c', '+1', '']);
        foreach ($replies as $reply) {
            self::assertSame([202, $replies[0]->body, array_keys($replies[0]->headers)], [$reply->status, $reply->body, array_keys($reply->headers)]);
        }
        [$name, $host] = explode('@', $email);
        // Each keeps the address that was typed, because an email has to go there.
        self::assertEqualsCanonicalizing([$email, "$name+0@$host", "$name+a.b+c@$host"], self::database()->fetchFirstColumn('SELECT email FROM sign_up WHERE email LIKE ?', ["$name%"]));
    }

    /** Gmail has two names and ignores dots. For others, a dot can lead to another mailbox. */
    public function testDotsAreIgnoredOnlyForGmail(): void
    {
        $name = 'pilot'.bin2hex(random_bytes(8));
        $dotted = static fn (int $at): string => substr_replace($name, '.', $at, 0);
        foreach (["$name@gmail.com", $dotted(1).'@gmail.com', $dotted(3).'@googlemail.com', "$name+1@googlemail.com", $dotted(2).'@gmail.com'] as $email) {
            self::assertSame('202', (new Browser())->signUp(['email' => $email])->outcome());
        }
        self::assertEqualsCanonicalizing(["$name@gmail.com", $dotted(1).'@gmail.com', $dotted(3).'@googlemail.com'], self::signUpsOf("$name%mailcom"));
        foreach ([1, 2, 3, 4] as $at) {
            (new Browser())->signUp(['email' => $dotted($at).'@example.test']);
        }
        self::assertCount(4, self::signUpsOf("$name@exampletest"));
    }

    /** One visitor can have a whole /64 network of IPv6 addresses. */
    public function testAnIpv6NetworkCountsAsOneVisitor(): void
    {
        $email = Browser::player()->email;
        $network = '2001:db8:'.dechex(random_int(1, 65535)).':'.dechex(random_int(1, 65535));
        $from = static function (string $visitor, string $address, array $changes = []): string {
            $browser = new Browser();

            return $browser->send('POST', "/visitor.php$address", $changes + ('/api/account' === $address ? $browser->newAccount() : $browser->credentials()), ["X-Test-Visitor: $visitor"])->outcome();
        };
        for ($i = 1; $i <= 5; ++$i) {
            self::assertSame('202', $from("$network:$i::1", '/api/account'));
            self::assertSame('401 invalid_credentials', $from("$network:$i::1", '/api/session', ['email' => $email]));
        }
        self::assertSame('429 too_many_attempts', $from("$network:ffff::1", '/api/account'));
        self::assertSame('429 too_many_attempts', $from("$network:ffff::1", '/api/session', ['email' => $email]));
        self::assertSame('202', $from('2001:db8:0:0:1::1', '/api/account'), 'Another network.');
    }

    public function testALimitAlwaysSaysToWait(): void
    {
        $hashers = new PasswordHasherFactory([]);
        try {
            (new JsonAuthentication(new SessionView(new CsrfTokenManager()), $hashers))->onAuthenticationFailure(new Request(), new TooManyLoginAttemptsAuthenticationException(0));
            self::fail('A limit is an error.');
        } catch (ApiProblem $limit) {
            self::assertSame([Problem::TooManyAttempts, 1], [$limit->problem, $limit->retryAfter]);
        }
    }

    /** The server trusts no proxy, so a visitor can't pretend to be someone else to get around a limit. */
    public function testAVisitorCannotForgeAnotherAddress(): void
    {
        $network = Browser::network();
        foreach ([...array_fill(0, 5, '202'), '429 too_many_attempts'] as $i => $outcome) {
            $visitor = new Browser($network);
            $forged = Browser::network();
            $reply = $visitor->send('POST', '/api/account', $visitor->newAccount(), ["X-Forwarded-For: $forged", "Forwarded: for=$forged", "X-Real-IP: $forged", "Client-IP: $forged"]);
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
            self::assertStringContainsString("\nCHALLENGE_ENABLED=0\n", file_get_contents(__DIR__.'/../'.$file), $file);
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
    #[TestWith(['APP_SECRET', 'a                               '])]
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

    public function testALostDatabaseIsReportedAsTemporary(): void
    {
        $browser = new Browser(server: 'offline:80');
        self::assertSame('503 unavailable', $browser->signUp()->outcome());
        self::assertSame('503 unavailable', $browser->signIn()->outcome());
    }

    /** With two changes, a release could stop between them. ReleaseTest runs each one again. See README.md. */
    public function testEachMigrationMakesOneChange(): void
    {
        $files = glob(__DIR__.'/../migrations/Version*.php');
        self::assertNotEmpty($files);
        foreach ($files as $file) {
            [$up] = explode('function down(', explode('function up(', file_get_contents($file))[1]);
            self::assertSame(1, substr_count($up, 'addSql('), basename($file));
            require_once $file;
            $migration = (new \ReflectionClass('DoctrineMigrations\\'.basename($file, '.php')))->newInstanceWithoutConstructor();
            self::assertFalse($migration->isTransactional(), basename($file).' promises what MariaDB can\'t do.');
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

    /** @return list<string> the addresses that look like this without their dots */
    private static function signUpsOf(string $withoutDots): array
    {
        return self::database()->fetchFirstColumn("SELECT email FROM sign_up WHERE REPLACE(email, '.', '') LIKE ?", [$withoutDots]);
    }

    private static function database(): Connection
    {
        $kernel = new Kernel('prod', false);
        $kernel->boot();

        return $kernel->getContainer()->get('doctrine.dbal.default_connection');
    }
}

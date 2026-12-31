<?php

namespace App\Tests;

use App\Http\ApiProblem;
use App\Http\Fields;
use App\Http\Gate;
use App\Http\PlayerFields;
use App\Http\Problem;
use App\Kernel;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Psr\Log\AbstractLogger;
use Psr\Log\NullLogger;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\EventListener\RouterListener;
use Symfony\Component\HttpKernel\HttpKernelInterface;
use Symfony\Component\HttpKernel\KernelEvents;
use Symfony\Component\Routing\RouteCollection;
use Symfony\Component\Yaml\Yaml;

/**
 * Keeps two promises of docs/monthly-championship.md for every route, including those of later
 * releases: a flight result never comes in, and nothing about the cave goes out.
 */
final class GateTest extends TestCase
{
    /** As numbers, and as the text that a browser could turn them into. */
    private const RESULTS = [
        ['time' => 26.1, 'hp' => 82, 'gates' => [8.4, 17.9], 'finished' => true],
        ['time' => '26.1', 'hp' => '82', 'gates' => '8.4,17.9', 'finished' => 'true'],
    ];
    private const CAVES = [
        ['seed' => 8412, 'shape' => [[0, 3], [1, 4]], 'position' => ['x' => 1.5, 'y' => 2.5]],
        ['seed' => '8412', 'shape' => '0,3 1,4', 'position' => '1.5'],
        ['seed' => 'a1b2', 'shape' => '[[0,3],[1,4]]', 'position' => '{"x":1.5,"y":2.5}'],
        ['seed' => '18446744073709551615'],
    ];

    /** A value that fits, for each name in a route's path. Otherwise a test only sees that "{name}" is refused. */
    private const IN_PATH = [];

    /** @return iterable<string, array{string, string, string}> every route, once for each method that reaches it */
    public static function routes(): iterable
    {
        foreach (self::routeCollection() as $name => $route) {
            $path = preg_replace_callback('/\{!?(\w+).*?\}/', static fn (array $part) => self::IN_PATH[$part[1]] ?? throw new \LogicException("Add a value for {$part[0]} to IN_PATH."), $route->getPath());
            foreach ($route->getMethods() ?: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as $method) {
                yield "$name $method" => [$name, $method, $path];
            }
        }
    }

    public function testEveryRouteSaysWhatItAcceptsAndSends(): void
    {
        $routes = array_keys(self::routeCollection()->all());
        self::assertNotEmpty($routes);
        self::assertEqualsCanonicalizing($routes, array_keys(PlayerFields::ACCEPTED), 'List each route in PlayerFields::ACCEPTED.');
        self::assertEqualsCanonicalizing($routes, array_keys(PlayerFields::SENT), 'List each route in PlayerFields::SENT.');
    }

    public function testEveryValueInAPathFits(): void
    {
        $inPaths = [];
        foreach (self::routeCollection() as $name => $route) {
            foreach ($route->compile()->getPathVariables() as $part) {
                $inPaths[$part] = true;
                self::assertNull(Fields::misfit((object) [$part => self::IN_PATH[$part]], PlayerFields::ACCEPTED[$name]), "$part in the path of $name");
            }
        }
        self::assertEqualsCanonicalizing(array_keys($inPaths), array_keys(self::IN_PATH));
    }

    /** The other tests try a few names and values. A person has to judge the rest. */
    public function testEveryFieldIsApproved(): void
    {
        $fields = [];
        foreach (['accepts' => PlayerFields::ACCEPTED, 'sends' => PlayerFields::SENT] as $way => $routes) {
            foreach ($routes as $route => $listed) {
                foreach (self::listed($listed) as $field) {
                    $fields[] = "$route $way $field";
                }
            }
        }
        self::assertEqualsCanonicalizing(require __DIR__.'/approved-player-fields.php', $fields, 'Read tests/approved-player-fields.php before you add or change a field.');
        self::assertDoesNotMatchRegularExpression('/\\\\[dw]/', implode("\n", $fields), 'These also match other scripts. Write [0-9] or [A-Za-z0-9_].');
    }

    /** The server flies every official attempt itself, so a result from a browser is never read. */
    #[DataProvider('routes')]
    public function testAFlightResultIsRefused(string $name, string $method, string $path): void
    {
        $results = [];
        foreach (self::RESULTS as $result) {
            foreach ([$result, ...array_map(static fn ($field) => [$field => $result[$field]], array_keys($result))] as $part) {
                // By itself, and hidden in each field that the route does accept.
                array_push($results, $part, ...self::inside(PlayerFields::ACCEPTED[$name], $part));
            }
        }
        foreach ($results as $result) {
            $json = json_encode($result);
            $sent = 'As '.$json;
            self::assertNotNull(Fields::misfit(json_decode($json), PlayerFields::ACCEPTED[$name]), $sent);
            self::assertRefused('400 unexpected_input', self::json($method, $path.'?'.http_build_query($result), ''), "$sent in the address");
            self::assertRefused('400 unexpected_input', self::json($method, $path, $json), "$sent in the body");
            // A GET request may not have a body of any kind.
            $refused = Request::create('/', $method)->isMethodSafe() ? '400 unexpected_input' : '400 invalid_request';
            foreach (['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', ''] as $type) {
                self::assertRefused($refused, Request::create($path, $method, server: ['CONTENT_TYPE' => $type], content: $json), "$sent as '$type'");
            }
        }
    }

    /** No route has these yet, so this asks the gate itself. */
    public function testAResultInThePathIsRefused(): void
    {
        self::assertSame('unexpected_input', self::accept('GET', path: ['time' => '26.1']));
        self::assertSame('unexpected_input', self::accept('GET', path: ['check' => '26.1']));
        self::assertNull(self::accept('GET', path: ['check' => 'a1b2']));
    }

    public function testOnlyAJsonObjectIsRead(): void
    {
        self::assertNull(self::accept('POST', '{"check":"a1b2"}'));
        self::assertNull(self::accept('POST', '{}'));
        self::assertNull(self::accept('POST', ''));
        foreach (['[]', '["a1b2"]', '{"check":', '"text"', '7', 'null', '{"check":"'.str_repeat('a', 16_384).'"}'] as $body) {
            self::assertSame('invalid_request', self::accept('POST', $body), substr($body, 0, 20));
        }
        self::assertSame('unexpected_input', self::accept('POST', '{"check":[]}'));
        self::assertSame('unexpected_input', self::accept('POST', '{"check":{}}'));
        foreach (['{}', '[]', '{"check":"a1b2"}', ' '] as $body) {
            self::assertSame('unexpected_input', self::accept('GET', $body), "$body with GET");
        }
    }

    /** A form in another site's page can send these with the visitor's cookies, and an empty body is enough to sign someone out. */
    #[TestWith(['application/x-www-form-urlencoded'])]
    #[TestWith(['multipart/form-data; boundary=x'])]
    #[TestWith(['text/plain'])]
    #[TestWith([''])]
    public function testAFormCanDoNothingEvenWithAnEmptyBody(string $type): void
    {
        self::assertSame('invalid_request', self::accept('POST', '', $type));
    }

    public function testTheRouteReadsOnlyWhatWasChecked(): void
    {
        self::assertNull(self::accept('POST', '{"check":"a1b2 and a result","check":"a1b2"}', request: $request));
        self::assertSame('{"check":"a1b2"}', $request->getContent());
        self::assertSame('api_health', $request->attributes->get('_route'));
        self::assertSame('kept', $request->cookies->get('any'));
    }

    public function testAPatternHoldsForTheWholeTextAndOnlyForText(): void
    {
        $fields = ['name' => '.{1,4}', 'player' => ['id' => '[^x]']];
        foreach (['{"name":"Zoé"}', '{"player":{"id":"é"}}', '{"player":{}}', '{"name":null}', '{}'] as $fits) {
            self::assertNull(Fields::misfit(json_decode($fits), $fields), $fits);
        }
        foreach (['{"name":"Pip\\n\\n"}', '{"name":12}', '{"name":true}', '{"name":["Pip"]}', '{"player":[]}', '{"player":"1"}', '{"Name":"Pip"}', '[]'] as $misfit) {
            self::assertNotNull(Fields::misfit(json_decode($misfit), $fields), $misfit);
        }
        self::assertNotNull(Fields::misfit((object) ['name' => "\xff"], $fields), 'This is not valid UTF-8, so no answer could hold it.');
        self::assertNotNull(Fields::misfit((object) ['player' => (object) ['id' => "\xe9"]], $fields));
    }

    public function testANumberHasOnlyTheFormThatIsListed(): void
    {
        $fields = ['time' => 'number [0-9]{1,3}(?:\.[0-9])?', 'name' => '.{1,4}'];
        foreach (['26.1', '26', '26.0', '0', '999.9', 'null'] as $fits) {
            self::assertNull(Fields::misfit(json_decode("{\"time\":$fits}"), $fields), $fits);
        }
        foreach (['"26.1"', '26.12', '26.100001', '-1', '1000', '1e9', '1e-9', 'true', '[]', '{}', '[26.1]'] as $misfit) {
            self::assertNotNull(Fields::misfit(json_decode("{\"time\":$misfit}"), $fields), $misfit);
        }
        self::assertNotNull(Fields::misfit(json_decode('{"name":26.1}'), $fields), 'A number is never taken for text.');
    }

    public function testAListIsNoLongerThanItMayBeAndEachPartFits(): void
    {
        $fields = ['bots' => [2 => ['name' => '[A-Z][a-z]{1,8}']]];
        foreach (['{"bots":[]}', '{"bots":null}', '{"bots":[{"name":"Pip"}]}', '{"bots":[{"name":"Pip"},{}]}'] as $fits) {
            self::assertNull(Fields::misfit(json_decode($fits), $fields), $fits);
        }
        foreach (['{"bots":[{},{},{}]}', '{"bots":{}}', '{"bots":"Pip"}', '{"bots":["Pip"]}', '{"bots":[[]]}', '{"bots":[{"name":"Pip"},{"name":"a1b2"}]}', '{"bots":[{"seed":"Pip"}]}', '{"bots":{"2":{"name":"Pip"}}}'] as $misfit) {
            self::assertNotNull(Fields::misfit(json_decode($misfit), $fields), $misfit);
        }
    }

    #[DataProvider('routes')]
    public function testNothingAboutTheCaveLeaves(string $name, string $method, string $path): void
    {
        foreach (self::CAVES as $cave) {
            foreach ($cave as $field => $value) {
                $answers = [
                    [$field => $value],
                    ['error' => ['code' => 'not_found', $field => $value]],
                    ...self::inside(PlayerFields::SENT[$name], [$field => $value]),
                    ...self::inside(PlayerFields::SENT[$name], $value),
                ];
                foreach ($answers as $answer) {
                    foreach ([200, 404, 500] as $status) {
                        self::assertKeptBack(new JsonResponse($answer, $status), $name, "$method $path sends ".json_encode($answer));
                    }
                }
            }
        }
    }

    /** @return iterable<string, array{Response, 1?: ?string}> */
    public static function unlistedAnswers(): iterable
    {
        $ok = ['status' => 'ok'];
        $lost = Problem::NotFound->body();
        yield 'an extra field' => [new JsonResponse($ok + ['build' => 'a1b2'])];
        yield 'another value' => [new JsonResponse(['status' => 'ok, seed a1b2'])];
        yield 'a value with a line break' => [new JsonResponse(['status' => "ok\n"])];
        yield 'a number' => [new JsonResponse(['status' => 1])];
        yield 'a list' => [new JsonResponse(['ok'])];
        yield 'an empty list' => [new JsonResponse([])];
        yield 'a field named after a secret' => [new JsonResponse($ok + ['a1b2' => 1])];
        yield 'a field named after a secret inside another' => [new JsonResponse(['status' => ['a1b2' => 1]])];
        yield 'plain text' => [new Response('seed a1b2')];
        yield 'a page' => [new Response('<html>a1b2</html>', 500)];
        yield 'an empty answer' => [new Response()];
        yield 'a file' => [new BinaryFileResponse(__FILE__)];
        yield 'a stream' => [new StreamedResponse(static function () { echo '{"status":"ok"}'; })];
        yield 'a redirect' => [new RedirectResponse('/caves/a1b2')];
        yield 'a redirect with a listed body' => [new JsonResponse($ok, 302, ['Location' => '/caves/a1b2'])];
        yield 'a route that is not listed' => [new JsonResponse($ok), 'api_new'];
        yield 'no route' => [new JsonResponse($ok), null];
        yield 'an error with its own message' => [new JsonResponse(['error' => ['message' => 'No cave a1b2'] + $lost['error']], 404)];
        yield 'an error with an extra field' => [new JsonResponse(['error' => $lost['error'] + ['cave' => 'a1b2']], 404)];
        yield 'an error with another status' => [new JsonResponse($lost, 500)];
        yield 'an error that says it went well' => [new JsonResponse($lost, 200)];
    }

    #[DataProvider('unlistedAnswers')]
    public function testAnUnlistedAnswerIsKeptBack(Response $answer, ?string $route = 'api_health'): void
    {
        self::assertKeptBack($answer, $route);
    }

    public function testAListedAnswerLeavesWithoutAnythingAddedToIt(): void
    {
        $answer = new JsonResponse(['status' => 'ok'], 200, ['X-Seed' => 'a1b2', 'Link' => '</caves/a1b2>', 'Cache-Control' => 'public']);
        $answer->headers->setCookie(new Cookie('seed', 'a1b2'));
        [$sent, $log] = self::send($answer, 'api_health');
        self::assertSame('{"status":"ok"}', $sent->getContent());
        self::assertSame(['cache-control', 'content-type', 'date'], self::names($sent));
        self::assertSame([], $log);
    }

    public function testOnlyTheSessionCookieLeaves(): void
    {
        $name = Yaml::parseFile(__DIR__.'/../config/packages/framework.yaml', Yaml::PARSE_CONSTANT)['framework']['session']['name'];
        $answer = new JsonResponse(['status' => 'ok']);
        $answer->headers->setCookie(new Cookie($name, 'kept'));
        $answer->headers->setCookie(new Cookie('seed', 'a1b2'));
        $cookies = self::send($answer, 'api_health')[0]->headers->getCookies();
        self::assertSame(['kept'], array_map(static fn (Cookie $cookie) => $cookie->getValue(), $cookies));
    }

    public function testOnlyALimitSaysHowLongToWaitAndOnlyInSeconds(): void
    {
        $header = static fn (Problem $problem, string $wait) => self::send(new JsonResponse($problem->body(), $problem->status(), ['Retry-After' => $wait]), 'api_health')[0]->headers->get('Retry-After');
        self::assertSame('60', $header(Problem::TooManyAttempts, '60'));
        self::assertNull($header(Problem::TooManyAttempts, 'a1b2'));
        self::assertNull($header(Problem::Unavailable, '60'));
    }

    public function testAnAnswerWithoutFieldsStaysAnObject(): void
    {
        [$sent] = self::send(JsonResponse::fromJsonString('{}'), 'api_health');
        self::assertSame([200, '{}'], [$sent->getStatusCode(), $sent->getContent()]);
    }

    /** Symfony empties the answer to HEAD, but its status and headers must not depend on a secret either. */
    #[TestWith(['{"status":"ok"}', 200])]
    #[TestWith(['{"seed":"a1b2"}', 500])]
    public function testHeadIsCheckedLikeGet(string $body, int $status): void
    {
        if (500 === $status) {
            $this->expectErrorLog();
        }
        $kernel = self::kernel();
        $request = Request::create('/api/health', 'HEAD');
        $request->attributes->set('_route', 'api_health');
        $event = new ResponseEvent($kernel, $request, HttpKernelInterface::MAIN_REQUEST, JsonResponse::fromJsonString($body));
        $kernel->getContainer()->get('event_dispatcher')->dispatch($event, KernelEvents::RESPONSE);
        self::assertSame([$status, ''], [$event->getResponse()->getStatusCode(), $event->getResponse()->getContent()]);
    }

    /** So sign-in never sees a request that the gate would refuse, and no listener can add to an answer. */
    public function testTheGateRunsRightAfterTheRouterAndLastOfAll(): void
    {
        $dispatcher = self::kernel()->getContainer()->get('event_dispatcher');
        $name = static fn (array $listener): string => $listener[0]::class.'::'.$listener[1];
        $before = array_map($name, $dispatcher->getListeners(KernelEvents::REQUEST));
        self::assertSame(Gate::class.'::accept', $before[array_search(RouterListener::class.'::onKernelRequest', $before, true) + 1]);
        $after = array_map($name, $dispatcher->getListeners(KernelEvents::RESPONSE));
        self::assertSame(Gate::class.'::send', end($after));
    }

    /** @return iterable<array<string, mixed>> the value in each listed field, once for each, at every depth */
    private static function inside(array $fields, mixed $value): iterable
    {
        foreach ($fields as $name => $allowed) {
            // A list has its longest length as the only key.
            $name = \is_int($name) ? 0 : $name;
            yield [$name => $value];
            foreach (\is_array($allowed) ? self::inside($allowed, $value) : [] as $deeper) {
                yield [$name => $deeper];
            }
        }
    }

    /** @return iterable<string> each field with its pattern, such as "user" and "user.id: [0-9]{1,9}" */
    private static function listed(array $fields, string $set = ''): iterable
    {
        foreach ($fields as $name => $allowed) {
            yield $set.$name.(\is_string($allowed) ? ": $allowed" : '');
            yield from \is_array($allowed) ? self::listed($allowed, "$set$name.") : [];
        }
    }

    /** The code of the gate's error, or null if the request may pass. */
    private static function accept(string $method, string $body = '', string $type = 'application/json', array $path = [], ?Request &$request = null): ?string
    {
        $request = Request::create('/', $method, cookies: ['any' => 'kept'], server: ['CONTENT_TYPE' => $type], content: $body);
        $request->attributes->add(['_route' => 'api_health', '_route_params' => $path]);
        try {
            (new Gate(new NullLogger(), '/no/release.txt'))->accept(new RequestEvent(self::kernel(), $request, HttpKernelInterface::MAIN_REQUEST));
        } catch (ApiProblem $refusal) {
            return $refusal->problem->value;
        }

        return null;
    }

    private static function routeCollection(): RouteCollection
    {
        return self::kernel()->getContainer()->get('router')->getRouteCollection();
    }

    private static function kernel(): Kernel
    {
        $kernel = new Kernel('prod', false);
        $kernel->boot();

        return $kernel;
    }

    private static function json(string $method, string $path, string $body): Request
    {
        return Request::create($path, $method, server: ['CONTENT_TYPE' => 'application/json'], content: $body);
    }

    private static function assertRefused(string $outcome, Request $request, string $message): void
    {
        $answer = self::kernel()->handle($request);
        self::assertSame($outcome, $answer->getStatusCode().' '.json_decode($answer->getContent(), true)['error']['code'], $message);
    }

    /** The visitor gets the plain error, and the log says which route needs attention. */
    private static function assertKeptBack(Response $answer, ?string $route, string $message = ''): void
    {
        [$sent, $log] = self::send($answer, $route);
        self::assertSame(500, $sent->getStatusCode(), $message);
        self::assertSame(json_encode(Problem::ServerError->body()), $sent->getContent(), $message);
        self::assertSame(['cache-control', 'content-type', 'date'], self::names($sent));
        self::assertCount(1, $log);
        self::assertStringNotContainsString('a1b2', $log[0], 'The log may name a field, not its value.');
    }

    /** @return array{Response, list<string>} */
    private static function send(Response $answer, ?string $route): array
    {
        $logger = new class extends AbstractLogger {
            public array $lines = [];

            public function log($level, string|\Stringable $message, array $context = []): void
            {
                $this->lines[] = $level.' '.$message.' '.json_encode($context);
            }
        };
        $request = new Request(attributes: ['_route' => $route]);
        $event = new ResponseEvent(self::kernel(), $request, HttpKernelInterface::MAIN_REQUEST, $answer);
        (new Gate($logger, '/no/release.txt'))->send($event);

        return [$event->getResponse(), $logger->lines];
    }

    private static function names(Response $answer): array
    {
        $names = $answer->headers->keys();
        sort($names);

        return $names;
    }
}

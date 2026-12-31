<?php

namespace App\Tests;

use App\Http\Fields;
use App\Http\Gate;
use App\Http\Problem;
use App\Kernel;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\AbstractLogger;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\HttpKernelInterface;
use Symfony\Component\HttpKernel\KernelEvents;

/**
 * Keeps two promises of docs/monthly-championship.md for every route, including those of later
 * releases: a flight result never comes in, and nothing about the cave goes out.
 */
final class GateTest extends TestCase
{
    private const RESULT = ['time' => 26.1, 'hp' => 82, 'gates' => [8.4, 17.9], 'finished' => true];
    private const CAVE = ['seed' => 'a1b2', 'shape' => [[0, 3], [1, 4]], 'position' => ['x' => 1.5, 'y' => 2.5]];

    /** @return iterable<string, array{string, string, string}> every route, once for each of its methods */
    public static function routes(): iterable
    {
        foreach (self::kernel()->getContainer()->get('router')->getRouteCollection() as $name => $route) {
            foreach ($route->getMethods() as $method) {
                yield "$name $method" => [$name, $method, $route->getPath()];
            }
        }
    }

    public function testEveryRouteSaysWhatItAcceptsAndSends(): void
    {
        $routes = array_unique(array_column(iterator_to_array(self::routes()), 0));
        self::assertNotEmpty($routes);
        self::assertEqualsCanonicalizing($routes, array_keys(Fields::ACCEPTED), 'List each route in Fields::ACCEPTED.');
        self::assertEqualsCanonicalizing($routes, array_keys(Fields::SENT), 'List each route in Fields::SENT.');
    }

    /** The server flies every official attempt itself, so a result from a browser is never read. */
    #[DataProvider('routes')]
    public function testAFlightResultIsRefused(string $name, string $method, string $path): void
    {
        $results = [self::RESULT, ...array_map(static fn ($field) => [$field => self::RESULT[$field]], array_keys(self::RESULT))];
        foreach (array_keys(Fields::ACCEPTED[$name]) as $field) {
            $results[] = [$field => self::RESULT]; // Hidden inside a field that the route does accept.
        }
        foreach ($results as $result) {
            $json = json_encode($result);
            $sent = 'As '.$json;
            self::assertRefused('400 unexpected_input', Request::create($path.'?'.http_build_query($result), $method), "$sent in the address");
            self::assertRefused('400 unexpected_input', self::json($method, $path, $json), "$sent in the body");
            self::assertRefused('400 invalid_request', Request::create($path, $method, server: ['CONTENT_TYPE' => 'text/plain'], content: $json), "$sent as text");
            $form = Request::create($path, $method);
            $form->request->replace($result);
            self::assertRefused('400 invalid_request', $form, "$sent in a form");
        }
        $file = new UploadedFile(__FILE__, 'replay.bin', test: true);
        self::assertRefused('400 invalid_request', Request::create($path, $method, files: ['replay' => $file]), 'As a file');
    }

    public function testABodyThatIsTooLongOrBrokenIsRefused(): void
    {
        foreach (['{"check":', '"text"', '7', 'null', '{"check":"'.str_repeat('a', 16_384).'"}'] as $body) {
            self::assertRefused('400 invalid_request', self::json('GET', '/api/health', $body), substr($body, 0, 20));
        }
    }

    #[DataProvider('routes')]
    public function testNothingAboutTheCaveLeaves(string $name, string $method, string $path): void
    {
        foreach (self::CAVE as $field => $value) {
            $answers = [[$field => $value], ['error' => ['code' => 'not_found', $field => $value]]];
            foreach (array_keys(Fields::SENT[$name]) as $listed) {
                $answers[] = [$listed => [$field => $value]];
                $answers[] = [$listed => $value];
            }
            foreach ($answers as $answer) {
                foreach ([200, 404, 500] as $status) {
                    self::assertKeptBack(new JsonResponse($answer, $status), $name, "$method $path");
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

    public function testNoListenerCanAddToAnAnswerAfterTheGate(): void
    {
        $listeners = self::kernel()->getContainer()->get('event_dispatcher')->getListeners(KernelEvents::RESPONSE);
        [$class, $method] = end($listeners);
        self::assertInstanceOf(Gate::class, $class);
        self::assertSame('send', $method);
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

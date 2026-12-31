<?php

namespace App\Tests;

use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;

final class HealthTest extends TestCase
{
    public function testTheDeployControllerGetsTheAnswerItWaitsFor(): void
    {
        $health = Reply::to('GET', '/api/health?check=0123456789ab');
        self::assertSame([200, ['status' => 'ok']], [$health->status, $health->data]);
        self::assertSame([trim(Reply::to('GET', '/release.txt')->body)], $health->headers['x-release-id']);
        self::assertSame(['no-store, private'], $health->headers['cache-control']);
        self::assertArrayNotHasKey('set-cookie', $health->headers);
        self::assertNotContains('close', $health->headers['connection'] ?? [], 'An HTTP/1.0 answer would end the connection.');

        $head = Reply::to('HEAD', '/api/health');
        self::assertSame([200, ''], [$head->status, $head->body]);
        self::assertSame(self::names($health), self::names($head));
    }

    /** Otherwise anyone could fill the disk with sessions, even while accounts are off. */
    public function testItStartsNoSession(): void
    {
        $madeUp = ['Cookie: __Host-dd_session='.bin2hex(random_bytes(16))];
        self::assertArrayHasKey('set-cookie', Reply::to('GET', '/api/session', sent: $madeUp)->headers);
        $health = Reply::to('GET', '/api/health', sent: $madeUp);
        self::assertSame(200, $health->status);
        self::assertArrayNotHasKey('set-cookie', $health->headers);
    }

    public function testAServerWithoutItsDatabaseIsNotHealthyButSaysWhichReleaseItIs(): void
    {
        $health = Reply::to('GET', '/api/health', 'http://offline');
        self::assertSame('503 unavailable', $health->outcome());
        self::assertSame([trim(Reply::to('GET', '/release.txt')->body)], $health->headers['x-release-id']);
    }

    public function testTheGameLoadsWithoutPhpOrTheDatabase(): void
    {
        foreach (['/', '/release.txt'] as $address) {
            $page = Reply::to('GET', $address, 'http://offline');
            self::assertSame(200, $page->status);
            self::assertArrayNotHasKey('x-release-id', $page->headers, 'Apache answers this one.');
        }
        self::assertStringContainsString('<html', Reply::to('GET', '/', 'http://offline')->body);
    }

    /** The rules of the static site apply to the server's answers too. */
    public function testEveryAnswerKeepsTheSitesHeaders(): void
    {
        foreach (['/', '/api/health', '/api/missing'] as $address) {
            $headers = Reply::to('GET', $address)->headers;
            self::assertSame(['nosniff'], $headers['x-content-type-options'], $address);
            self::assertSame(['noindex, nofollow'], $headers['x-robots-tag'], $address);
            self::assertSame(['DENY'], $headers['x-frame-options'], $address);
            self::assertSame(['same-origin'], $headers['referrer-policy'], $address);
            self::assertArrayNotHasKey('x-powered-by', $headers, $address);
        }
    }

    #[TestWith(['GET', '/api/missing', '404 not_found'])]
    #[TestWith(['GET', '/api', '404 not_found'])]
    #[TestWith(['GET', '/api/health/', '404 not_found'])]
    #[TestWith(['HEAD', '/api/health/', '404'])]
    #[TestWith(['GET', '/index.php', '404'])]
    #[TestWith(['GET', '/index.php/api/health', '404'])]
    #[TestWith(['GET', '/api/../index.php/api/health', '404'])]
    #[TestWith(['POST', '/api/health', '405 method_not_allowed'])]
    #[TestWith(['POST', '/api/health', '405 method_not_allowed', ['X-HTTP-Method-Override: GET']])]
    #[TestWith(['POST', '/api/health?_method=GET', '405 method_not_allowed'])]
    #[TestWith(['GET', '/api/health?check[]=1', '400 unexpected_input'])]
    #[TestWith(['GET', '/missing', '404'])]
    #[TestWith(['GET', '/composer.json', '404'])]
    #[TestWith(['GET', '/src/Kernel.php', '404'])]
    #[TestWith(['GET', '/.env', '403'])]
    #[TestWith(['GET', '/error_log', '403'])]
    public function testNothingElseIsReachable(string $method, string $address, string $outcome, array $sent = []): void
    {
        self::assertSame($outcome, Reply::to($method, $address, sent: $sent)->outcome());
    }

    /** @return list<string> */
    private static function names(Reply $reply): array
    {
        $names = array_diff(array_keys($reply->headers), ['content-length', 'transfer-encoding', 'keep-alive']);
        sort($names);

        return $names;
    }
}

<?php

namespace App\Tests;

use App\Command\VisitorCommand;
use App\Http\ProxyFinder;
use App\Kernel;
use App\Settings;
use App\Site;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Console\Output\BufferedOutput;
use Symfony\Component\HttpFoundation\Request;

/** How the owner finds out whether the host has a proxy. A phone and a computer open the same link. */
final class VisitorTest extends TestCase
{
    private const PHONE = '9.9.9.9';
    private const COMPUTER = '2001:4860:4860::8888';
    private const PROXY = '8.8.8.8';
    private const NONE = "No proxy of the host hides your visitors. There is nothing to change.\n";
    private const TRUST = "The host has a proxy, so the server would take all your visitors for one. Add these two lines to shared/.env.local, then run this again:\nSYMFONY_TRUSTED_PROXIES='%s'\nSYMFONY_TRUSTED_HEADERS='x-forwarded-for'\nIf it then says the same, ask whoever helps you before accounts open.\n";
    private const SAME = "Both visits came from the same address. Either the phone still used the Wi-Fi, or a proxy hides your visitors. Run this again without Wi-Fi on the phone. If it says the same, ask whoever helps you before accounts open.\n";
    private const SECOND = "That visit has arrived. 3. Now open the same address on this computer.\n";

    /** @return iterable<string, array{0: int, 1: string, 2: list<array<string, string>>, 3?: array<string, string>}> */
    public static function hosts(): iterable
    {
        $through = static fn (string $visitor, string $proxy = self::PROXY) => ['REMOTE_ADDR' => $proxy, 'HTTP_X_FORWARDED_FOR' => $visitor];
        yield 'no proxy' => [0, self::SECOND.self::NONE, [['REMOTE_ADDR' => self::PHONE], ['REMOTE_ADDR' => self::COMPUTER]]];
        yield 'a proxy' => [1, self::SECOND.\sprintf(self::TRUST, self::PROXY), [$through(self::PHONE), $through(self::COMPUTER)]];
        yield 'a proxy on the same computer' => [1, self::SECOND.\sprintf(self::TRUST, '127.0.0.1'), [$through(self::PHONE, '127.0.0.1'), $through(self::COMPUTER, '127.0.0.1')]];
        // Some phones send everything through a proxy of their own, for example to save data. Nobody may trust that one.
        yield 'a proxy of the phone' => [0, self::SECOND.self::NONE, [$through(self::PHONE), ['REMOTE_ADDR' => self::COMPUTER]]];
        yield 'a proxy of the computer' => [0, self::SECOND.self::NONE, [['REMOTE_ADDR' => self::PHONE], $through(self::COMPUTER)]];
        yield 'two proxies' => [1, self::SECOND."Each visit came through a proxy, but not through the same one. Change nothing, and ask whoever helps you before accounts open.\n", [$through(self::PHONE), $through(self::COMPUTER, '8.8.4.4')]];
        yield 'one device twice behind a proxy' => [1, self::SECOND.self::SAME, [$through(self::PHONE), $through(self::PHONE)]];
        $trusted = ['SYMFONY_TRUSTED_PROXIES' => self::PROXY, 'SYMFONY_TRUSTED_HEADERS' => 'x-forwarded-for'];
        yield 'a proxy, with the two lines' => [0, self::SECOND.self::NONE, [$through(self::PHONE), $through(self::COMPUTER)], $trusted];
        yield 'the wrong proxy in the two lines' => [1, self::SECOND.\sprintf(self::TRUST, '8.8.4.4'), [$through(self::PHONE, '8.8.4.4'), $through(self::COMPUTER, '8.8.4.4')], $trusted];
        // Apache can put the visitor's address in place before PHP starts. The header is still there.
        yield 'a proxy that the host takes care of' => [0, self::SECOND.self::NONE, [$through(self::PHONE, self::PHONE), $through(self::COMPUTER, self::COMPUTER)]];
        yield 'a proxy with another header' => [1, self::SECOND."The host has a proxy, so the server would take all your visitors for one. Ask whoever helps you before accounts open.\n", [['REMOTE_ADDR' => self::PROXY, 'HTTP_CF_CONNECTING_IP' => self::PHONE], ['REMOTE_ADDR' => self::PROXY, 'HTTP_CF_CONNECTING_IP' => self::COMPUTER]]];
        yield 'a proxy that says nothing, or a phone in the Wi-Fi' => [1, self::SECOND.self::SAME, [['REMOTE_ADDR' => self::PROXY], ['REMOTE_ADDR' => self::PROXY]]];
    }

    /** @param list<array<string, string>> $visits */
    #[DataProvider('hosts')]
    public function testItFindsAProxy(int $expected, string $says, array $visits, array $settings = []): void
    {
        $command = proc_open(['timeout', '20', 'php', 'bin/console', 'app:visitor'], [1 => ['pipe', 'w'], 2 => ['redirect', 1]], $pipes, __DIR__.'/..');
        self::assertSame("1. Turn off Wi-Fi on your phone, so that it uses the mobile network.\n", fgets($pipes[1]));
        self::assertSame(1, preg_match('~^2\. Open this address there: http://localhost:8787(/api/health\?check=([0-9a-f]{8}))$~', trim(fgets($pipes[1])), $link));
        fgets($pipes[1]);
        self::visit('/api/health?check='.strrev($link[2]), ['REMOTE_ADDR' => '192.168.0.1']); // Somebody else's.
        $text = '';
        foreach ($visits as $i => $visit) {
            $i && $text .= fgets($pipes[1]);
            self::visit($link[1], $visit, $settings);
        }
        $text .= stream_get_contents($pipes[1]);
        self::assertSame([$expected, $says], [proc_close($command), $text]);
        self::assertFileDoesNotExist((new Site(\dirname(__DIR__)))->shared.'/visits', 'It holds addresses of visitors.');
    }

    public function testItGivesUpWithoutAVisit(): void
    {
        $site = new Site(\dirname(__DIR__));
        $settings = new Settings('prod', false, '0', [], ['SITE_URL' => 'https://drones.example.test'], $site);
        self::assertSame(1, (new VisitorCommand(new ProxyFinder($site), $settings, 0))($output = new BufferedOutput()));
        self::assertStringEndsWith("\nNo visit has arrived. Run this again.\n", $output->fetch());
    }

    /** What a visitor sees stays the same, also while accounts are closed. */
    private static function visit(string $address, array $from, array $settings = []): void
    {
        $before = $_ENV;
        $_ENV = $settings + ['ACCOUNTS_ENABLED' => '0'] + $_ENV;
        try {
            self::assertSame('{"status":"ok"}', (new Kernel('prod', false))->handle(Request::create($address, server: $from))->getContent());
        } finally {
            $_ENV = $before;
            Request::setTrustedProxies([], -1);
        }
    }
}

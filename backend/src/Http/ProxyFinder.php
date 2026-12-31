<?php

namespace App\Http;

use App\Site;
use Symfony\Component\HttpFoundation\IpUtils;
use Symfony\Component\HttpFoundation\Request;

/**
 * Finds out whether the host passes visitors on through a proxy. All of them would then share its address, and its
 * limits. VisitorCommand gives the owner a link to the health check, and this notes who opens it.
 */
final class ProxyFinder
{
    private const HEADERS = ['X-Forwarded-For', 'Forwarded', 'X-Real-IP', 'CF-Connecting-IP', 'True-Client-IP'];
    private readonly string $file;

    public function __construct(Site $site)
    {
        $this->file = "$site->shared/visits";
    }

    /** @return string for the link. Only requests that carry it are noted. */
    public function start(): string
    {
        $key = bin2hex(random_bytes(4)); // Short, because someone may have to type it.
        is_dir(\dirname($this->file)) || mkdir(\dirname($this->file), 0700, true);
        file_put_contents($this->file, "$key\n");

        return $key;
    }

    public function stop(): void
    {
        @unlink($this->file);
    }

    public function note(Request $request): void
    {
        $key = $request->query->getString('check');
        // The deploy controller's own checks have a longer one. Nobody needs more than a few visits.
        if (8 !== \strlen($key) || !is_file($this->file) || filesize($this->file) > 5000 || !str_starts_with((string) @file_get_contents($this->file), "$key\n")) {
            return;
        }
        $headers = implode(' ', array_map(static fn (string $header) => $request->headers->get($header, ''), self::HEADERS));
        preg_match_all('/[0-9a-f:.]+/i', $headers, $words);
        file_put_contents($this->file, json_encode([
            'visitor' => Visitor::of($request),
            'taken' => (string) $request->getClientIp(),
            'connection' => (string) $request->server->get('REMOTE_ADDR'),
            'named' => array_values(array_filter($words[0], static fn (string $word) => false !== filter_var($word, \FILTER_VALIDATE_IP))),
            'usable' => $request->headers->has('X-Forwarded-For'),
        ])."\n", \FILE_APPEND | \LOCK_EX);
    }

    /** @return list<array{visitor: string, taken: string, connection: string, named: list<string>, usable: bool}> */
    public function visits(): array
    {
        // One that is just being written comes next time.
        return array_values(array_filter(array_map(static fn (string $line) => json_decode($line, true), \array_slice(@file($this->file, \FILE_IGNORE_NEW_LINES) ?: [], 1))));
    }

    /**
     * One visit comes from a phone, the next from a computer in another network. Two are needed, because a phone can use
     * a proxy of its own, for example to save data. The owner must never trust that one.
     *
     * @param list<array{visitor: string, taken: string, connection: string, named: list<string>, usable: bool}> $visits
     */
    public static function answer(array $visits): ProxyAnswer
    {
        $devices = [];
        foreach ($visits as $visit) {
            // Behind a proxy, only the header tells two visitors apart.
            $devices[$visit['named'] ? implode(' ', $visit['named']) : $visit['visitor']] = $visit;
        }
        if (\count($devices) < 2) {
            return $visits ? ProxyAnswer::OneDevice : ProxyAnswer::NoVisit;
        }
        $hidden = array_filter($devices, self::isHidden(...));
        // The host's own would stand before both.
        if (\count($hidden) < \count($devices)) {
            return ProxyAnswer::None;
        }

        return match (true) {
            \count(array_unique(array_column($hidden, 'connection'))) > 1 => ProxyAnswer::Several,
            \in_array(false, array_column($hidden, 'usable'), true) => ProxyAnswer::Unusable,
            default => ProxyAnswer::Found,
        };
    }

    /**
     * Neither a phone nor a computer sends these headers itself, so something on the way has added them. If they name the
     * address that the server uses, the host or the settings already take care of it.
     *
     * @param array{taken: string, named: list<string>} $visit
     */
    private static function isHidden(array $visit): bool
    {
        return $visit['named'] && !\in_array($visit['taken'], $visit['named'], true) || IpUtils::isPrivateIp($visit['taken']);
    }
}

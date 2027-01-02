<?php

namespace App;

use App\Account\Garage;
use App\Account\NewPasswords;
use App\Account\SignUps;
use App\Challenge\Attempts;
use App\Challenge\Tries;
use Symfony\Component\Cache\PruneableInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Deletes what nobody needs anymore, and settles the questions of a race that is over. All of it is about players or
 * visitors, so it happens while accounts are closed too.
 */
final class Cleanup
{
    private const EVERY = 3600;

    public function __construct(
        private readonly Garage $garage,
        private readonly SignUps $signUps,
        private readonly NewPasswords $newPasswords,
        private readonly Attempts $attempts,
        private readonly Tries $tries,
        private readonly Site $site,
        #[Autowire(service: 'cache.rate_limiter')] private readonly PruneableInterface $limits,
        #[Autowire('%app.session_lifetime%')] private readonly int $sessionLifetime,
    ) {
    }

    public function run(): void
    {
        $this->garage->removeOld();
        $this->signUps->removeOld();
        $this->newPasswords->removeUseless();
        $this->attempts->answerForTheAbsent();
        $this->attempts->removeOld();
        $this->tries->removeOld(new \DateTimeImmutable());
        // The rest looks at every file.
        $done = "{$this->site->shared}/cleaned";
        if (@filemtime($done) > time() - self::EVERY) {
            return;
        }
        touch($done);
        // What Job or ProxyFinder leaves behind if it's stopped halfway. The owner may just be answering a question of the latter.
        foreach ([...glob("{$this->site->shared}/job.*"), "{$this->site->shared}/visits"] as $left) {
            if (@filemtime($left) < time() - self::EVERY) {
                @unlink($left);
            }
        }
        $this->limits->prune();
        foreach (glob("{$this->site->shared}/sessions/sess_*") as $session) {
            // PHP may have deleted it in between, or a player may have used it.
            if (@filemtime($session) < time() - $this->sessionLifetime) {
                // Read only the expiry, without deserializing the security token. AccountGuard
                // enforces the deadline independently of when this hourly pass runs.
                $data = @file_get_contents($session);
                if ($data && preg_match('/"rememberUntil";i:([0-9]+);/', $data, $match) && $match[1] > time()) {
                    continue;
                }
                @unlink($session);
            }
        }
    }
}

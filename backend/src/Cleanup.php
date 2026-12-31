<?php

namespace App;

use App\Account\SignUps;
use Symfony\Component\Cache\PruneableInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** Deletes what nobody needs anymore. All of it is about players or visitors, so it goes while accounts are closed too. */
final class Cleanup
{
    private const EVERY = 3600;

    public function __construct(
        private readonly SignUps $signUps,
        private readonly Site $site,
        #[Autowire(service: 'cache.rate_limiter')] private readonly PruneableInterface $limits,
        #[Autowire('%app.session_lifetime%')] private readonly int $sessionLifetime,
    ) {
    }

    public function run(): void
    {
        $this->signUps->removeOld();
        // The rest looks at every file.
        $done = "{$this->site->shared}/cleaned";
        if (@filemtime($done) > time() - self::EVERY) {
            return;
        }
        touch($done);
        @unlink("{$this->site->shared}/visits"); // If ProxyFinder was stopped halfway.
        $this->limits->prune();
        foreach (glob("{$this->site->shared}/sessions/sess_*") as $session) {
            // PHP may have deleted it in between, or a player may have used it.
            if (@filemtime($session) < time() - $this->sessionLifetime) {
                @unlink($session);
            }
        }
    }
}

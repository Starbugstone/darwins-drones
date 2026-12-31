<?php

namespace App\Http;

use Psr\Cache\CacheItemPoolInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\RateLimiter\LimiterStateInterface;
use Symfony\Component\RateLimiter\Storage\CacheStorage;

/**
 * Where every limit keeps its counts. Symfony's own storage says nothing if it can't write one, so each try would be the
 * first and nobody would ever have to wait. Here, whatever can't be counted fails, and the log says why.
 */
final class LimitCounts extends CacheStorage
{
    public function __construct(#[Autowire(service: 'cache.rate_limiter')] private readonly CacheItemPoolInterface $pool)
    {
        parent::__construct($pool);
    }

    /** Writes something and deletes it again. */
    public function work(): bool
    {
        return $this->pool->save($this->pool->getItem('app.check')->set(true)->expiresAfter(1)) && $this->pool->deleteItem('app.check');
    }

    public function save(LimiterStateInterface $limiterState): void
    {
        $count = $this->pool->getItem(sha1($limiterState->getId()))->set($limiterState)->expiresAfter($limiterState->getExpirationTime());
        if (!$this->pool->save($count)) {
            throw new NotCounted();
        }
    }
}

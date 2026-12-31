<?php

namespace App\Http;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Lock\LockFactory;
use Symfony\Component\Lock\SharedLockInterface;
use Symfony\Component\Lock\Store\FlockStore;

/**
 * Without locks, requests at the same moment would count as one. Symfony would keep one file for each player and each
 * visitor, and never delete it. Deleting it here could let two requests in at once, because one may be waiting for it.
 * So everyone shares a few files. A request holds one only while it counts, and never two.
 */
final class LimitLocks extends LockFactory
{
    private const FILES = 100;

    public function __construct(#[Autowire('%kernel.share_dir%/locks')] string $folder)
    {
        parent::__construct(new FlockStore($folder));
    }

    public function createLock(string $resource, ?float $ttl = 300.0, bool $autoRelease = true): SharedLockInterface
    {
        return parent::createLock((string) (crc32($resource) % self::FILES), $ttl, $autoRelease);
    }
}

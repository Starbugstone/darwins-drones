<?php

namespace App\Http;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\RateLimiter\RateLimit;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;

/** Counts what visitors do. The counts are kept in files. Those hold neither the visitor nor an address in plain text. */
final class Limits
{
    public function __construct(#[Autowire('%kernel.secret%')] #[\SensitiveParameter] private readonly string $secret)
    {
    }

    public function accepts(RateLimiterFactoryInterface $limit, string $who): bool
    {
        return $this->count($limit, $who)->isAccepted();
    }

    /** Tells the visitor to wait. Never use it for an address, because the error would tell a stranger about it. */
    public function refuseTooMany(RateLimiterFactoryInterface $limit, string $who): void
    {
        $count = $this->count($limit, $who);
        if (!$count->isAccepted()) {
            throw new ApiProblem(Problem::TooManyAttempts, max(1, $count->getRetryAfter()->getTimestamp() - time()));
        }
    }

    private function count(RateLimiterFactoryInterface $limit, string $who): RateLimit
    {
        return $limit->create(hash_hmac('sha256', $who, $this->secret))->consume();
    }
}

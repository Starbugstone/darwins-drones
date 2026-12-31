<?php

namespace App\Http;

/** Stops a request with an error that the client can act on. */
final class ApiProblem extends \RuntimeException
{
    /** @param ?int $retryAfter in seconds */
    public function __construct(public readonly Problem $problem, public readonly ?int $retryAfter = null)
    {
        parent::__construct($problem->value);
    }
}

<?php

namespace App\Http;

/** Stops a request with an error that the client can act on. */
final class ApiProblem extends \RuntimeException
{
    public function __construct(public readonly Problem $problem)
    {
        parent::__construct($problem->value);
    }
}

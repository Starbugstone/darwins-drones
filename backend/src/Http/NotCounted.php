<?php

namespace App\Http;

/** The same for everyone, so it tells a visitor nothing about an address. */
final class NotCounted extends \RuntimeException
{
    public function __construct()
    {
        parent::__construct("The server can't write the counts of its limits, so nobody can sign up or sign in, and no email leaves. \"control server check\" says what to do.");
    }
}

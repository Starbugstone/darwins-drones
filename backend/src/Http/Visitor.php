<?php

namespace App\Http;

use Symfony\Component\HttpFoundation\IpUtils;
use Symfony\Component\HttpFoundation\Request;

/** Whom the limits take a request for. */
final class Visitor
{
    /** One visitor can have a whole /64 network of IPv6 addresses. */
    public static function of(Request $request): string
    {
        return IpUtils::anonymize((string) $request->getClientIp(), 0, 8);
    }
}

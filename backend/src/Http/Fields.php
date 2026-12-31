<?php

namespace App\Http;

/**
 * Every field the server accepts and sends, by route. Gate refuses anything else.
 *
 * Two rules of the monthly challenge live here. See docs/monthly-championship.md.
 *  - Official attempts run on the server only. Never accept a flight result, such as a time,
 *    HP, gates or a finish.
 *  - The cave stays secret. Never send its seed, shape or positions.
 *
 * A field is a pattern that its whole text must match, or a list of further fields. Numbers can't
 * pass yet. The first release that needs one has to say here which values it may have.
 */
final class Fields
{
    /** Read from the address of a GET request, and from the JSON body of any other. */
    public const ACCEPTED = [
        // The deploy controller sends a new value each time, so that no cache answers instead.
        'api_health' => ['check' => '[a-f0-9]{1,64}'],
    ];

    /** Errors have one form for every route. See Problem. */
    public const SENT = [
        'api_health' => ['status' => 'ok'],
    ];
}

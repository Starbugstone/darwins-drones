<?php

namespace App\Http;

/**
 * Every field the server accepts and sends, by route. Gate refuses anything else.
 *
 * Two rules of the monthly challenge live here. See docs/monthly-championship.md.
 *  - Official attempts run on the server only. Never accept a flight result, such as a time,
 *    HP, gates or a finish.
 *  - The cave stays secret. Never send its seed, shape or positions.
 * So a new field also needs a line in tests/approved-fields.php.
 *
 * A field is a pattern that its whole text must match, or a list of further fields. Numbers can't
 * pass yet. The first release that needs one has to say here which values it may have.
 * Any field may be missing or null. A route that can't do without one has to check that itself.
 */
final class Fields
{
    /** Read from the address of a GET request, and from the JSON body of any other. Values in the path count too. */
    public const ACCEPTED = [
        // The deploy controller sends a new value each time, so that no cache answers instead.
        'api_health' => ['check' => '[a-f0-9]{1,64}'],
    ];

    /** Errors have one form for every route. See Problem. */
    public const SENT = [
        'api_health' => ['status' => 'ok'],
    ];

    /**
     * What doesn't fit the list, or null.
     *
     * @param string|array<string, mixed> $allowed
     */
    public static function misfit(mixed $value, string|array $allowed, string $name = 'the body'): ?string
    {
        if (null === $value) {
            return null;
        }
        if (\is_string($allowed)) {
            // With u, text that isn't valid UTF-8 never fits.
            return \is_string($value) && preg_match('~^(?:'.$allowed.')$~Du', $value) ? null : "$name has an unlisted value";
        }
        if (!$value instanceof \stdClass) {
            return "$name is not a set of fields";
        }
        foreach ($value as $key => $part) {
            // A name can carry a value too, so an unknown one isn't repeated.
            $fault = isset($allowed[$key]) ? self::misfit($part, $allowed[$key], $key) : "$name has an unlisted field";
            if (null !== $fault) {
                return $fault;
            }
        }

        return null;
    }
}

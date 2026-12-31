<?php

namespace App\Http;

/**
 * Compares fields with a list of what may pass. PlayerFields has the list.
 *
 * A field is a pattern that its whole text must match, or a set of further fields. Write [0-9] in a pattern, because
 * \d also matches the digits of other scripts. Numbers and lists can't pass yet. The first release that needs one has
 * to say here which values it may have.
 * Any field may be missing or null. A route that can't do without one has to check that itself.
 */
final class Fields
{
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

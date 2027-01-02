<?php

namespace App\Http;

/**
 * Compares fields with a list of what may pass. PlayerFields has the list.
 *
 * A field is a pattern that its whole text must match, a set of further fields, or a list. For a list, the one key is how
 * many parts it may have, and its value is what each part may be: [20 => ['name' => '[a-z]{1,9}']]. Write [0-9] in a
 * pattern, because \d also matches the digits of other scripts.
 *
 * A pattern that starts with NUMBER lets numbers pass, and only those. It must match the number as JSON writes it. So
 * 'number [0-9]{1,3}(?:\.[0-9])?' also keeps back a time that is finer than a tenth of a second.
 * Any field may be missing or null. A route that can't do without one has to check that itself.
 */
final class Fields
{
    public const BOOLEAN = 'boolean';
    public const NUMBER = 'number ';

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
            if (self::BOOLEAN === $allowed) {
                return \is_bool($value) ? null : "$name must be a boolean";
            }
            if (str_starts_with($allowed, self::NUMBER)) {
                // Anything else has quotes, brackets or letters in JSON.
                [$value, $allowed] = [json_encode($value), substr($allowed, \strlen(self::NUMBER))];
            }
            // With u, text that isn't valid UTF-8 never fits.
            return \is_string($value) && preg_match('~^(?:'.$allowed.')$~Du', $value) ? null : "$name has an unlisted value";
        }
        if (\is_int($most = array_key_first($allowed))) {
            if (!\is_array($value) || \count($value) > $most) {
                return "$name is not a list, or it is too long";
            }
            foreach ($value as $part) {
                if (null !== $fault = self::misfit($part, $allowed[$most], $name)) {
                    return $fault;
                }
            }

            return null;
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

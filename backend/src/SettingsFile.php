<?php

namespace App;

/** Used before anything else is loaded, so it can't need any other class. */
final class SettingsFile
{
    /**
     * Allows only what .env.example explains. Symfony allows more, such as double quotes, but it would then change a
     * password that holds a $ sign, and its own messages quote the text around a mistake.
     *
     * @return ?string the first line to fix, without repeating what is on it
     */
    public static function mistake(string $path): ?string
    {
        if (!is_file($path)) {
            return null;
        }
        // The same three line ends as Symfony. Otherwise a line could hide behind the note before it.
        foreach (preg_split('/\r\n|\r|\n/', file_get_contents($path)) as $i => $line) {
            if (strpbrk($line, "\0\f\v")) {
                return \sprintf('Line %d of %s holds an invisible character. Type that line again.', $i + 1, basename($path));
            }
            if (!preg_match("/^\s*(?:#.*|[A-Z][A-Z0-9_]*=(?:'[^']*'|[\w.:\/@-]*)\s*(?:\s#.*)?)?$/D", $line)) {
                return \sprintf('Line %d of %s has a typing mistake. ', $i + 1, basename($path)).(str_starts_with($line, "\u{FEFF}")
                    ? 'It starts with an invisible character, a byte order mark. Save the file as UTF-8 without one.'
                    : 'Put the value between two single quotes, with no space around the = sign. The value itself can\'t hold a single quote. If a password has one, choose another password. If the line looks right, type it again.');
            }
        }

        return null;
    }
}

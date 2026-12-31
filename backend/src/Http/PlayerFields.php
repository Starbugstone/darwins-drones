<?php

namespace App\Http;

/**
 * Every field that the server accepts from players and visitors and sends to them, by route. Gate refuses anything else.
 *
 * Two rules of the monthly challenge live here. See docs/monthly-championship.md.
 *  - Official attempts run on the server only. Never accept a flight result, such as a time,
 *    HP, gates or a finish.
 *  - The cave stays secret until the month ends. Never send its shape or positions before, or its seed at all.
 * So a new field also needs a line in tests/approved-player-fields.php.
 */
final class PlayerFields
{
    /** Any text without a null byte. It may still be empty or wrong, so the route checks it. */
    private const TEXT = '[^\\x00]{0,1024}';
    private const CREDENTIALS = ['email' => self::TEXT, 'password' => self::TEXT];
    private const LANG = 'en|fr';
    private const TOKEN = '[0-9a-f]{1,32}\\.[A-Za-z0-9_-]{43}\\.[A-Za-z0-9_-]{40,80}';
    /** From a link in an email. One that a mail program has cut short must get in too, so that the player hears about the link. */
    private const LINK = '[A-Za-z0-9_-]{0,64}';
    /** The signed-in player's own ID and address, never anyone else's. */
    private const SESSION = [
        'user' => ['id' => '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', 'email' => '[^\\s<>"@]{1,178}@[^\\s<>"@]{1,178}'],
        'csrfToken' => self::TOKEN,
    ];
    /** The user is null. */
    private const SIGNED_OUT = ['user' => [], 'csrfToken' => self::TOKEN];

    /** Read from the address of a GET request, and from the JSON body of any other. Values in the path count too. */
    public const ACCEPTED = [
        // The deploy controller sends a new value each time, so that no cache answers instead.
        'api_health' => ['check' => '[a-f0-9]{1,64}'],
        'api_session' => [],
        'api_sign_in' => self::CREDENTIALS,
        'api_sign_out' => [],
        'api_sign_up' => self::CREDENTIALS + ['lang' => self::LANG],
        'api_confirm' => ['token' => self::LINK, 'password' => self::TEXT],
        'api_ask_new_password' => ['email' => self::TEXT, 'lang' => self::LANG],
        'api_new_password' => ['token' => self::LINK, 'password' => self::TEXT, 'lang' => self::LANG],
    ];

    /** Errors have one form for every route. See Problem. */
    public const SENT = [
        'api_health' => ['status' => 'ok'],
        'api_session' => self::SESSION,
        'api_sign_in' => self::SESSION,
        'api_sign_out' => self::SIGNED_OUT,
        'api_sign_up' => ['status' => 'unconfirmed'],
        'api_confirm' => self::SESSION,
        'api_ask_new_password' => ['status' => 'requested'],
        'api_new_password' => ['status' => 'changed'],
    ];
}

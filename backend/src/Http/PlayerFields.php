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
    private const ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
    /** The signed-in player's own ID and address, never anyone else's. */
    private const PLAYER = ['id' => self::ID, 'email' => '[^\\s<>"@]{1,178}@[^\\s<>"@]{1,178}'];
    private const SESSION = ['user' => self::PLAYER, 'csrfToken' => self::TOKEN];
    /** The user is null. */
    private const SIGNED_OUT = ['user' => [], 'csrfToken' => self::TOKEN];
    /** When the server noted something about the account, in UTC. Never how long something took. */
    private const WHEN = '20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z';

    /** A private name in the player's own garage. Outgoing names, sizes and file data have explicit units or prefixes. */
    private const NAME = '(?!\\s)[^\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}]{1,24}(?<!\\s)';
    private const REVISION = '[0-9a-f]{32}';
    private const SLOT = Fields::NUMBER.'[1-5]';
    private const SIZE = '[1-9][0-9]{0,8}';
    private const INDEX = '0|[1-9][0-9]{0,2}';
    /** The gate bounds the request as a whole. Garage checks the exact length and canonical encoding of each part. */
    private const CHUNK = '[A-Za-z0-9+/]++={0,2}';
    private const GARAGE = [
        'nickname' => '@'.self::NAME,
        'bots' => [5 => [
            'slot' => self::SLOT,
            'name' => '@'.self::NAME,
            'revision' => self::REVISION,
            'size' => self::SIZE.' B',
            'sha256' => '[0-9a-f]{64}',
            'updatedAt' => self::WHEN,
        ]],
    ];

    private const HP = Fields::NUMBER.'(?:100|[0-9]{1,2})';
    /**
     * How an official attempt went. The gates are only numbered, and their times are coarse. Never add when a failed
     * flight ended, or how far it got after its last gate: both would tell where the walls are.
     */
    private const FLIGHT = [
        'state' => 'waiting|asks|saved|not_saved|could_not_fly|crashed',
        'outcome' => 'finished|timeout|destroyed',
        'time' => Fields::NUMBER.'[0-9]{1,3}(?:\\.[0-9]{1,2})?',
        'hp' => self::HP,
        'gates' => [100 => ['time' => Fields::NUMBER.'[0-9]{1,3}(?:\\.[0-9])?', 'hp' => self::HP]],
        'verdict' => 'first|better|equal|worse|further|just_as_far|not_as_far',
    ];

    /** Such as "motion 7, inputs 3, network 3". The game compares it with its own. */
    private const BRAIN_KIND = '[a-z]{1,12} [0-9]{1,3}(?:, [a-z]{1,12} [0-9]{1,3}){0,3}';
    private const BOARD = [10 => [
        'place' => Fields::NUMBER.'(?:10|[1-9])',
        'drone' => '[a-z]{1,20}',
        'time' => self::FLIGHT['time'],
        'gates' => Fields::NUMBER.'(?:100|[0-9]{1,2})',
        'hp' => self::HP,
    ]];
    private const RACE = [
        'state' => 'open|last_flights|over',
        'opensAt' => self::WHEN,
        'closesAt' => self::WHEN,
        'brainKind' => self::BRAIN_KIND,
        'latest' => self::ATTEMPT,
        'saved' => self::ATTEMPT,
        'normal' => self::BOARD,
        'advanced' => self::BOARD,
    ];
    private const ATTEMPT = ['id' => self::ID, 'sentAt' => self::WHEN, 'drone' => '[a-z]{1,20}', 'division' => 'normal|advanced'] + self::FLIGHT;
    /** The player's own attempts. Never add anything about the queue. See View. */
    private const CHALLENGE = ['race' => self::RACE, 'lastRace' => self::RACE, 'triesLeft' => Fields::NUMBER.'[0-5]'];

    /** Read from the address of a GET request, and from the JSON body of any other. Values in the path count too. */
    public const ACCEPTED = [
        // The deploy controller sends a new value each time, so that no cache answers instead.
        'api_health' => ['check' => '[a-f0-9]{1,64}'],
        'api_session' => [],
        'api_sign_in' => self::CREDENTIALS + ['remember' => Fields::BOOLEAN],
        'api_sign_out' => [],
        'api_sign_up' => self::CREDENTIALS + ['lang' => self::LANG],
        'api_confirm' => ['token' => self::LINK, 'password' => self::TEXT, 'remember' => Fields::BOOLEAN],
        'api_ask_new_password' => ['email' => self::TEXT, 'lang' => self::LANG],
        'api_new_password' => ['token' => self::LINK, 'password' => self::TEXT, 'lang' => self::LANG],
        'api_change_password' => ['currentPassword' => self::TEXT, 'newPassword' => self::TEXT, 'lang' => self::LANG],
        'api_export_account' => ['password' => self::TEXT],
        'api_delete_account' => ['password' => self::TEXT],
        'api_garage' => [],
        'api_profile' => ['nickname' => self::NAME, 'previous' => '(?:'.self::NAME.')?'],
        'api_clear_profile' => ['previous' => self::NAME],
        'api_begin_upload' => [
            'slot' => self::SLOT,
            'revision' => '(?:'.self::REVISION.')?',
            'name' => self::NAME,
            'size' => Fields::NUMBER.self::SIZE,
            'sha256' => '[0-9a-f]{64}',
        ],
        'api_upload_chunk' => ['upload' => self::REVISION, 'index' => Fields::NUMBER.self::INDEX, 'data' => self::CHUNK],
        'api_commit_upload' => ['upload' => self::REVISION],
        'api_download_chunk' => ['revision' => self::REVISION, 'index' => self::INDEX],
        'api_release_bot' => ['slot' => self::SLOT, 'revision' => self::REVISION],
        'api_challenge' => [],
        // Only the bot itself. Its result never comes from outside. Any other name for Pip would make her a new bot.
        'api_send_bot' => ['brain' => '[A-Za-z0-9+/]{1000,39000}={0,2}', 'brainKind' => self::BRAIN_KIND, 'drone' => 'pip'],
        'api_choose_run' => ['attempt' => self::ID, 'keep' => 'new|saved'],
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
        'api_change_password' => self::SESSION,
        // Everything that the server keeps about the signed-in player. The limits allow far fewer of each.
        'api_export_account' => [
            'exportedAt' => self::WHEN,
            'account' => self::PLAYER + ['role' => 'player|admin', 'roleChangedAt' => self::WHEN, 'createdAt' => self::WHEN],
            'signUps' => [1000 => ['createdAt' => self::WHEN]],
            'waitingEmails' => [1000 => ['kind' => 'sign_up|new_password|password_changed', 'lang' => self::LANG, 'createdAt' => self::WHEN]],
            'attempts' => [1000 => [
                'raceOpensAt' => self::WHEN,
                'sentAt' => self::WHEN,
                'drone' => '[a-z]{1,20}',
                'division' => 'normal|advanced',
                // The player's own, as bytes in Base64.
                'brain' => '[A-Za-z0-9+/]{1000,60000}={0,2}',
                'fingerprint' => '[0-9a-f]{64}',
            ] + self::FLIGHT],
        ] + self::GARAGE,
        'api_delete_account' => self::SIGNED_OUT,
        'api_garage' => self::GARAGE,
        'api_profile' => self::GARAGE,
        'api_clear_profile' => self::GARAGE,
        'api_begin_upload' => ['upload' => self::REVISION],
        'api_upload_chunk' => ['status' => 'received'],
        'api_commit_upload' => self::GARAGE,
        'api_download_chunk' => ['data' => 'data:application/octet-stream;base64,'.self::CHUNK],
        'api_release_bot' => self::GARAGE,
        'api_challenge' => self::CHALLENGE,
        'api_send_bot' => self::CHALLENGE,
        'api_choose_run' => self::CHALLENGE,
    ];
}

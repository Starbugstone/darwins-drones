<?php

/*
 * Every field that a player or visitor may send or get. GateTest fails for a field that isn't here.
 *
 * Add a line only after you have checked the field against the two rules of the monthly challenge,
 * and name the new line in the pull request. The field's name doesn't matter. What counts is what a
 * player could claim or learn with it.
 *
 *  1. Official attempts run on the server only. So nothing that comes in may say how a flight went:
 *     no time, HP, gate, finish, distance or replay.
 *  2. The cave stays secret until the month ends. So nothing that goes out may help to rebuild it:
 *     no shape, size, position, distance, direction or picture. A later route that shows a finished
 *     month has to check that the month is over. The seed never goes out, not even then.
 *
 * docs/monthly-championship.md#what-reaches-the-browser has the full list.
 */
return [
    'api_health accepts check',
    'api_health sends status',
    // Accounts. The email address and the ID are the signed-in player's own.
    'api_session sends user',
    'api_session sends user.id',
    'api_session sends user.email',
    'api_session sends csrfToken',
    'api_sign_in accepts email',
    'api_sign_in accepts password',
    'api_sign_in sends user',
    'api_sign_in sends user.id',
    'api_sign_in sends user.email',
    'api_sign_in sends csrfToken',
    'api_sign_out sends user',
    'api_sign_out sends user.id',
    'api_sign_out sends user.email',
    'api_sign_out sends csrfToken',
    'api_sign_up accepts email',
    'api_sign_up accepts password',
    'api_sign_up sends status',
];

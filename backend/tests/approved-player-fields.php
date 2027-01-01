<?php

/*
 * Every field that a player or visitor may send or get, with the pattern that its text must match. A line without a
 * pattern is a set of fields. GateTest fails for a field or a pattern that isn't here.
 *
 * Add or change a line only after you have checked it against the two rules of the monthly challenge,
 * and name it in the pull request. The field's name doesn't matter. What counts is what a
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
    'api_health accepts check: [a-f0-9]{1,64}',
    'api_health sends status: ok',
    // Accounts. The email address and the ID are the signed-in player's own.
    'api_session sends user',
    'api_session sends user.id: [0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}',
    'api_session sends user.email: [^\\s<>"@]{1,178}@[^\\s<>"@]{1,178}',
    'api_session sends csrfToken: [0-9a-f]{1,32}\\.[A-Za-z0-9_-]{43}\\.[A-Za-z0-9_-]{40,80}',
    'api_sign_in accepts email: [^\\x00]{0,1024}',
    'api_sign_in accepts password: [^\\x00]{0,1024}',
    'api_sign_in sends user',
    'api_sign_in sends user.id: [0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}',
    'api_sign_in sends user.email: [^\\s<>"@]{1,178}@[^\\s<>"@]{1,178}',
    'api_sign_in sends csrfToken: [0-9a-f]{1,32}\\.[A-Za-z0-9_-]{43}\\.[A-Za-z0-9_-]{40,80}',
    'api_sign_out sends user',
    'api_sign_out sends csrfToken: [0-9a-f]{1,32}\\.[A-Za-z0-9_-]{43}\\.[A-Za-z0-9_-]{40,80}',
    'api_sign_up accepts email: [^\\x00]{0,1024}',
    'api_sign_up accepts password: [^\\x00]{0,1024}',
    'api_sign_up accepts lang: en|fr',
    'api_sign_up sends status: unconfirmed',
    // The token comes from a link in an email. Only one that this server signed counts, so it can't carry anything.
    'api_confirm accepts token: [A-Za-z0-9_-]{0,64}',
    'api_confirm accepts password: [^\\x00]{0,1024}',
    'api_confirm sends user',
    'api_confirm sends user.id: [0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}',
    'api_confirm sends user.email: [^\\s<>"@]{1,178}@[^\\s<>"@]{1,178}',
    'api_confirm sends csrfToken: [0-9a-f]{1,32}\\.[A-Za-z0-9_-]{43}\\.[A-Za-z0-9_-]{40,80}',
    // Asking for a new password, and the page behind the link in that email.
    'api_ask_new_password accepts email: [^\\x00]{0,1024}',
    'api_ask_new_password accepts lang: en|fr',
    'api_ask_new_password sends status: requested',
    'api_new_password accepts token: [A-Za-z0-9_-]{0,64}',
    'api_new_password accepts password: [^\\x00]{0,1024}',
    'api_new_password accepts lang: en|fr',
    'api_new_password sends status: changed',
    // What players do with their own account. Every password is only compared with the one in the database, or kept as a
    // hash. A time in the export says when somebody signed up, or when an email was asked for.
    'api_change_password accepts currentPassword: [^\\x00]{0,1024}',
    'api_change_password accepts newPassword: [^\\x00]{0,1024}',
    'api_change_password accepts lang: en|fr',
    'api_change_password sends user',
    'api_change_password sends user.id: [0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}',
    'api_change_password sends user.email: [^\\s<>"@]{1,178}@[^\\s<>"@]{1,178}',
    'api_change_password sends csrfToken: [0-9a-f]{1,32}\\.[A-Za-z0-9_-]{43}\\.[A-Za-z0-9_-]{40,80}',
    'api_export_account accepts password: [^\\x00]{0,1024}',
    'api_export_account sends exportedAt: 20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z',
    'api_export_account sends account',
    'api_export_account sends account.id: [0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}',
    'api_export_account sends account.email: [^\\s<>"@]{1,178}@[^\\s<>"@]{1,178}',
    'api_export_account sends account.role: player|admin',
    'api_export_account sends account.roleChangedAt: 20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z',
    'api_export_account sends account.createdAt: 20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z',
    // The number is how long the list may be.
    'api_export_account sends signUps',
    'api_export_account sends signUps.1000',
    'api_export_account sends signUps.1000.createdAt: 20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z',
    'api_export_account sends waitingEmails',
    'api_export_account sends waitingEmails.1000',
    'api_export_account sends waitingEmails.1000.kind: sign_up|new_password|password_changed',
    'api_export_account sends waitingEmails.1000.lang: en|fr',
    'api_export_account sends waitingEmails.1000.createdAt: 20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z',
    // The player's own attempts in the monthly challenge. "number" lets only numbers pass, in this form.
    'api_export_account sends attempts',
    'api_export_account sends attempts.1000',
    'api_export_account sends attempts.1000.raceOpensAt: 20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z',
    'api_export_account sends attempts.1000.sentAt: 20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z',
    'api_export_account sends attempts.1000.drone: [a-z]{1,20}',
    // What the player sent, and a checksum of it.
    'api_export_account sends attempts.1000.brain: [A-Za-z0-9+/]{1000,60000}={0,2}',
    'api_export_account sends attempts.1000.fingerprint: [0-9a-f]{64}',
    'api_export_account sends attempts.1000.state: waiting|asks|saved|not_saved|could_not_fly|crashed',
    'api_export_account sends attempts.1000.outcome: finished|timeout|destroyed',
    // Only a finish has a time. That of a failed flight would tell how far away a wall is. Gates have only tenths of a second.
    'api_export_account sends attempts.1000.time: number [0-9]{1,3}(?:\\.[0-9]{1,2})?',
    'api_export_account sends attempts.1000.hp: number (?:100|[0-9]{1,2})',
    'api_export_account sends attempts.1000.gates',
    'api_export_account sends attempts.1000.gates.100',
    'api_export_account sends attempts.1000.gates.100.time: number [0-9]{1,3}(?:\\.[0-9])?',
    'api_export_account sends attempts.1000.gates.100.hp: number (?:100|[0-9]{1,2})',
    // Of two failed flights with as many gates, only which one got further. Never the distance, or a share of the way.
    'api_export_account sends attempts.1000.verdict: first|better|equal|worse|further|just_as_far|not_as_far',
    'api_delete_account accepts password: [^\\x00]{0,1024}',
    'api_delete_account sends user',
    'api_delete_account sends csrfToken: [0-9a-f]{1,32}\\.[A-Za-z0-9_-]{43}\\.[A-Za-z0-9_-]{40,80}',
];

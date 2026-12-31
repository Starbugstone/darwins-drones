# The server

Every official attempt at the [monthly challenge](../docs/monthly-championship.md) will run on this server. So far it has a health check, accounts, and a gate that every request and answer passes. It uses Symfony 7.4, PHP 8.3 and MariaDB 10.11.

**It isn't part of the published site.** Preprod serves static files, and no workflow deploys this folder. The game never calls the server, and accounts are off unless a host turns them on.

## Run it

You need Docker with Compose. Run these commands from the repository root.

| Command | Result |
| --- | --- |
| `backend/bin/local up` | Builds and starts the server, then prints its address. Set `SERVER_PORT` to use a port other than 8787. |
| `backend/bin/local confirm EMAIL` | Confirms a sign-up on that server, so that the player can sign in. |
| `backend/bin/local stop` | Stops the containers and keeps the test accounts. |
| `backend/bin/local wipe --yes` | Deletes the containers and every local test account. |
| `backend/bin/local test` | Runs every check against a separate server, then removes it. Pull requests run it too. Add a test file, such as `tests/GateTest.php`, to run only that. |

Only this computer can reach the server, and MariaDB publishes no port. Each checkout has its own containers and database. `up` creates random secrets in `backend/.local.env`, which Git ignores, and turns accounts on. Use made-up email addresses.

## The gate

Two rules make the challenge fair: official attempts run on the server only, and nobody sees the cave until the month ends. [Gate.php](src/Http/Gate.php) enforces both for every route.

- **In:** a request may hold only the fields that [PlayerFields.php](src/Http/PlayerFields.php) lists for its route, and values in the path count too. A flight result is on no list, so the server refuses it with `unexpected_input` before any other code runs. A GET request may not have a body. Any other request must say that it sends JSON, even without a body, and may hold at most 16 KB. The route then reads only what was checked.
- **Out:** an answer may hold only the listed fields, each with a value that fits its pattern. The gate builds a new answer from those fields. If anything else is in the original, the visitor gets `server_error` and the server's log names the route.
- **Past the gate:** [Answer.php](src/Http/Answer.php) makes PHP throw away everything that isn't the gate's answer: printed text, headers, every cookie except the session's, and what is left when a script stops halfway. So a forgotten `var_dump()` shows nothing. Use the log instead. [AnswerTest.php](tests/AnswerTest.php) tries this with PHP inside Apache and with PHP-FPM.

To add a route:

1. List its fields in both parts of `PlayerFields.php`.
2. Check each new or changed field against the two rules at the top of [approved-player-fields.php](tests/approved-player-fields.php), then add it there with its pattern and name it in your pull request.
3. If the route's path holds a value, such as `/api/pilots/{pilot}`, add one that fits to `IN_PATH` in [GateTest.php](tests/GateTest.php).

The tests fail until you do all of this. They also send flight results to every route and try to send a cave out through each one. They can only try a few names and values, so the approved list decides, and the reviewer checks it. Don't loosen a test to add a field.

The gate says which fields may be there, not which ones must. Each route checks that it has what it needs.

Release 6 has to widen the gate before a pilot can enter or a result can leave:

- Numbers and lists can't pass yet. Give each number a range and each list a longest length.
- 16 KB is probably too small for a pilot.

## API

| Request | Body | Answer |
| --- | --- | --- |
| `GET /api/health` | | `{status: "ok"}` if the server can use its database |
| `GET /api/session` | | Who is signed in |
| `POST /api/account` | `{email, password}` | 202 and `{status: "unconfirmed"}`. Signs nobody in. |
| `POST /api/session` | `{email, password}` | Signs in |
| `DELETE /api/session` | | Signs out this browser |

The three session answers are `{user: {id, email} | null, csrfToken}`. Send the latest `csrfToken` as `X-CSRF-Token` with every request except the first two in the table. It changes when someone signs in or out, so an old tab gets `invalid_csrf` and can't act for another player.

`X-Release-Id` names the release that answered. The [deploy controller](../docs/deployment.md#where-the-files-come-from) reads it from the health check.

Every error has the form `{"error": {"code", "message"}}`. Choose what to tell the player from `code`.

| Status | Code |
| --- | --- |
| 400 | `invalid_request`, `unexpected_input` |
| 401, 403 | `invalid_credentials`, `invalid_csrf` |
| 404, 405 | `not_found`, `method_not_allowed` |
| 422 | `invalid_email`, `password_too_short` |
| 429 | `too_many_attempts`. `Retry-After` says how many seconds to wait. |
| 500 | `server_error` |
| 503 | `accounts_disabled`, `unavailable` |

## Accounts

**No answer tells whether an email address has an account.** Keep it that way when you change this part.

- A sign-up waits in its own table until its address is confirmed, and is deleted after a day. The server never looks up the address when someone signs up, so the answer and the time it takes are the same for every address.
- An address can have several sign-ups, because anyone can type someone else's. Each keeps its own password. Confirming one must never let in the person who made another.
- Signing in with an unconfirmed address gives the same answer as a wrong password, and takes as long.

There is no confirmation email yet. For a local test, `bin/local confirm` stands in for it. It uses `app:sign-up:confirm`, which is for tests only.

| Limit | Value |
| --- | --- |
| Password | At least 12 characters |
| Sign-in attempts | 5 a minute for one email address and visitor, 25 a minute for one visitor |
| Sign-ups | 5 an hour for one visitor, 3 an hour for one email address |
| Session | Ends when the browser closes, or 12 hours after its last use |

A visitor is one IPv4 address, or one /64 network of IPv6 addresses.

**An account is either a player or an admin.** Everyone starts as a player. Only a command on the host makes someone an admin, or takes it back. No request can.

```sh
php bin/console app:player:role player@example.test admin
```

[security.yaml](config/packages/security.yaml) lets only admins reach an address below `/api/admin/`. To everybody else, it looks missing. There is no admin route yet.

**Deleting a player, or changing their role or password, ends all their sessions at once.** A session only says who signed in, and the server reads that player again on every request.

These parts are missing, so accounts must stay off on a host: the confirmation email, password reset, account deletion and export.

### Room for the admin section

It comes in a later release. These parts are ready for it:

- **Routes** go below `/api/admin/`, so the role is checked before their code runs.
- **Fields** get a second list, `AdminFields.php`, with its own approved file. An admin may see the cave's shape and positions during the month, so the gate must choose that list for admin routes only. `PlayerFields.php` never gets such a field. The seed and a bot's weights are on neither list.
- **Entries:** an admin can't compete, because an admin can see the cave. Refuse an official attempt from any account whose role isn't player.
- **Blocking** a player needs a new column. Return no role for a blocked player, and refuse the sign-in. The changed role then ends the sessions.

## Set up a new server

[.env.example](.env.example) lists every setting, with what it is and where to find it. It is the only place to look.

1. Copy it to `shared/.env.local` in the site's private folder, beside `releases/`. Preprod and production each need their own copy, database and secret.
2. Run `chmod 600 shared/.env.local`.
3. Replace every value that contains `change-me`. Keep the single quotes, and paste passwords as they are.
4. Leave `ACCOUNTS_ENABLED` at 0.

A release checks the file before it touches the database. If a value is missing or still an example, the release stops, names the setting, and leaves the old one running. The running server checks the file too. Until it's right, every request gets `unavailable`, the health check included. Neither ever repeats a value.

If you add a setting, give it a line in `.env.example` and a safe default in [.env](.env). [SettingsTest.php](tests/SettingsTest.php) compares both files with what the server reads.

### On the host

[public/.htaccess](public/.htaccess) sends only `/api/` to PHP. Apache answers everything else, so the game loads even when PHP or the database is away. The file repeats [the static site's rules](../site/.htaccess), and the tests fail if the two differ.

Errors go to `var/error.log`, outside the public folder. A visitor never sees PHP's own error page, with one exception below. Sessions and the counts of the limits are in `shared/server`, so they outlive a release.

MariaDB can't undo a change to a table. Each migration therefore makes only one, so a failed release leaves nothing half done. The previous release must also work with the changed tables, because a rollback doesn't change them back.

- **The host must not force `display_errors` on.** The server switches it off itself, but `php_admin_value` overrules that. PHP would then show a file path when memory runs out.
- **LiteSpeed isn't tested.** The gate holds with PHP inside Apache, PHP-FPM and CGI. If the host runs LiteSpeed, check it there first.
- **Keep the log private.** It never holds a password, but after a failed connection it names the database user.
- **The server trusts no proxy.** It takes a visitor's address from the connection, so nobody can forge one. If the host passes requests on through a proxy, all visitors would share one address and its limits. Find that out before accounts open. If so, set Symfony's `SYMFONY_TRUSTED_PROXIES` and `SYMFONY_TRUSTED_HEADERS`.
- **A link in an email must not use the request's host name**, which the visitor chooses. Release 5 needs the site's own address as a setting.

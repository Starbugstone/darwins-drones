# The server

Every official attempt at the [monthly challenge](../docs/monthly-championship.md) will run on this server. So far it has only its frame: a health check, and a gate that every request and answer passes. It uses Symfony 7.4, PHP 8.3 and MariaDB 10.11.

**It isn't part of the published site.** Preprod serves static files, and no workflow deploys this folder. The game never calls the server.

## Run it

You need Docker with Compose. Run these commands from the repository root.

| Command | Result |
| --- | --- |
| `backend/bin/local up` | Builds and starts the server, then prints its address. Set `SERVER_PORT` to use a port other than 8787. |
| `backend/bin/local stop` | Stops the containers and keeps the database. |
| `backend/bin/local wipe --yes` | Deletes the containers and the local database. |
| `backend/bin/local test` | Runs every check against a separate server, then removes it. Pull requests run it too. |

Only this computer can reach the server, and MariaDB publishes no port. Each checkout has its own containers and database. `up` creates random secrets in `backend/.local.env`, which Git ignores.

## The gate

Two rules make the challenge fair: official attempts run on the server only, and nobody sees the cave until the month ends. [Gate.php](src/Http/Gate.php) enforces both for every route.

- **In:** a request may hold only the fields that [Fields.php](src/Http/Fields.php) lists for its route. A flight result is on no list, so the server refuses it with `unexpected_input` before any other code runs. A body must be JSON of at most 16 KB.
- **Out:** an answer may hold only the listed fields, each with a value that fits its pattern. The gate builds a new answer from those fields. If anything else is in the original, the visitor gets `server_error` and the server's log names the route.

It also drops cookies and headers that it doesn't know.

To add a route, list its fields in both parts of `Fields.php`. [GateTest.php](tests/GateTest.php) fails until you do. It also sends a flight result to every route and tries to send a cave out through each one. Don't loosen that test to add a field. Check the field against [what may reach the browser](../docs/monthly-championship.md#what-reaches-the-browser) first.

## API

`GET /api/health` answers `{"status": "ok"}` if the server can use its database. `X-Release-Id` names the release that answered. The [deploy controller](../docs/deployment.md#where-the-files-come-from) reads both.

Every error has the form `{"error": {"code", "message"}}`. Choose what to tell the player from `code`.

| Status | Code |
| --- | --- |
| 400 | `invalid_request`, `unexpected_input` |
| 404, 405 | `not_found`, `method_not_allowed` |
| 500, 503 | `server_error`, `unavailable` |

## On a host

[public/.htaccess](public/.htaccess) sends only `/api/` to PHP. Apache answers everything else, so the game loads even when PHP or the database is away. The file repeats [the static site's rules](../site/.htaccess), and the tests fail if the two differ.

Errors go to `var/error.log`, outside the public folder.

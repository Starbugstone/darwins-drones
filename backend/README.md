# The server

Every official attempt at the [monthly challenge](../docs/monthly-championship.md) will run on this server. So far it has a health check, accounts, a [private garage](#private-profiles-and-training-saves), a gate that every request and answer passes, and [the monthly challenge](#the-monthly-challenge) itself, which is closed. It uses Symfony 7.4, PHP 8.3 and MariaDB 10.6 or newer.

**It runs on preprod since 31 December 2026.** With accounts disabled, only the health check answers. The default guest game never calls the server. Each merge that changes this folder [sends the new server to that host](../docs/deployment.md#the-server-beside-the-game). Production has none.

## Run it

You need Docker with Compose. Run these commands from the repository root.

| Command | Result |
| --- | --- |
| `backend/bin/local up` | Builds and starts the server, then prints its address and that of a mailbox. Set `SERVER_PORT` to use a port other than 8787. |
| `backend/bin/local stop` | Stops the containers and keeps the test accounts. |
| `backend/bin/local wipe --yes` | Deletes the containers and every local test account. |
| `backend/bin/local test` | Runs every check against a separate server, then removes it. Pull requests run it too. Add a test file, such as `tests/GateTest.php`, to run only that. |

Only this computer can reach the server, and MariaDB publishes no port. Each checkout has its own containers and database. `up` creates random secrets in `backend/.local.env`, which Git ignores, and turns accounts on. Every email that this server sends ends up in the mailbox within a few seconds, whatever its address is, and none leaves this computer. Use made-up addresses all the same.

A local database from before the end of 2026 doesn't say which site it belongs to, so `up` stops at it. Run `backend/bin/local wipe --yes` once, then start again.

## The gate

Two rules make the challenge fair: official attempts run on the server only, and no player sees the cave until the month ends. [Gate.php](src/Http/Gate.php) enforces both for every route.

- **In:** a request may hold only the fields that [PlayerFields.php](src/Http/PlayerFields.php) lists for its route, and values in the path count too. A flight result is on no list, so the server refuses it with `unexpected_input` before any other code runs. A GET request may not have a body. Any other request must say that it sends JSON, even without a body, and may hold at most 16 KB. Two requests can be larger. A [challenge entry](#the-three-requests) can hold 40 KiB for one brain and [part of a private save](#private-profiles-and-training-saves) can hold 513 KiB. The route then reads only what was checked.
- **Out:** an answer may hold only the listed fields, each with a value that fits its pattern. The gate builds a new answer from those fields. If anything else is in the original, the visitor gets `server_error` and the server's log names the route.
- **Past the gate:** [Answer.php](src/Http/Answer.php) makes PHP throw away everything that isn't the gate's answer: printed text, headers, every cookie except the session's, and what is left when a script stops halfway. So a forgotten `var_dump()` shows nothing. Use the log instead. [AnswerTest.php](tests/AnswerTest.php) tries this with PHP inside Apache and with PHP-FPM.

To add a route:

1. List its fields in both parts of `PlayerFields.php`.
2. Check each new or changed field against the two rules at the top of [approved-player-fields.php](tests/approved-player-fields.php), then add it there with its pattern and name it in your pull request.
3. If the route's path holds a value, such as `/api/pilots/{pilot}`, add one that fits to `IN_PATH` in [GateTest.php](tests/GateTest.php).

The tests fail until you do all of this. They also send flight results to every route and try to send a cave out through each one. They can only try a few names and values, so the approved list decides, and the reviewer checks it. Don't loosen a test to add a field.

The gate says which fields may be there, not which ones must. Each route checks that it has what it needs.

**A number passes only in the form that its list gives**, such as `number [0-9]{1,3}(?:\.[0-9])?` for the time at a gate. So a finer time can't leave by mistake. A list says how long it may be.

## API

| Request | Body | Answer |
| --- | --- | --- |
| `GET /api/health` | | `{status: "ok"}` if the server can use its database |
| `GET /api/session` | | Who is signed in |
| `POST /api/account` | `{email, password, lang}` | 202 and `{status: "unconfirmed"}`. Sends an email and signs nobody in. `lang` is `en` or `fr`. |
| `POST /api/account/confirmation` | `{token, password, remember?}` | Confirms the address and signs in |
| `POST /api/password-reset` | `{email, lang}` | 202 and `{status: "requested"}`. Sends a link if the address has an account. |
| `PUT /api/password-reset` | `{token, password, lang}` | `{status: "changed"}`. Signs the player out everywhere, and nobody in. `lang` is for the email that says so. |
| `PUT /api/account/password` | `{currentPassword, newPassword, lang}` | Changes the password of the signed-in player, and signs out every other browser |
| `POST /api/account/export` | `{password}` | [Everything that the server keeps](#a-players-own-data) about the signed-in player |
| `POST /api/account/deletion` | `{password}` | Deletes the signed-in player at once and for good, and signs out |
| `POST /api/session` | `{email, password, remember?}` | Signs in |
| `DELETE /api/session` | | Signs out this browser |
| `GET /api/garage` | | [Private nickname and five garage slots](#private-profiles-and-training-saves) |
| `PUT /api/profile` | `{nickname, previous}` | Sets or changes the private nickname and returns the garage |
| `DELETE /api/profile` | `{previous}` | Removes the nickname without touching bots and returns the garage |
| `POST /api/garage/upload` | `{slot, revision, name, size, sha256}` | Starts a new save or replacement and returns `{upload}` |
| `PUT /api/garage/upload` | `{upload, index, data}` | Appends one part and returns `{status: "received"}` |
| `POST /api/garage/commit` | `{upload}` | Checks the whole save, publishes it to its owner and returns the garage |
| `GET /api/garage/chunk?revision=…&index=…` | | `{data}` for one part of a complete save |
| `DELETE /api/garage` | `{slot, revision}` | Releases one slot and returns the garage |
| `GET /api/challenge` | | [What the signed-in player sees](#the-three-requests) of the monthly challenge |
| `POST /api/challenge/attempts` | `{brain, brainKind, drone}` | Sends a bot, then the same as above. `brain` is Base64, and `drone` can only be `pip` so far. |
| `POST /api/challenge/choice` | `{attempt, keep}` | Keeps the `new` run or the `saved` one, then the same as above. `attempt` is the ID of the new one. |

Whenever someone signs in or out, after a changed password or a deletion, and for `GET /api/session`, the answer is `{user: {id, email} | null, csrfToken}`. After signing out, `user` is always null. Send the latest `csrfToken` as `X-CSRF-Token` with every request except the first two in the table. It changes at each of these, so an old tab gets `invalid_csrf` and can't act for another player.

`X-Release-Id` names the release that answered. The [deploy controller](../docs/deployment.md#where-the-files-come-from) reads it from the health check.

Every error has the form `{"error": {"code", "message"}}`. Choose what to tell the player from `code`.

| Status | Code |
| --- | --- |
| 400 | `invalid_request`, `unexpected_input` |
| 401 | `invalid_credentials`. `not_signed_in`: only a signed-in player can do this. |
| 403 | `invalid_csrf`, also for a request from another site. `wrong_password`. `admins_cannot_enter`, also for someone who was an admin during this race. |
| 404, 405 | `not_found`, `method_not_allowed` |
| 409 | `save_conflict` if another device made a change or an upload expired, `storage_full` above 100 MB. `last_admin`: the only admin account can't be deleted. `no_race`, `other_brain_kind`, `same_bot`, `still_flying`, `answer_first`, `no_tries_left`: [why a bot can't enter](#the-monthly-challenge). None of them costs a try. `nothing_to_choose` |
| 410 | `link_expired`: the link was already used, is too old or isn't complete. For a new password, also if the password has changed since. |
| 422 | `invalid_email`, `password_too_short` |
| 429 | `too_many_attempts`. `Retry-After` says how many seconds to wait. |
| 500 | `server_error` |
| 503 | `accounts_disabled`. `challenge_closed`. `unavailable`: the server or its database is away for a moment. Whoever was signed in stays signed in. While only the database is away, signing out still works, although it gets this answer too. |

## Accounts

**No answer tells whether an email address has an account.** Keep it that way when you change this part.

- A sign-up waits in its own table until its address is confirmed. After a day it can't be confirmed anymore, and `app:work` deletes it. The server never looks up the address when someone signs up, so the answer and the time it takes are the same for every address.
- After too many sign-ups for one address, the answer stays the same, but the server keeps none. An error would tell that somebody has just tried that address. `pip+1@example.com` counts as `pip@example.com`, because both reach the same mailbox. At Gmail, dots don't count either.
- An address can have several sign-ups, because anyone can type someone else's. Each keeps its own password. Confirming one must never let in the person who made another. So a link works only with the password of its own sign-up. Otherwise a stranger could sign up with someone's address, and the owner's click in the email would open the account with the stranger's password.
- Signing in with an unconfirmed address gives the same answer as a wrong password, and takes as long.

| Limit | Value |
| --- | --- |
| Password | At least 12 characters |
| Sign-in attempts | 5 a minute for one email address and visitor, 25 a minute for one visitor |
| Sign-ups | 5 an hour for one visitor. For one mailbox, 3 an hour and 10 a day are kept. |
| Requests for a new password | 5 an hour for one visitor. Changing the password while signed in counts too, because it also sends an email. For one address, 3 an hour and 10 a day are kept. |
| A signed-in player's own password | 5 tries a minute for one player, in all browsers together |
| Links | 25 tries a minute for one visitor, 5 passwords a minute for one link that confirms an address |
| Emails | `EMAILS_PER_HOUR` for the whole site, 50 if it isn't set. Sign-ups can use four fifths of them. It isn't strict: at 50, almost 80 can leave within some hours. So set at most half of what the host allows. |
| Profile and garage | 640 requests a minute per player, across devices. A full garage takes about 255 requests in each direction. |
| Session | Normally a browser session with a 12-hour idle limit. A boolean `remember: true` on sign-in or email confirmation sets both the cookie and the server deadline to 30 days from login. Returning does not extend it. One visitor can start 300 an hour, because each is a file. |

A visitor is one IPv4 address, or one /64 network of IPv6 addresses. The counts go on after a new release.

**A limit that can't count refuses.** Symfony alone would say nothing and let everyone try without end. [LimitCounts.php](src/Http/LimitCounts.php) stops that for every limit, also for one that is added later. A request then gets `server_error`, whatever the address, and no email leaves. The log and `app:check` say why. Whoever is signed in stays signed in.

**Everyone starts as a player, and an admin is a player with more rights.** Only a command on the host makes someone an admin, or takes it back. No request can.

```sh
php bin/console app:player:role player@example.test admin
```

[security.yaml](config/packages/security.yaml) lets only admins reach an address below `/api/admin/`. Everybody else gets `not_found`, as for an address that doesn't exist. That doesn't hide the route, because a missing token or a wrong method still gets its own error. There is no admin route yet.

**Deleting a player, or changing their role or password, ends all their sessions at once.** A session only says who signed in, and the server reads that player again on every request.

For a [private preprod trial](../docs/opening-accounts.md#test-with-one-mailbox), set `ACCOUNT_TEST_EMAIL` to one exact registration address. Other sign-ups get the same reply but no confirmation mail. Removing the restriction while accounts are enabled opens registration to everyone. Keep public registration closed until the owner approves the [privacy text](../docs/privacy-draft.md) and completes [Before accounts open](../docs/opening-accounts.md). The server checks `ACCOUNTS_ENABLED` even for direct requests. Preprod includes the account build.

### Private profiles and training saves

Only the signed-in player can read or change their profile and garage. Send the session token even for reads. All the requests above use the player from that session. An account begins with an empty garage and no nickname. The player's guest bot stays separate in their browser. [Garage.php](src/Account/Garage.php) keeps private training data independent of the challenge. A save grants no rewards and makes no entry.

`GET /api/garage` returns `{nickname, bots}`. The nickname is null until set. The list includes occupied slots only, ordered from 1 to 5. Each bot has `{slot, name, revision, size, sha256, updatedAt}`. The time is in UTC. The server prefixes each name and nickname in replies with `@`, and gives the size in bytes as text such as `123 B`. Remove one prefix or suffix when reading it. Requests take a numeric size and the name itself, 1 to 24 Unicode characters without control characters or outer spaces. To set a nickname send the old one in `previous`, or an empty string the first time.

1. For a new bot send an empty `revision`. For a replacement send the exact revision the player opened. Give the byte count and lowercase SHA-256 digest of the complete file, including its metadata and every pilot. All five saves together can take 100,000,000 bytes. Reserve room on disk for an additional unfinished replacement per player.
2. Use the returned `upload` to send consecutive parts numbered from zero. Each holds 393,216 bytes before Base64 encoding, except the last which may be shorter. Send plain standard Base64 in `data`. Starting another upload cancels the previous unfinished one. Each upload expires after one hour. The next job removes expired parts.
3. Commit once. The server checks the bytes and their order against the digest before replacing the slot in a transaction. The upload ID becomes the new revision. A failed transfer leaves the previous bot intact. If a reply is lost, read the garage again to see which revision it holds.
4. To resume, fetch the parts by revision and index. Each answer gives a data URL starting with `data:application/octet-stream;base64,`. Verify the size and digest before opening the file. A missing part or a stale revision calls for a fresh read of the garage. Never apply a stale edit to the new revision automatically.
5. Ask before releasing a slot. Send its current revision to delete the save and any replacement in progress. That slot can take another bot immediately. Previous competition results stay as they were.

[GarageTest.php](tests/GarageTest.php) exercises both devices, interrupted and concurrent writes, the five slots, expiry, quota and a 55 MB round trip. Before opening on a host, check the request limit, upload time, database capacity and backups there too.

### A forgotten password

**The answer is the same for every address**, as for a sign-up. The request only adds an email to the table. `app:work` looks up the address, and deletes the request within about a minute if it has no account.

**The arrival of a stranger's own emails can still give a hint.** The stranger asks for a link for themselves, three times for someone else, then for themselves again. If the other address has an account, three more emails leave in between, so the stranger's two arrive further apart. It isn't silent, because the owner of that address gets those three emails.

**Nothing in the database can open an account.** No table holds the link. Its token has the player's ID and the time of the request, signed with `APP_SECRET` together with the present address and password. So it ends after an hour, and as soon as one of the two changes. That is also why it works only once, and why a new password ends every other link.

- **After the change, the player gets a second email.** It says what to do if it was somebody else. The same email leaves if a signed-in player changes the password.
- **Sign-ups can't use up a player's tries, or keep these emails waiting.** They have counts of their own, leave first, and can use the last fifth of an hour's emails.
- **Only the exact address counts, unlike for sign-ups.** Nothing is sent to `pip+1@example.com` unless it has an account. If it counted as `pip@example.com`, a stranger could use up that player's tries, and no email would arrive.
- **A stranger who knows the address can still use up its ten requests a day.** Its owner gets those ten links, but no other one until the next day. Without that limit, the stranger could fill the mailbox instead.

### A player's own data

Signed-in players can change their password, read everything that the server keeps about them, and delete it. **Each of these asks for the password again**, because someone else may be sitting at the computer. [OwnData.php](src/Account/OwnData.php) reads and deletes.

**A new password signs out every other browser.** This one gets a new session, in case someone has a copy of its cookie. **So the page has to block its button until the answer is there.** A second press would still send the old cookie. Its answer is `invalid_csrf`, and it can delete the new cookie in the browser. The player would see an error and be signed out, although the password has changed.

**The export is one JSON file.** The password-protected response includes the nickname and garage list. The page downloads and checks each listed revision separately, then includes its full archive as Base64 in the file. If a save changes in the meantime, request a new export. It leaves out the password's hash, which could only help someone to guess the password, and what the server notes for itself, such as how often it tried an email.

**A deletion is at once and can't be undone.** The page has to say so first. No email follows. The address is free again, and a new account with it gets another ID. The private profile and every account save go too. A separate local guest bot stays.

**The only admin can't be deleted.** Only a command on the host makes an admin, so nobody could look after the players anymore. The answer is `last_admin`. Make someone else an admin first, or take the role back with `app:player:role`. If two admins go at the same moment, the second one stays. An admin page that deletes players has to use the same method.

**The owner can read and delete for someone who can't sign in, or while accounts are closed**, with `php bin/console app:player:data` in the release's folder. It shows the export without the brains, which nobody can read, and deletes the account only if the owner then types `delete` and the address. It asks for the address, because the Terminal keeps the words of a command in its history. It also shows a number that belongs to this account. The owner sends it to the account's address and asks for it back, because a stranger can write in the player's name. [The owner's list](../docs/opening-accounts.md#answer-someone-who-cant-do-it-alone) has the steps. [AddressListener.php](src/Command/AddressListener.php) keeps the address out of the log if a command about a player fails or is misspelled.

| Where the server keeps something about a player | What it holds | After the deletion |
| --- | --- | --- |
| Table `player` | ID, address, password hash, role, when the account began, and when the role last changed | Gone at once |
| Table `player_profile` | Optional private nickname | Gone at once |
| Tables `garage_save` and `garage_chunk` | Names, slots, revisions, sizes, digests, timestamps and the full training files. Unfinished uploads expire after one hour. | Gone at once, including unfinished parts |
| Table `sign_up` | Address, password hash and time of each sign-up that waits for this address, whoever made it | Gone at once |
| Table `waiting_email` | Address, language, kind and times of each email that hasn't left yet | Gone at once. One that is leaving at that moment still arrives. |
| Table `attempt` | Each entry in a monthly race: the brain with its drone and a fingerprint of both, the time, the result, and the recording of the flight. [Most of it goes earlier.](#what-stays-and-for-how-long) | Gone at once |
| Session files | The ID, role and times of the account, and a short checksum of the password hash. No address. | Every browser is signed out at once. A file can stay for about 13 hours. Its ID then leads to nobody. |
| Counts of the limits | How often an address, a player or a visitor did something. The names are scrambled with `APP_SECRET`. | Gone after about two days |
| Table `tries_of_a_day` | How many tries of the monthly challenge a mailbox has used on one day. The mailbox is scrambled with `APP_SECRET`. | Gone at the end of the next day. [It has to stay that long.](#the-tries-of-a-day) |
| Locks of the limits | Nothing. [Everyone shares a hundred empty files](src/Http/LimitLocks.php), so none is about a player. | They stay |

**Some places are out of the server's reach.** [The text about privacy](../docs/privacy-draft.md) names them, and [the owner asks the host](../docs/opening-accounts.md#2-ask-the-host) how long it keeps each:

- **Backups of the host** hold the database and the session files as they were on that day.
- **The host's own logs** can name the address of each email that left, and the network address of each visitor.
- **The mailbox of `MAIL_FROM`** gets the emails that come back. They name the address, so its owner has to empty it by hand.

**A restored backup brings deleted players back**, and the server can't know who they were. Whoever restores one has to tell the players, so that they can delete their account again.

**[OwnDataTest.php](tests/OwnDataTest.php) fails for every new table and column** until the export and the deletion cover it, or until the test says why the export leaves it out. Two lists there name every column: one says where the export shows it, the other why it doesn't. The test also gives one player a value in each column, deletes that player, then searches every column and every file for the ID and the address. A new table that points to `player` can go by itself, with `ON DELETE CASCADE`. Whoever changes what the table above says also changes the text about privacy.

### Emails

**A request only adds an email to the table `waiting_email`. `app:work` sends it.** So a slow mail server holds up no visitor, and the time an answer takes doesn't tell whether an address has an account. While accounts are closed, the command only deletes [what is too old](#the-job). If something is wrong, it prints one line without an address, a link or a password, whatever the mail server said. `bin/local up` runs it every five seconds. On a host, [the control files](../docs/deployment.md#the-servers-job) start it every minute.

[Letters.php](src/Email/Letters.php) holds every text, in English and French. They are plain text with one link.

- **The link leads to `#/confirm/TOKEN` or `#/new-password/TOKEN` in the game.** The first token holds the ID of the sign-up, signed with `APP_SECRET`, so nobody can read a working link in the database. It works once, for a day. The second is [described above](#a-forgotten-password). Opening it changes nothing by itself, because mail scanners open links too.
- **If the address already has an account, its email says so instead.** The sign-up then goes, because nobody could confirm it. It also says that the player can choose a new password in the game. The page can't tell the difference, only the mailbox can.
- **The site's own address comes from the name of its folder**, as in [target.php](../scripts/o2switch/target.php). Never take the host name of a request, because its sender chooses it. Any other place needs `SITE_URL`.
- **The last fifth of an hour's emails is for players who have an account**, such as for a new password. Otherwise false sign-ups could keep them out.
- **A stranger can use up the ten emails for sign-ups that a mailbox gets in a day.** Its owner then can't sign up until the next day. Without that limit, the stranger could fill the mailbox instead. Links for a new password have [a count of their own](#a-forgotten-password), also ten a day, and each new password sends one more email.
- **About eight visitors can use up an hour's emails for sign-ups.** New players then wait for theirs until the next hour. The addresses often needn't even work, because many mail servers take an email first and send it back later.
- **About five visitors with nine accounts between them can use up all 50 emails of an hour**, the players' fifth too. Each request can send a link, and then the email about the change. A player who asks in that hour may get no link, and has to ask again. All of a visitor's requests already count together, whatever the address. Keeping a share for players who had no email that day would only cost the strangers a few more accounts. A higher `EMAILS_PER_HOUR` helps, if the host allows it.

No failure repeats an email without end:

| What happened | What the server does |
| --- | --- |
| It can't connect, or the mail server refuses the sign-in or `MAIL_FROM` | Every email waits, and keeps its place. One that is too old still goes: a link for a new password after an hour, the email about a changed password after a day, and a sign-up with its email after a day. |
| The mail server refuses this email, or the connection breaks before it has all of it. So the email hasn't arrived. | It tries again after 1, 5, 30 and 120 minutes, then every two hours. It goes at the same age as above. |
| It refuses five recipients in a row, or the connection breaks | The others keep their place until the next run, a minute later. This ends only the turn of the players or that of the sign-ups, never both. |
| It gives no answer for ten seconds, or for a minute at the end of an email | The connection counts as broken. No run starts an email after 30 seconds, so after a whole minute the sign-ups wait for the next run. |
| The connection or the command stops at the end of the email, so it may have arrived | It sends the email once more, after ten minutes at the earliest. Never a third time. The `Message-ID` stays the same, so a mailbox can tell. |

**A refusal never deletes an email, whatever its number.** It can mean that the address is wrong, but also that the host has stopped the whole mail account. Nobody would get the lost emails back.

**A few false sign-ups can't stop the others.** Players come before sign-ups. In each group, an email that was refused comes after all that weren't, and among equals the one that has waited longest comes first. So each false address takes one of the five places in a run once, before anyone who signed up after it. Many mail servers look at the sender only once they know a recipient. If one refuses an email, the server therefore asks it about `MAIL_FROM` too. If it refuses that as well and has taken nothing in this run, the email waits for ten minutes and keeps its place.

The server notes each try before it sends, so this also holds if the computer is switched off in between. Only an email that has arrived, or may have, counts for `EMAILS_PER_HOUR`. Otherwise two visitors could stop every sign-up with addresses that don't exist.

### The job

`app:work` runs every minute, one run at a time. This is what it does, in this order:

1. It notes that it runs, in `shared/server/job`. `app:check` reads that note and says whether the job runs. If the note can't be written, the disk may be full. The limits couldn't count then, so no email leaves. It's the same if only the counts can't be written.
2. It deletes expired garage uploads, sign-ups older than a day and emails about passwords that are no longer of use. It saves the better run of whoever hasn't answered when a race ends, and deletes [old attempts](#what-stays-and-for-how-long). Once an hour, it also deletes the counts and sessions that have ended, and files that a stopped run has left behind. All of these are about players or visitors, so they go while accounts are closed too.
3. If accounts are open, it sends the emails.
4. If the challenge is open too, it [flies the bots that wait](#how-a-bot-flies). Each start comes within 35 seconds of the job's own, so the emails of the next minute aren't late.

No answer of the database may take longer than ten seconds. The host stops a run after 110 seconds, so two runs never have the same email. Each line for the log goes out at once, because the host can stop a run at any moment. `app:check` also warns about emails that wait for more than an hour, and about links for a new password after 15 minutes, because they go after an hour.

An earlier release leaves emails of a kind that it doesn't know. After a rollback to one from before the links for a new password, `app:check` can warn about them although `logs/job.log` says nothing. Nothing is wrong then, and the newer release sends or deletes them.

**The control files look for `src/Command/WorkCommand.php` in the release that is online.** Don't move or rename it. A release without this file has no job.

### The pages behind the links

The account build handles both links. **Both pages have to remove the token from the address at once**, before they load or ask for anything. Otherwise the link stays in the browser's history. Keep the token in memory only.

The page that confirms an address, `#/confirm/TOKEN`:

1. Ask for the password that the player chose for this sign-up. Say so, because someone who signed up twice has two.
2. Get the session first, for its `csrfToken`, then send the token and the password together. The player is then signed in. Whoever was signed in before in this browser is signed out.
3. Tell these answers apart. After `wrong_password`, ask again. After `link_expired`, offer to sign in or to sign up again. After `too_many_attempts`, say how long to wait.

The page for a new password, `#/new-password/TOKEN`:

1. Ask for a new password of at least 12 characters. The page can't say whose it is, because it never learns the address.
2. Get the session first, for its `csrfToken`, then send the token, the password and the language together.
3. After `changed`, say that the player is now signed out everywhere, and offer to sign in. Get the session again before that, because this browser may have been signed in too.
4. Tell these answers apart. After `password_too_short`, ask again. The link still works. After `link_expired`, offer to ask for another link. After `too_many_attempts`, say how long to wait.

After a sign-up, the game can only say that an email is on its way. After a request for a new password, it can only say that one is on its way if the address has an account. It never knows more, and must not guess.

### Room for the admin section

It comes in a later release. These parts are ready for it:

- **Routes** go below `/api/admin/`, so the role is checked before their code runs.
- **Fields** get a second list, `AdminFields.php`, with its own approved file. An admin may see the cave's shape and positions during the month, so the gate may choose that list only if the path is below `/api/admin/`, as for the role check, and the account is an admin. The route's name isn't enough. Outside that path, an admin gets a player's answers. `PlayerFields.php` never gets such a field. The seed and a bot's weights are on neither list, and a test should prove it.
- **Entries:** [Attempts.php](src/Challenge/Attempts.php) refuses every official attempt from an admin, who can see the cave, and from an account whose role changed during that race. `player.role_changed_at` holds the last change. The board also has to leave out a run that was saved before its player became an admin.
- **`ADMIN_CAN_COMPETE=1` lets an admin compete**, so that the owner can test the challenge on preprod with one account. It's 0 if it's missing. With 1, both refusals above are lifted, also in the month in which the account became an admin's. The attempts work and rank like any player's. No request can change it. `app:check` says when it's on, and warns about it on production.
- **Blocking** a player needs a new column. Return no role for a blocked player, and refuse the sign-in. The changed role then ends the sessions.

## The monthly challenge

**Closed.** The server has the [rules for entries](../docs/monthly-championship.md) and three requests for players, and its job can fly a bot. But the game sends none of these requests, no race exists, and nothing makes a cave yet. `CHALLENGE_ENABLED` is 0 if it's missing. Then all three answer `challenge_closed`. With 1, a race also needs open accounts.

Normal requires a trusted history of card training. Public submissions supply only the brain and cannot select a division. The server counts those as Advanced, as it does historical attempts. Both divisions share the daily limit and duplicate checks. Replacement and standings are separate. The challenge remains closed.

[Attempts.php](src/Challenge/Attempts.php) holds every rule about entries, and [Result.php](src/Challenge/Result.php) the order of two flights.

1. **`enter()` takes a brain, or says why not.** The reasons are, in this order: no race is open, the account has just been deleted, the player is or was an admin during this race (unless `ADMIN_CAN_COMPETE` is 1), the brain is of a kind that this race doesn't know, it has flown before, another one still flies, a question is open, or [the five tries of the day](#the-tries-of-a-day) are used. A refused brain costs no try.
2. **`record()` takes the result.** It compares the flight with the saved run, and keeps the word that the player will read. A better run becomes a question. The same result twice changes nothing, so a job that was stopped can simply try again. Without a result, `couldNotFly()` or `crashed()` ends the attempt. See [below](#how-a-bot-flies).
3. **`answer()` saves the new run or keeps the old one.** Once the race is over, it changes nothing. The job then saves the better run.

**Each change locks the player's row first.** So two requests at the same moment can't both be the fifth try, and nobody gets two saved runs in one division. Do the same for every new change to `attempt`. Only `removeOld()` doesn't need it. It deletes single attempts of a race that ended a month ago, and nobody can answer for those anymore. It leaves open questions alone until `answerForTheAbsent()` has settled them.

**One run of the job settles at most 1,000 questions and deletes at most 1,000 attempts.** The rest waits for the next minute, because the emails leave only after that.

### The three requests

[ChallengeController.php](src/Controller/ChallengeController.php) has them. Each one answers with the whole view, so the page never has to put it together. **None of them takes a result.** A time, HP or a gate gets `unexpected_input`.

| Field of the view | What it holds |
| --- | --- |
| `race` | The race that is open now, or null |
| `lastRace` | The one that ended last, or null. Both are there, because a new race opens while the last bots of the old one still fly. |
| `triesLeft` | How many [tries](#the-tries-of-a-day) the player has today, or null if no race is open |

Each race has its `state`, `opensAt`, `closesAt`, the `brainKind` that it takes, and the player's `latest` attempt and `saved` run for that attempt’s division. Each attempt includes `division`. The `normal` and `advanced` lists each show up to ten saved runs with place, drone, time, gate count and HP. Until the race is over, failed runs on the same gate share a place and their ordering ignores distance. The state is `open`, `last_flights` or `over`. **Only after `over` is a place in it final.** An attempt has its state and, once it has flown, the outcome, the HP, the gates and the word for the comparison. A finish also has its time.

- **`POST /api/challenge/choice` has one error for everything:** `nothing_to_choose`. So nobody learns anything about the attempt of someone else. If the answer was already given in another tab, look again.
- **A player can send and choose ten times a minute,** both together, and look sixty times.
- **Only the engine decides whether a brain can fly.** The gate just checks that it's Base64 and has a possible length.

**What the page has to get right:**

- **Ask which run to keep only for `race`, never for `lastRace`.** Once a race is over, nobody can answer anymore. An attempt there can still say `asks` for a minute or two, until the job has saved the better run.
- **The state `asks` also comes for the first run,** when `saved` is null. There is nothing to compare then, so the page needs other words, such as "Save this run?"
- **Tell an admin from the start that they can't enter.** No field says so yet, and the server only answers `admins_cannot_enter` once the bot is sent. The field comes with the page.
- **After `same_bot`, don't say that the bot has flown.** The engine may have refused it.

**A result shows only from a full minute on,** whether it's a run, a refusal or a crash. Otherwise someone could ask again and again, and measure how long a bot flew. The job picks that minute before the flight begins: the first one that is at least 25 seconds away, because the longest turn takes less. So a longer flight never shows later. Until then, the attempt looks as if it still flew, in five places:

| Where | What it would give away |
| --- | --- |
| The view | The result |
| `race.state` and `lastRace.state` | `over` comes as soon as the last bot has flown. |
| `triesLeft`, also for another account of the same mailbox | It goes up again if the engine refuses a brain. |
| Sending the next bot, and choosing | Both work as soon as the flight is over. |
| [The export](#a-players-own-data) | The state and the result |

[State::seen()](src/Challenge/State.php) decides it for all of them. A new place that reads `attempt.state` has to ask it too. **Never show a place in the queue or a waiting time.** Both would count the seconds of each flight.

### The tries of a day

[Tries.php](src/Challenge/Tries.php) counts them, from midnight to midnight UTC.

- **They count for the mailbox, not for the account.** Otherwise someone could delete the account and sign up again, or sign up as `pip+1@example.com`, for five more tries each time. So two people who share a mailbox also share its five tries, and the page has to say so: "Five tries a day for each email address. `pip+1@example.com` counts as `pip@example.com`." This holds for the count only. Signing in never treats the two addresses as one.
- **A try is used in the same step that keeps the attempt.** So two accounts of one mailbox can't both send the fifth.
- **If the engine refuses a brain, its try comes back.** After five such brains on one day, the mailbox can send nothing more until the next. The game never sends one. Without a limit, someone could fill the queue and their own data with them.
- **The table `tries_of_a_day` names nobody.** Its key is the race, the day and the mailbox, scrambled together with `APP_SECRET`. The row stays when the account goes. The job deletes it at the end of the next day.

### How a bot flies

[Flights.php](src/Challenge/Flights.php) chooses who is next and what the end of a flight means. [Engine.php](src/Challenge/Engine.php) starts Node, and [fly.mjs](bin/fly.mjs) flies one bot there and ends. So each bot has a Node of its own, and only one is in the air at any time.

**There are three ways to have no result, and they stay apart up to the database:**

| What happens | How the server knows | What it keeps |
| --- | --- | --- |
| **The host is to blame.** Node, a limit, the engine or the cave can't be used. | Node never says that it's ready. | Nothing changes. The race's bots wait for the next minute, and the log says why. |
| **The engine refuses the brain.** | Node says so before the first step, and only the brain decides it. | `could_not_fly`, which costs no try |
| **A crash.** The flight breaks off, or needs too much time or memory. | Node was ready, and then no result came. | The start stays counted. After three, `crashed`, which costs the try. |

- **A crash counts only if a harmless brain then gets through the same cave.** Otherwise the host is to blame. That brain is all zeros. It flies at most once for each race in a run of the job.
- **A start counts before it happens.** So a bot that takes the whole job down with it can't do that forever.
- **Every flight of a race takes the same number of full seconds,** whatever its end is. The next one starts only then. `race.flight_seconds` has the number, and one is the default. A flight really needs about 0.2 seconds. Without the pause, a second account could measure how long the flight before its own took, and work out how far away a wall is. The [full minute](#the-three-requests) alone doesn't hide that.

**The queue.** Whoever has waited longest flies first. A bot that broke off gets its next turn in a later minute, after all that haven't flown yet. One run of the job has 30 seconds of flights, or less if the emails need more than five. So 30 bots fly each minute, or 15 or 10 if the race gives each flight two or three seconds. The rest keep their place. If the next one doesn't fit anymore, nobody overtakes it, so the order alone decides who flies when. Nobody can fill the queue, because a player has at most one bot in it:

| 200 players in the last hour of a race | Time |
| --- | --- |
| All send a bot at the same moment | Under 8 minutes until the last one has its result |
| All use their five tries | 34 minutes of flights, spread over the hour |
| All send one in the last minute | The results are complete about 8 minutes after the end |
| 20 of the 200 send a bot that never ends, before all others | Those 20 take 11 seconds each, so the queue takes about 14 minutes instead of 8. Their second and third starts come after everyone else. |

`app:check` warns about bots that wait for more than an hour.

**The limits.** `prlimit` sets them and then becomes Node. If the host doesn't allow one, nothing starts. All of them are the system's own, so they also hold if something kills PHP during a flight.

| | Limit | A flight needs |
| --- | --- | --- |
| Computing time | 10 seconds | 0.2 seconds |
| Time by the clock | 10 seconds. PHP ends the flight then. If PHP is gone, `timeout` does it one second later. | 0.2 seconds |
| Memory for data | 1 GB. Node reserves 600 MB of that at its start and hardly uses them. Before Linux 4.7, this limit leaves out most of what Node takes. | 60 MB in all |
| Memory for JavaScript and for the engine | 64 MB each | |
| Bytes that Node may write into a file | None | None |
| Crash reports | One byte to suppress reports. If the host caps this at zero, the worker filters reports instead. | |

**When the server inherits a hard core limit of zero**, the worker keeps it. Before starting Node it sets its own `/proc/self/coredump_filter` to zero and reads it back. If either step fails, nothing flies. This excludes ordinary memory such as the heap and stack from a [Linux core dump](https://man7.org/linux/man-pages/man5/core.5.html). A crash handler can still receive details such as register values and process information. The worker uses the same rule on every site. No change to the host or to `.env.local` is needed.

**What Node can reach.** It inherits no lock, no connection and no open file, only the pipes. PHP closes its connection to the database before each flight anyway, because the database could hang up meanwhile and lose the result. `--permission` lets Node open only `fly.mjs` and the folder of the race. So it can't read the settings, make or empty a file, or start a program. That's a cheap second layer, in case that a brain ever gets the engine to do something else. **It doesn't cover the network,** and Node can still end other programs of this account.

**The cave** is in `shared/challenge/RACE/cave.json`, beside the engine that the race began with. `RACE` is the ID in the table `race`. So neither a release nor a rollback changes a running race. The folder needs the mode 700, or nothing flies.

- PHP never reads the cave, and the folder isn't among Node's arguments. Node gets no setting either.
- The brain and the flight go through pipes, so there are no temporary files.
- What Node says about an error is thrown away. The log has the server's own sentences, with the ID of the attempt or the race.

**Try it.** `app:check` flies the engine's three practice flights, which hold no secret, and compares their digest with the one from CI. If they're the same, this computer calculates exactly like the game. It warns if they take more than half a second together. Most of that is Node's start, so an official flight takes about as long. While the challenge is closed, only this command starts Node. The local server from `bin/local up` has no engine, so it says that it came without one. The tests use [a pretend engine](tests/engine/dd_web.mjs), in which a brain says what happens.

### What the server knows and the player doesn't

| Column of `attempt` | Why it stays here |
| --- | --- |
| `reached` | How far a failed flight got after its last gate, along the way through the cave. A player who learns it can measure the cave. They only hear [further, not as far or just as far](../docs/monthly-championship.md#two-failed-flights). |
| `ms`, `gates` | The exact times. The player gets tenths of a second for a gate, and hundredths for the finish. |
| `recording` | The whole flight, so also the cave |
| `starts` | How often the flight has begun. It only says something about the server. |

- **`reached` is a whole number,** in ten-thousandths of a unit. The engine calculates with fractions, and PHP and the database can each write one with another last digit. The same distance would then look further. The engine rounds once, and everything after that is exact.
- **The server doesn't keep when a failed flight ended.** Somebody could send a brain that flies straight on, and measure from that time how far away the wall is.
- **A race's cave is never in the database.** It's [a file on the host](#how-a-bot-flies).

### What stays, and for how long

| | Brain and recording | Result and fingerprint |
| --- | --- | --- |
| A question is open | Stay. When the race ends, the better run is saved. | Stay |
| Not flown yet | Stays, but not for good. If it never flies, it goes one month after the race. | The same |
| The saved run | Stay with the account | Stay with the account |
| Any other attempt | Gone as soon as it isn't the better run, the player chose the other one, or it has no result | Gone one month after the race |

**If the job is down for more than a month after a race, bots that never flew are deleted.** They get no flight and no result.

The fingerprint tells whether the player has sent the same brain before. It's in the export, with the brain and what the player sees of each attempt.

## Set up a new server

You need the site's cPanel account and a database with its own user. Set up preprod first, then do the same for production. Each site gets its own file, database, user and secret. The file says where to find each value.

1. On GitHub, open [.env.example](.env.example) and select **Copy raw file**. The host has no copy of it.
2. In cPanel, open **File Manager**, then **Settings**, and turn on **Show Hidden Files (dotfiles)**. Without that, you can't see a file whose name starts with a dot.
3. In your home folder, open `apps/darwins-drones-preprod/shared/`. For production, it's `apps/darwins-drones-production/shared/`. Don't use a folder named `public`, because visitors can read that.
4. Select **+ File** and name it `.env.local`. Select the new file, then **Edit**, paste what you copied, and fill it in.
5. Save it. Then select **Permissions** and leave only **Read** and **Write** for **User** ticked. The number must be 600.

To see that it's right, look through the file once more:

- No `change-me` is left, except in the notes and the mail settings.
- Each value that you filled in still has a single quote before and after it. The numbers and `APP_ENV` at the end are as they were, without quotes.
- The database and its user end in the name of this site, not the other one.
- `ACCOUNTS_ENABLED`, `CHALLENGE_ENABLED` and `ADMIN_CAN_COMPETE` are 0.

Nothing reads the file until the server is switched on, except the check. [`control server check`](../docs/deployment.md#maintenance) on the host tries the file, the database and the mail account. It releases nothing, sends no email, and names what is wrong without showing a value. It works before the server is switched on.

A release checks the file and the database as well before it changes anything. If something is missing, wrong or still an example, that release stops and the old one keeps running. The running server checks them too. Until they are right, every request that needs the database gets an error, the health check included.

### One database for each site

**The server refuses a database that belongs to another site.** The first release writes the site's name into the empty database. The name is the site's folder on the host, such as `darwins-drones-preprod`, so nobody has to fill it in, and a copied settings file can't change it. After that, each connection compares the two, for requests and commands alike. The server also refuses a database that holds anything else before the first release.

**The first release claims whatever empty database the settings name.** If the two names were swapped, preprod has claimed production's database, and correcting both files isn't enough. The one that `DATABASE_NAME` now names still belongs to the other site. Give the site a new, empty database. **Never delete the tables of a database that belongs to the other site**, even if you think that only test players are in it. The settings may be wrong after all, and then it's the real one. Don't change the name in its table `site` either, because the other site's players would come with it. For an empty database, `server check` says that the first release will claim it.

[SiteDatabase.php](src/Database/SiteDatabase.php) does this, and [ReleaseTest.php](tests/ReleaseTest.php) tries it with a second database. Change the name in the table `site` only if you move a site's database on purpose, for example to restore a copy. It must then be the new folder's name. If that table is empty, the server refuses the database too, because nobody can tell whose it is.

If you add a setting, give it a line in `.env.example` and a safe default in [.env](.env). [SettingsTest.php](tests/SettingsTest.php) compares both files with what the server reads.

### Change the database

A release changes the database just before it goes online, and nothing ever changes it back. Every migration therefore keeps three rules:

- **Earlier releases still work.** The host keeps three, and its owner can go back to any of them. Add a table, or a column that has a default or may be empty. Don't rename, remove or tighten anything that one of those three uses. Wait until they are gone. If a new table points to `player`, give it an `ON DELETE` rule, because older code would otherwise fail to delete that player. [Everything about a player has to go with them](#a-players-own-data). Older code can also fail on a new value in a column that it reads, such as another role. For example, a release from before `crashed` can't read an attempt in that state.
- **It makes one change, and that can run again.** MariaDB can't undo a change to a table. If a release stops before Doctrine notes that a migration ran, the next try runs it again. Use `IF NOT EXISTS` and `IF EXISTS`, so that it skips what is already done. An `INSERT` or `UPDATE` must give the same result the second time.
- **It never changes after a release.** Each database runs a migration once. A corrected `CREATE TABLE IF NOT EXISTS` would do nothing where the table is already there, and nobody would notice. Add a new migration instead. The [publisher](../scripts/publish-artifact.sh) refuses a changed one. **One that has never worked anywhere is the exception.** It would run first each time and stop all later ones. Delete it, and add it corrected under a new name. It may have stopped halfway on preprod, so the new one has to go on from there.

[ReleaseTest.php](tests/ReleaseTest.php) runs the host's own steps with a real database: a change that fails halfway, the next try, and an earlier release with the newer tables. It can't tell what older code needs, so the reviewer checks the first rule.

If a migration fails on the host, `logs/cron.log` names the file with the details. Either fix the cause there and run [`retry`](../docs/deployment.md#maintenance), or merge a fix. If the migration itself is wrong, that fix deletes it and adds a new one, as above. Don't repair the tables by hand.

### On the host

[public/.htaccess](public/.htaccess) sends only `/api/` to PHP. Apache answers everything else, so the game loads even when PHP or the database is away. The file repeats [the static site's rules](../site/.htaccess), and the tests fail if the two differ.

Errors go to `var/error.log`, outside the public folder. A visitor never sees PHP's own error page, with one exception below. Sessions, the counts of the limits and their locks are in the site's `shared/server/`, so they outlive a release. [Site.php](src/Site.php) finds that folder by itself. If one of the three can't be written, nobody can sign up or sign in, but the health check still passes, because no other release would help. `app:check` names the folder then. The server counts time in UTC, whatever the host's clock says.

- **The secret cave is outside the web folder,** in `shared/challenge/`, beside `.env.local`. Only the site's own account can open `shared/`, no web address leads there, and it's in no release and no Git branch. It must never go into the repository, a release, a log or an answer to a player.
- **If the host forces `display_errors` on, the server doesn't start.** It switches that off itself, but `php_admin_value` overrules it, and PHP would then show a file path when memory runs out. The release goes back by itself, and its details name the setting.
- **A request waits at most five seconds for each answer of the database, but only if PHP reaches it through mysqlnd.** A database that hangs then can't use up the host's processes. PHP can also be built with another driver, which ignores this limit: such a request was still waiting after 25 seconds. cPanel can offer both, as `nd_pdo_mysql` and `pdo_mysql`. `server check` names the driver of the command line and warns if it isn't mysqlnd. The game never waits for the database. Commands have no such limit, because a migration can take longer.
- **The settings never name MariaDB's version.** Doctrine asks the database, because nobody knew the host's when this was written. With a wrong version, the first release worked and the second failed. The server's own tests run on 10.11, and [the rehearsal](../docs/deployment.md#test-the-servers-releases) on 10.6. It also passed on 11.8 by hand.
- **Each connection turns `innodb_snapshot_isolation` off.** From MariaDB 11.6.2 on, it's on, and two requests at the same moment then end in error 1020 instead of waiting for each other. To try a newer version, name its image: `DATABASE_IMAGE=mariadb:11.8 backend/bin/local test --testsuite challenge`. Pull requests only use 10.11.
- **LiteSpeed gives the same answers as Apache** in the rehearsal, also after a release, after a rollback and while the database hangs. That uses the free OpenLiteSpeed, which ignores the `Header` lines of `.htaccess`, so it can't show them. The gate also holds with PHP-FPM and CGI.
- **Two sites can share PHP's memory.** Preprod and production keep separate names in APCu, and so does each release. That was tried by hand, with both sites in one Apache.
- **Keep the logs private.** None of them holds a password, a player's email address or a link from an email. But after a failed connection, `var/error.log` and the file with a release's details in `logs/` can name the database, its user and its host. `var/error.log` can also name a player's session, and whoever has that name can use the session.
- **The server trusts no proxy.** It takes a visitor's address from the connection, so nobody can forge one. If the host passes requests on through a proxy, all visitors would share one address and its limits. **Find that out before accounts open**, with [`control server visitor`](../docs/deployment.md#maintenance). It asks for a visit from a phone without Wi-Fi and one from a computer. Some phones use a proxy of their own, for example to save data, and nobody may trust that one. So only a proxy that both visits came through is the host's. Then it prints the two lines to add to the settings file.

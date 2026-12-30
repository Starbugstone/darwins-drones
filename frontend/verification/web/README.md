# Web build requests

The host can refuse a visitor's later requests. This check plays the built web game in Playwright's own Chromium and counts every request on a local server that sends the same caching headers as [preprod](../../../site/.htaccess).

Build the game first. Run from the repository root with an absolute path.

```sh
PLAYWRIGHT_ROOT="$PWD/arcade-tests" CHROME_BIN='' \
  node frontend/verification/web/run.mjs "$PWD/frontend/dist"
```

It makes three visits, each with an empty cache and no saves, and trains 16 pilots for one generation at a time.

| Visit | What it checks |
| --- | --- |
| `justDeployed`, `deployedLastMonth` | Opening the game takes two requests. Three levels, two visits to **Brain**, **Display settings**, **Workshop** and **Profile** take none. Each level and each **Brain** starts its own worker, and restoring a save starts none. Each level also stores its save in a [short worker](../../../docs/training/bot-memory.md#how-the-game-stores-a-save). A reload and a second tab may ask whether a file changed, but never download it again, and must show the same saved bot. Each font loads once, all text uses one of the two, and every picture loads. |
| `blockedAfterOpening` | The server answers 429 to everything after the first two requests. Everything above must still work, except a reload or a second tab. The server must refuse the page itself with 429. Once it answers, the same bot must return with the same save, then gain exactly one generation. `works` records the refused status and both generation counts. |

Both ask the server for the page, so they fail while the host refuses requests.

The check reads the bot from the browser's storage and compares its ID, name, lifetime generations and integrity value. The page must show the same bot. [The tests](checks.test.mjs) cover older saves, other bots of the same name, and refusals that never reached the server.

The report lists the requests of each step, and the size of each file with and without gzip. The server sends files uncompressed. Check separately whether the real host compresses them.

A browser guesses how long to keep a file from its age, because the host sends no lifetime for scripts. That is why the check covers a new release and an old one.

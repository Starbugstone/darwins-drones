# Arcade UI smoke tests

Use Node 22.7 or newer. The optional Club and Studio unit tests rely on
automatic ES module detection. With both modules present, run
`node --test club.test.mjs tiles.test.mjs` from `arcade-tests/`.

The browser checks need an existing local server with `arcade/` at its web root.
For the Apache preview, run `./preview arcade` in `local-arcade/` and copy the
printed URL. From `arcade-tests/`, install once and run with that URL.

```sh
npm ci
npx playwright install chromium
node smoke.mjs http://127.0.0.1:8080/
```

Replace the example port with your server's port. Only loopback origins are
accepted. The script blocks off-origin requests and redirects. A failed
check exits nonzero. The script never starts or stops a server.

To reuse an installed Chromium, skip the browser install and set
`CHROME_BIN` to its executable path. The pinned Playwright browser is
the default. Other versions may behave differently.

```sh
CHROME_BIN=/usr/bin/chromium node smoke.mjs http://127.0.0.1:8080/ solo
```

By default the script checks the shell with `?solo`, the assembled UI and
the two standalone modules. To run just one, append `solo`, `composed`,
`tiles` or `club`. Use `solo` for the staged shell without Studio or Club.
Each run uses fresh browser contexts. All profile actions, including reset
and deletion, apply only to a fictional profile created during the test.
Set `ARCADE_SCREENSHOTS` to save full-page PNGs and a narrow viewport
capture of the enlarged French settings dialog, for example

```sh
ARCADE_SCREENSHOTS=screenshots node smoke.mjs http://127.0.0.1:8080/ composed
```

If you started the preview, run `./preview stop` in `local-arcade/` when done.

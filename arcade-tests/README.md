# Arcade UI tests

## Preferred browser run

Follow the [verification skill](../.agents/skills/verify-arcade-ui/SKILL.md)
from the repository root. Use its launcher and bundled probe together.
Launch a fresh disposable preview per concurrent job. The launcher assigns
a loopback port, selects available modes and records each drive separately.
Set `ARCADE_EVIDENCE` outside a disposable checkout before launch and keep
the [cleanup receipt](../.agents/skills/verify-arcade-ui/SKILL.md#cleanup)
with the results.

The browser harness requires Node 22 or newer and pins Playwright 1.61.1.
If Chromium is missing, prefer the skill's per-run browser install.
Installing into the shared cache can remove other projects' browsers.

## Unit tests

Use Node 22.7 or newer for automatic ES module detection in the arcade's
`.js` files. No packages, browser or server are needed. From `arcade-tests/`,
run the tests for the modules present in your checkout.

```sh
node --test club.test.mjs tiles.test.mjs
```

## Direct smoke check

Use a local server with `arcade/` at its web root. Running `./preview arcade`
in `local-arcade/` shares the checkout's Compose project, so only start it
if you have exclusive use of that preview. Set `URL` to the printed loopback
origin, including the assigned port and trailing slash.

From `arcade-tests/` in your own checkout, run `npm ci` if needed. Use
Playwright's installed Chromium or set `CHROME_BIN` to a compatible executable.

```sh
node smoke.mjs "$URL" solo
ARCADE_SCREENSHOTS=screenshots node smoke.mjs "$URL" composed
```

By default the script checks the shell with `?solo`, the assembled UI and
the two standalone modules. To run just one, append `solo`, `composed`,
`tiles` or `club`. Use `solo` for the staged shell without Studio or Club.
Each run uses fresh browser contexts. All profile actions, including reset
and deletion, apply only to a fictional profile created during the test.
Set `ARCADE_SCREENSHOTS` to save full-page PNGs and a narrow viewport
capture of the enlarged French settings dialog.

The script blocks off-origin requests and redirects, exits nonzero on
failure and never starts or stops a server. If you started a manual preview,
run `./preview stop` in `local-arcade/` when done. Never stop a checkout
preview to clean a skill run.

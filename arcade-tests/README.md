# Arcade UI smoke tests

Use Node 22 or newer and an existing local server with `arcade/` at its web root.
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

By default the script checks the shell with `?solo`, the assembled UI and
the two standalone modules. To run just one, append `solo`, `composed`,
`tiles` or `club`. Set `ARCADE_SCREENSHOTS` to save full-page PNGs, for example

```sh
ARCADE_SCREENSHOTS=screenshots node smoke.mjs http://127.0.0.1:8080/ composed
```

If you started the preview, run `./preview stop` in `local-arcade/` when done.

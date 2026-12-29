# Local arcade preview

Apache with PHP 8.3 in one container, for viewing the arcade UI on your own machine. There is no build step or database, and it is not used for deployment.

You need Bash, `sha256sum` and Docker with Compose v2 or later. Run the commands from `local-arcade/`. The first start downloads the `php:8.3-apache` image.

| Command | Result |
| --- | --- |
| `./preview placeholder` | Serve the placeholder page and print its URL |
| `./preview arcade` | Serve the `arcade/` folder next to `local-arcade/` and print its URL |
| `./preview status` | Show the container, its health and its port |
| `./preview logs` | Show the Apache and PHP logs |
| `./preview stop` | Remove the container and network, keep the cache volume |
| `./preview clean` | Same as `stop`, and delete the cache volume |

`arcade/` must exist in the same checkout and contain an `index.html` or `index.php`. The two modes replace each other. File edits show on reload.

## Port

The server listens on `127.0.0.1` only. Docker picks a free port by default, so several checkouts can run at once. The port can change after `stop` or a mode switch; use the printed URL. To choose the port yourself:

```sh
ARCADE_PORT=8080 ./preview placeholder
```

Set `ARCADE_PORT` each time you start or switch modes.

## Isolation

`./preview` names the Compose project after the checkout's path. Each checkout or worktree has its own container, network and `web-cache` volume. Before you move or delete a checkout, run `./preview clean`; the new path gets a new project name, which leaves the old one behind.

The web root is mounted read-only. PHP can write only to temporary storage and the cache volume.

## Health

The health check requests `/__health`, which runs PHP and returns `ok`, then `/`, which must return a page. If startup fails, run `./preview logs`. A 403 for `/` usually means the web root has no index file.

## Static checks

`./check.sh` validates the Compose settings, port override, checkout isolation and placeholder without starting a container. It needs Python 3, and skips the PHP check if PHP is not installed.

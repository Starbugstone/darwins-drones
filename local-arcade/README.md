# Local arcade preview

Apache with PHP 8.3 in one container, for viewing the arcade UI on your own machine. There is no build step or database. This setup is not used for deployment.

You need Docker with Compose v2. Run the commands from `local-arcade/`. The first start downloads the `php:8.3-apache` image.

## Serve the placeholder

```sh
docker compose up -d --wait
```

Open <http://127.0.0.1:8080/>. `--wait` returns once the health check passes.

## Serve the arcade

This serves the `arcade/` folder next to `local-arcade/`. It must exist in the same checkout and contain an `index.html` or `index.php`.

```sh
docker compose -f compose.yaml -f compose.arcade.yaml up -d --wait
```

To switch back, run the placeholder command again. File edits show on reload, with no restart.

## Change the port

```sh
ARCADE_PORT=8090 docker compose up -d --wait
```

The server listens on `127.0.0.1` only, whichever port you choose.

## Check and stop

```sh
docker compose ps
docker compose logs web
docker compose down
```

The health check requests `/__health`, which runs PHP, then `/`, which must return a page. An `unhealthy` status with a 403 for `/` in the logs usually means the web root has no index file.

The mounted folders and the container's file system are read-only, so PHP can write only to temporary storage such as `/tmp`, which is lost when the container stops.

## Static checks

```sh
./check.sh
```

This validates the Compose settings, the PHP health page and the placeholder without starting a container. It needs Docker Compose and Python 3, and skips the PHP check if PHP is not installed.

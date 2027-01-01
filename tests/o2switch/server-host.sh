#!/usr/bin/env bash
# A host for a site with the server, on this computer: Apache with PHP 8.3 inside, and MariaDB. As on
# shared hosting, everything runs as the site's own user, and the database is at localhost.
# site-test.sh and server-site-test.sh source this. It needs $work, and Docker.
# HOST_DATABASE is another image, to try another version of MariaDB.

: "${work:?A folder for this host}"
host_db='' host_web='' host_lite='' host_image=''
host_ports=() # one for Apache and one for LiteSpeed. The same inside and outside.
host_address='' # of the web server that is asked now
host_base() { echo "http://$host_address"; }

choose_ports() {
  local site=$1
  # shellcheck disable=SC2016 # PHP variables
  read -r -a host_ports < <(php -r 'foreach ([1, 2] as $i) { $free[$i] = stream_socket_server("tcp://127.0.0.1:0"); echo parse_url("tcp://".stream_socket_get_name($free[$i], false), PHP_URL_PORT), " "; } echo "\n";')
  host_address="127.0.0.1:${host_ports[0]}"
  cat > "$work/apache.conf" <<CONF
ServerName localhost
Listen ${host_ports[0]}
<VirtualHost *:${host_ports[0]}>
  DocumentRoot $site/current/public
  <Directory $site>
    Options FollowSymLinks
    AllowOverride All
    Require all granted
  </Directory>
  Include $work/forced.conf
</VirtualHost>
CONF
}

# start_host SITE: serves the site's current release, at the same address inside and outside.
start_host() {
  local site=$1 php node database
  node=$(sed -nE 's/^FROM (node:[^ ]+@sha256:[a-f0-9]{64}) AS node$/\1/p' backend/Dockerfile)
  php=$(sed -nE 's/^ARG PHP=(php:[^ ]+@sha256:[a-f0-9]{64})$/\1/p' backend/Dockerfile)
  # The oldest version that the server supports. Its own tests use the one in backend/compose.yaml.
  database=${HOST_DATABASE:-mariadb:10.6.28@sha256:75079c0fb96894284d00d035bc4bef94234814f6f6c28b79877bc69d3285d760}
  # APCu is PHP's own memory for caches. A host can have it, and Symfony then uses it by itself.
  host_image=$(docker build --quiet - <<DOCKERFILE
FROM ${php:?No PHP image in backend/Dockerfile}
RUN apt-get update && apt-get install -y --no-install-recommends git exim4-daemon-light && rm -r /var/lib/apt/lists/*
RUN docker-php-ext-install pdo_mysql opcache && a2enmod headers rewrite
RUN git init -q /apcu && cd /apcu && git fetch -q --depth=1 https://github.com/krakjoe/apcu 819fce90c469a5666b1706036cd66120af419f1f \
 && git checkout -q FETCH_HEAD && phpize && ./configure && make install && docker-php-ext-enable apcu && rm -r /apcu
# Where the real host has Node and PHP.
COPY --from=${node:?No Node image in backend/Dockerfile} /usr/local/bin/node /opt/alt/alt-nodejs24/root/usr/bin/node
# The owner's block and the cron job name it. See host-php below.
RUN mkdir -p /opt/alt/php83/usr/bin && ln -s $work/host-php /opt/alt/php83/usr/bin/php
LABEL host=$work
DOCKERFILE
)
  # PHP as the real host has it, except for the controller. That would ask the real site and GitHub.
  cat > "$work/host-php" <<PHP
#!/bin/sh
case "\$1" in
  */control/deploy.php) config=\$2; shift 2; exec php $PWD/tests/o2switch/site-command.php "\$config" "\$(cat $work/base)" "\$@" ;;
  *) exec php "\$@" ;;
esac
PHP
  chmod +x "$work/host-php"
  # A setting that the host forces on every site goes in here. See host_forces.
  : > "$work/forced.conf"
  # What a host may have, and the server has to cope with. PHP keeps the place of a file for two minutes, so it
  # goes on answering from the earlier release for that long. Here it's two seconds.
  cat > "$work/host.ini" <<INI
date.timezone = Europe/Paris
display_errors = 1
log_errors = 0
expose_php = 1
serialize_precision = 17
realpath_cache_ttl = 2
pdo_mysql.default_socket = /run/mysqld/mysqld.sock
openssl.cafile = $work/mail.pem
INI
  # Nothing but the shared socket leads to the database.
  host_db=$(docker run --rm --detach --network none --tmpfs /var/lib/mysql --volume /run/mysqld \
    --env MARIADB_ALLOW_EMPTY_ROOT_PASSWORD=1 "$database")
  # A port can look free here and be taken outside, so try another one then.
  for _ in {1..5}; do
    choose_ports "$site"
    host_web=$(docker run --rm --detach --volumes-from "$host_db" \
      --publish "$host_address:${host_ports[0]}" --publish "127.0.0.1:${host_ports[1]}:${host_ports[1]}" \
      --user "$(id -u):$(id -g)" --env "HOME=$work" --env GIT_ALLOW_PROTOCOL=file --workdir "$PWD" \
      --volume "$work:$work" --volume "$PWD:$PWD:ro" \
      --volume "$work/apache.conf:/etc/apache2/sites-enabled/000-default.conf:ro" \
      --volume "$work/host.ini:/usr/local/etc/php/conf.d/zz-host.ini:ro" "$host_image") && break
    docker rm --force "$host_web" > /dev/null 2>&1 || true
    host_web=
  done
  [[ -n "$host_web" ]] || return 1
  wait_for_database
  wait_for_web
}

wait_for_web() { host_base > "$work/base"; curl --silent --output /dev/null --max-time 5 --retry 20 --retry-delay 1 --retry-all-errors "$(host_base)/"; }

wait_for_database() {
  for _ in {1..60}; do
    if docker exec "$host_db" healthcheck.sh --connect --innodb_initialized > /dev/null 2>&1; then return; fi
    sleep 1
  done
  echo 'The database did not start.' >&2
  return 1
}

# start_litespeed SITE: the same site and database behind LiteSpeed, which many shared hosts have instead of
# Apache. This is the free one. It ignores the Header lines of an .htaccess, and the one that hosts buy doesn't.
start_litespeed() {
  local site=$1
  cat > "$work/litespeed.conf" <<CONF
allowSymbolLink 1
enableScript 1
restrained 1
setUIDMode 2
vhRoot $site/
virtualHostConfig {
  docRoot $site/current/public/
  context / {
    location \$DOC_ROOT/
    allowBrowse 1
  }
  rewrite {
    enable 1
    autoLoadHtaccess 1
  }
}
CONF
  chmod 711 "$work" # LiteSpeed reads the game as a user of its own.
  host_address="127.0.0.1:${host_ports[1]}"
  # It shares Apache's network, so that commands on the host reach it at the same address as visitors.
  host_lite=$(docker run --rm --detach --network "container:$host_web" --volumes-from "$host_db" --volume "$work:$work" --entrypoint sh \
    --volume "$work/litespeed.conf:/usr/local/lsws/conf/templates/docker.conf:ro" \
    --volume "$work/host.ini:/usr/local/lsws/lsphp83/etc/php/8.3/mods-available/zz-host.ini:ro" \
    litespeedtech/openlitespeed:1.9.6-lsphp83@sha256:e5c2a4a49e837bc4a3804bff7426758f7395d801901f2215dc0177a7b3f45182 \
    -c "sed -i 's/\*:80\$/*:${host_ports[1]}/' /usr/local/lsws/conf/httpd_config.conf && exec /entrypoint.sh")
  wait_for_web
}

stop_host() {
  [[ -z "$host_lite" ]] || docker rm --force --volumes "$host_lite" > /dev/null 2>&1 || true
  [[ -z "$host_web" ]] || docker rm --force --volumes "$host_web" > /dev/null 2>&1 || true
  [[ -z "$host_db" ]] || docker rm --force --volumes "$host_db" > /dev/null 2>&1 || true
  [[ -z "$host_image" ]] || docker rmi "$host_image" > /dev/null 2>&1 || true
}

# A mail server at localhost, with a certificate that the host trusts. It keeps every email in $work/mail.pem.box.
# start_exim starts Exim, as most hosts with cPanel have it. It takes the address and the secret of the one account.
# Exim knows that address and all pilot-…@example.test.
start_exim() {
  mail_certificate
  # The rules in "recipient" are in the order of Exim's own example. A sender it doesn't know fails there, after the sign-in.
  # Exim looks up a client that greets with [127.0.0.1], and Docker's DNS needs too long for that. So it does without.
  cat > "$work/exim.conf" <<CONF
primary_hostname = localhost
helo_lookup_domains =
domainlist local_domains = example.test
daemon_smtp_ports = 465
tls_on_connect_ports = 465
tls_advertise_hosts = *
tls_certificate = /etc/exim4/mail.pem
tls_privatekey = /etc/exim4/mail.pem
acl_smtp_rcpt = recipient
acl_smtp_data = accept
begin acl
recipient:
  require verify = sender
  accept authenticated = *
begin routers
known:
  driver = accept
  domains = +local_domains
  local_parts = ${1%@*} : ^pilot-
  transport = box
begin transports
box:
  driver = appendfile
  file = $work/mail.pem.box
  user = $(id -u)
  group = $(id -g)
  use_crlf
begin authenticators
plain:
  driver = plaintext
  public_name = PLAIN
  server_condition = \${if and {{eq{\$auth2}{$1}}{eq{\$auth3}{$2}}}}
CONF
  # shellcheck disable=SC2016 # The host's shell expands them.
  docker exec --user root "$host_web" sh -c 'install -m 644 "$1/exim.conf" /etc/exim4/exim4.conf && install -g Debian-exim -m 640 "$1/mail.pem" /etc/exim4/mail.pem && exim4 -bd' _ "$work"
  wait_for_mail
}

# Exim takes an email first and delivers it a moment later. That can be seconds, because two at once wait for each other
# at the mailbox. Until then, each one is in its queue. One that it gives up on leaves the queue too, so look in its log.
mail_arrives() {
  [[ -e "$work/exim.conf" ]] || return 0 # Nothing has started it yet.
  local state end=$((SECONDS + 20))
  while ((SECONDS < end)); do
    state=$(docker exec --user root "$host_web" sh -c 'exim4 -bpc; grep -a " \*\* " /var/log/exim4/mainlog') || true
    case $state in
      0) return 0 ;;
      '') echo "The host's container doesn't answer." >&2; return 1 ;;
      *'**'*) echo "Exim gave up on an email: $state" >&2; return 1 ;;
    esac
    sleep 0.1
  done
  echo 'After 20 seconds, Exim still has emails in its queue.' >&2
  return 1
}

# shellcheck disable=SC2016 # The host's shell expands it.
stop_exim() { docker exec --user root "$host_web" sh -c 'exim=$(cat /run/exim4/exim.pid); kill "$exim"; while kill -0 "$exim" 2> /dev/null; do sleep 0.1; done'; }

# start_mail takes the same two, and starts one that can misbehave, as $work/mail.pem.mode says. See
# backend/tests/mail-server.php.
start_mail() {
  mail_certificate
  : > "$work/mail.pem.mode"
  # shellcheck disable=SC2016 # The host's shell expands them.
  docker exec --detach "$host_web" sh -c 'echo $$ > "$HOME/mail.pid"; exec php "$@"' _ "$PWD/backend/tests/mail-server.php" ssl://localhost:465 "$work/mail.pem" "$1" "$2"
  wait_for_mail
}

mail_certificate() {
  openssl req -x509 -newkey rsa:2048 -nodes -subj /CN=localhost -days 1 -keyout "$work/mail.key" -out "$work/mail.pem" 2> /dev/null
  cat "$work/mail.key" >> "$work/mail.pem"
}

wait_for_mail() {
  for _ in {1..50}; do
    ! on_host php -r 'exit(@fsockopen("localhost", 465) ? 0 : 1);' || return 0
    sleep 0.1
  done
  echo 'The mail server did not start.' >&2
  return 1
}

# shellcheck disable=SC2016 # The host's shell expands it.
stop_mail() { on_host sh -c 'kill "$(cat "$HOME/mail.pid")"'; }

# Commands on the host, as the site's user. This folder and $work have the same path there.
on_host() { docker exec --interactive "$host_web" "$@"; }

# From here on, "php" is the host's, for this script and all that it starts.
use_php_of_host() {
  mkdir "$work/bin"
  printf '#!/bin/sh\nexec docker exec --interactive %s php "$@"\n' "$host_web" > "$work/bin/php"
  chmod +x "$work/bin/php"
  export PATH="$work/bin:$PATH"
}

host_sql() { docker exec --interactive "$host_db" mariadb --batch --skip-column-names "$@"; }

# add_database NAME PASSWORD: a database and its user, both called NAME, with the rights that cPanel gives.
add_database() {
  local password=${2//\\/\\\\}
  docker exec --interactive "$host_db" mariadb <<SQL
CREATE DATABASE $1;
CREATE USER '$1'@'localhost' IDENTIFIED BY '$password';
GRANT ALL PRIVILEGES ON \`${1//_/\\_}\`.* TO '$1'@'localhost';
SQL
}

# fill_in FILE NAME VALUE: replaces one value between its quotes, as the owner does.
fill_in() {
  local line filled=''
  while IFS= read -r line; do
    [[ "$line" != "$2="* ]] || line="$2='$3'"
    filled+="$line"$'\n'
  done < "$1"
  printf '%s' "$filled" > "$1"
}

# host_forces [APACHE_LINE]: a setting that no site can change, or none.
host_forces() {
  echo "${1:-}" > "$work/forced.conf"
  docker exec "$host_web" apachectl graceful 2> /dev/null
}

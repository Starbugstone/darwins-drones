# The tests also build this with PHP-FPM. An argument of a FROM line has to come first.
ARG PHP=php:8.3.38-apache@sha256:358bdcd2649e07dd0a5f77e0e2790d55665685c313c138e9d3e9cd8183e3ebdc

# For local development and tests only. It includes the test tools and is never deployed.
# The base images are pinned, so a new one can't stop every merge. To update one, change its version and digest here.
FROM composer:2.10.3@sha256:2cf275428757e5435a667bfc0d038b14520ca02be2b1b70d44a05c8c19e2de48 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
# Composer's own image has no MySQL driver. The server's image installs it below.
RUN composer install --ignore-platform-req=ext-pdo_mysql --no-interaction --no-progress --no-scripts

# Emails leave only through an encrypted connection to a server that can prove its name. So the local mailbox needs a
# certificate, and the server has to trust it. Each computer makes its own.
FROM $PHP AS certificate
RUN openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj /CN=mail -addext subjectAltName=DNS:mail -keyout /mail.key -out /mail.crt

FROM axllent/mailpit:v1.34@sha256:1c0beb8db617aa61841cfcbb166529a6c246f606059038e3b0bf08d609fbfb3d AS mail
COPY --from=certificate /mail.key /mail.crt /
CMD ["--smtp", "[::]:465", "--smtp-tls-cert", "/mail.crt", "--smtp-tls-key", "/mail.key", "--smtp-require-tls", "--smtp-auth-accept-any", "--disable-version-check"]

FROM node:24.24.0-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS node

FROM $PHP
RUN docker-php-ext-install pdo_mysql && if command -v a2enmod; then a2enmod headers rewrite; fi
COPY --from=certificate /mail.crt /usr/local/share/ca-certificates/mail.crt
RUN update-ca-certificates
# The version that Phase 0 found on the host, and its place there.
COPY --from=node /usr/local/bin/node /opt/alt/alt-nodejs24/root/usr/bin/node
COPY docker/php.ini /usr/local/etc/php/conf.d/server.ini
COPY docker/apache.conf /etc/apache2/sites-available/000-default.conf
WORKDIR /app
COPY --from=vendor /app/vendor vendor
COPY . .
# A real release adds the game's page and its own ID. These stand in for them.
RUN echo '<!doctype html><html lang="en"><title>Local server</title><p>The game goes here.</p></html>' > public/index.html \
    && printf '%040d-%014d-%08d\n' 0 0 0 > public/release.txt \
    && php bin/console cache:warmup && chown -R www-data: var

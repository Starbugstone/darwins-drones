# The tests also build this with PHP-FPM. An argument of a FROM line has to come first.
ARG PHP=php:8.3.38-apache@sha256:358bdcd2649e07dd0a5f77e0e2790d55665685c313c138e9d3e9cd8183e3ebdc

# For local development and tests only. It includes the test tools and is never deployed.
# The base images are pinned, so a new one can't stop every merge. To update one, change its version and digest here.
FROM composer:2.10.3@sha256:2cf275428757e5435a667bfc0d038b14520ca02be2b1b70d44a05c8c19e2de48 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
# Composer's own image has no MySQL driver. The server's image installs it below.
RUN composer install --ignore-platform-req=ext-pdo_mysql --no-interaction --no-progress --no-scripts

FROM $PHP
RUN docker-php-ext-install pdo_mysql && if command -v a2enmod; then a2enmod headers rewrite; fi
COPY docker/php.ini /usr/local/etc/php/conf.d/server.ini
COPY docker/apache.conf /etc/apache2/sites-available/000-default.conf
# A real release shares this folder with the ones before and after it.
ENV APP_SHARE_DIR=/app/var/share
WORKDIR /app
COPY --from=vendor /app/vendor vendor
COPY . .
# A real release adds the game's page and its own ID. These stand in for them.
RUN echo '<!doctype html><html lang="en"><title>Local server</title><p>The game goes here.</p></html>' > public/index.html \
    && printf '%040d-%014d-%08d\n' 0 0 0 > public/release.txt \
    && php bin/console cache:warmup && chown -R www-data: var

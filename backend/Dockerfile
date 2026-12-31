# For local development and tests only. It includes the test tools and is never deployed.
FROM composer:2 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
# This image has another PHP. The final image checks the real platform when it loads the autoloader.
RUN composer install --ignore-platform-reqs --no-interaction --no-progress --no-scripts

FROM php:8.3-apache
RUN docker-php-ext-install pdo_mysql && a2enmod headers rewrite
COPY docker/php.ini /usr/local/etc/php/conf.d/server.ini
COPY docker/apache.conf /etc/apache2/sites-available/000-default.conf
WORKDIR /app
COPY --from=vendor /app/vendor vendor
COPY . .
# A real release adds the game's page and its own ID. These stand in for them.
RUN echo '<!doctype html><html lang="en"><title>Local server</title><p>The game goes here.</p></html>' > public/index.html \
    && printf '%040d-%014d-%08d\n' 0 0 0 > public/release.txt \
    && php bin/console cache:warmup && chown -R www-data: var

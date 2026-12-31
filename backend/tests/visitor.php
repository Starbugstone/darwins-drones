<?php

/*
 * The server as a visitor from any network address sees it, because a test can't really come from an IPv6 address.
 * bin/local test serves this file beside index.php, and only there. Ask for /visitor.php/api/...
 */

$_SERVER['REMOTE_ADDR'] = $_SERVER['HTTP_X_TEST_VISITOR'];

return require __DIR__.'/index.php';

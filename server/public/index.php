<?php

use App\Http\Answer;
use App\Kernel;
use App\SettingsFile;

// A host may show PHP's errors to visitors, or log them beside the script, where a browser could read them.
ini_set('display_errors', '0');
ini_set('log_errors', '1');
ini_set('error_log', dirname(__DIR__).'/var/error.log');
ini_set('zend.exception_ignore_args', '1'); // An argument can be a password.
// Seconds to wait for each answer of the database. Without this, a database that hangs would hold every request for
// a day. The time in doctrine.yaml is only for the connection. Commands wait longer, because a migration may take a while.
// Only the driver mysqlnd knows this setting, so app:check warns about any other.
ini_set('mysqlnd.net_read_timeout', '5');
ini_set('serialize_precision', '-1'); // With the 17 of some hosts, JSON has 8.3000000000000007 for 8.3, and Fields keeps that back.
date_default_timezone_set('UTC'); // A month of the challenge ends at midnight UTC, wherever the host is.
header_remove('X-Powered-By');

require_once dirname(__DIR__).'/src/SettingsFile.php';
$fault = SettingsFile::mistake(dirname(__DIR__).'/.env.local');
// A host can force this on for its sites. PHP would then show visitors where these files are, also with "stderr".
if (!in_array(strtolower((string) ini_get('display_errors')), ['', '0', 'off', 'no', 'false'], true)) {
    $fault = 'The host forces display_errors on, so this server does not start. Turn it off in the PHP settings of the host.';
}
if ($fault) {
    error_log($fault);
    // So that the deploy controller knows which release has the fault, and doesn't wait for another answer.
    header('X-Release-Id: '.trim((string) @file_get_contents(__DIR__.'/release.txt')));
    http_response_code(500);
    exit;
}

require_once dirname(__DIR__).'/vendor/autoload_runtime.php';

Answer::blockAllElse();

return function (array $context) {
    // In debug mode, Symfony has just switched this on again.
    ini_set('display_errors', '0');

    return new Kernel($context['APP_ENV'], (bool) $context['APP_DEBUG']);
};

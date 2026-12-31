<?php

use App\Http\Answer;
use App\Kernel;
use App\SettingsFile;

// A host may show PHP's errors to visitors, or log them beside the script, where a browser could read them.
ini_set('display_errors', '0');
ini_set('log_errors', '1');
ini_set('error_log', dirname(__DIR__).'/var/error.log');
ini_set('zend.exception_ignore_args', '1'); // An argument can be a password.
date_default_timezone_set('UTC'); // A month of the challenge ends at midnight UTC, wherever the host is.
header_remove('X-Powered-By');

require_once dirname(__DIR__).'/src/SettingsFile.php';
if ($mistake = SettingsFile::mistake(dirname(__DIR__).'/.env.local')) {
    error_log($mistake);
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

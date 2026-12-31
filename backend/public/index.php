<?php

use App\Http\Answer;
use App\Kernel;

// A host may show PHP's errors to visitors, or log them beside the script, where a browser could read them.
ini_set('display_errors', '0');
ini_set('log_errors', '1');
ini_set('error_log', dirname(__DIR__).'/var/error.log');
header_remove('X-Powered-By');

require_once dirname(__DIR__).'/vendor/autoload_runtime.php';

Answer::blockAllElse();

return function (array $context) {
    // In debug mode, Symfony has just switched this on again.
    ini_set('display_errors', '0');

    return new Kernel($context['APP_ENV'], (bool) $context['APP_DEBUG']);
};

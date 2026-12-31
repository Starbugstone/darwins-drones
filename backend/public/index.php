<?php

use App\Kernel;

// Some hosts keep PHP's log beside the script that failed, where a browser could read it.
ini_set('error_log', dirname(__DIR__).'/var/error.log');

require_once dirname(__DIR__).'/vendor/autoload_runtime.php';

return fn (array $context) => new Kernel($context['APP_ENV'], (bool) $context['APP_DEBUG']);

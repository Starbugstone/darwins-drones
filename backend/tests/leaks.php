<?php

/*
 * The server with a forgotten debug line in it. bin/local test serves this file beside index.php, and only there.
 * AnswerTest asks for one leak at a time.
 */

use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\HttpKernelInterface;

$start = require __DIR__.'/index.php';

// In debug mode, Symfony switches this on just before it calls the function that index.php returns.
$startInDebug = static function (array $context) use ($start): HttpKernelInterface {
    ini_set('display_errors', '1');

    return $start($context);
};

return static fn (array $context) => new class($startInDebug($context)) implements HttpKernelInterface {
    public function __construct(private readonly HttpKernelInterface $server)
    {
    }

    public function handle(Request $request, int $type = self::MAIN_REQUEST, bool $catch = true): Response
    {
        $cave = ['seed' => 'a1b2'];
        header('X-Cave: a1b2');
        setcookie('cave', 'a1b2');
        match ($request->query->get('leak')) {
            'print' => var_dump($cave),
            'print past the buffers' => [print_r($cave), @ob_end_flush(), @ob_flush(), flush()],
            'print into new buffers' => [ob_start(), print_r($cave), ob_start(), print_r($cave)],
            'print and stop' => exit(print_r($cave, true)),
            'fail' => throw new RuntimeException('a1b2'),
            'send' => (new Response('a1b2', 200, ['X-Seed' => 'a1b2']))->send(),
            'print at the end' => register_shutdown_function(static fn () => print_r($cave)),
            'add a header at the end' => register_shutdown_function(static fn () => header('X-Cave: a1b2')),
            'send and stop' => exit((new Response('a1b2', 200, ['X-Seed' => 'a1b2']))->send()->getStatusCode()),
            'redirect and stop' => exit(header('Location: /caves/a1b2')),
            'run out of memory' => self::runOutOfMemory($cave),
            'nothing' => null,
        };

        return $this->server->handle(Request::create('/api/health', $request->getMethod()), $type, $catch);
    }

    private static function runOutOfMemory(array $cave): never
    {
        register_shutdown_function(static fn () => print_r($cave));
        for ($all = [];; $all[] = str_repeat('a1b2', 10_000));
    }
};

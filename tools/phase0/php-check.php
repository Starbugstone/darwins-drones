<?php
declare(strict_types=1);

// CLI-only. Place the whole test directory outside any document root.
if (PHP_SAPI !== 'cli') {
    exit(1);
}

use Symfony\Component\Process\Process;

if ($argc !== 3 || !in_array($argv[1], ['raw', 'symfony'], true)
    || !str_starts_with($argv[2], '/') || !is_executable($argv[2])) {
    fwrite(STDERR, "Usage: php php-check.php raw|symfony /absolute/path/to/node\n");
    exit(2);
}

$mode = $argv[1];
$available = function_exists('proc_open');
echo json_encode(['php' => PHP_VERSION, 'sapi' => PHP_SAPI,
    'mode' => $mode, 'proc_open' => $available]), PHP_EOL;
if (!$available) {
    fwrite(STDERR, "BLOCKED: proc_open is unavailable in CLI PHP.\n");
    exit(3);
}

$command = [$argv[2], __DIR__ . '/drone-runner-check.cjs'];
$start = hrtime(true);
try {
    if ($mode === 'symfony') {
        $autoload = __DIR__ . '/vendor/autoload.php';
        if (!is_file($autoload)) {
            fwrite(STDERR, "UNTESTED: isolated Symfony Process dependency missing.\n");
            exit(4);
        }
        require $autoload;
        $process = new Process($command, __DIR__);
        $process->setTimeout(15);
        $process->mustRun();
        $json = $process->getOutput();
    } else {
        // The runbook wraps this CLI process in an external time limit.
        $child = proc_open($command, [
            0 => ['file', '/dev/null', 'r'],
            1 => ['pipe', 'w'],
            2 => STDERR,
        ], $pipes, __DIR__);
        if (!is_resource($child)) {
            throw new RuntimeException('Could not start Node');
        }
        $json = stream_get_contents($pipes[1]);
        fclose($pipes[1]);
        if (proc_close($child) !== 0) {
            throw new RuntimeException('Node failed');
        }
    }
    $result = json_decode($json, true, 32, JSON_THROW_ON_ERROR);
    if (($result['status'] ?? '') !== 'PASS' || ($result['workload'] ?? '') !== 'synthetic-v1'
        || ($result['repeatable'] ?? false) !== true || !isset($result['finalState']['contacts'])) {
        throw new RuntimeException('Invalid benchmark result');
    }
    echo json_encode(['status' => 'PASS', 'wallMs' => (hrtime(true) - $start) / 1e6,
        'result' => $result], JSON_THROW_ON_ERROR), PHP_EOL;
} catch (Throwable $e) {
    fwrite(STDERR, 'FAIL: ' . $e->getMessage() . PHP_EOL);
    exit(1);
}

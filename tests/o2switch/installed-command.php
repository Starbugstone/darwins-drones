<?php
/**
 * Runs a host's own installed copy of the scripts, whatever version that is. Git stays on this
 * computer, and the health check reads the live folder instead of asking a web server.
 * Run: php installed-command.php INSTALLED_CONFIG COMMAND [RELEASE_ID]
 */
declare(strict_types=1);
$config = json_decode(file_get_contents($argv[1]), true, 32, JSON_THROW_ON_ERROR);
require $config['root'].'/control/deploy.php';

class InstalledDeployer extends ArtifactDeployer
{
    protected function run(array $command, bool $capture = false, ?string $cwd = null): string
    {
        if (array_slice($command, 3) === ['remote', 'get-url', 'origin']) return 'https://github.com/Starbugstone/darwins-drones.git';
        return parent::run($command, $capture, $cwd);
    }

    protected function healthRequest(string $path, int $limit): array
    {
        $file = $this->config['root'].'/current/public'.(strtok($path, '?') === '/' ? '/index.html' : strtok($path, '?'));
        return is_file($file) ? ['status' => 200, 'body' => file_get_contents($file, false, null, 0, $limit), 'release' => ''] : ['status' => 404, 'body' => '', 'release' => ''];
    }
}

umask(0027); // deploy.php's own entry point sets this.
(new InstalledDeployer($config))->command($argv[2], $argv[3] ?? null);

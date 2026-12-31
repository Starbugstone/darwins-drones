<?php
/**
 * Runs a controller command with an installed target's real configuration. Only the origin's
 * address and the public address are replaced, so Git and HTTP stay on this machine.
 * Run: php site-command.php INSTALLED_CONFIG URL COMMAND [RELEASE_ID]
 */
declare(strict_types=1);
require __DIR__.'/../../scripts/o2switch/deploy.php';

class SiteDeployer extends ArtifactDeployer
{
    public function __construct(array $config, string $url)
    {
        parent::__construct($config);
        $this->config['url'] = $url; // The test Apache has no certificate; config validation requires https.
        $this->config['php_bin'] = PHP_BINARY; // The installer may have run beside the test host, which has its own.
    }

    protected function run(array $command, bool $capture = false, ?string $cwd = null): string
    {
        if (array_slice($command, 3) === ['remote', 'get-url', 'origin']) return 'https://github.com/Starbugstone/darwins-drones.git';
        return parent::run($command, $capture, $cwd);
    }

    /** The real host can answer from an older release for two minutes. The one in server-host.sh does for two seconds. */
    protected function healthPause(int $seconds): void { sleep(1); }
}

umask(0027); // deploy.php's own entry point sets this.
(new SiteDeployer(HostingDeployer::readJson($argv[1]), $argv[2]))->command($argv[3], $argv[4] ?? null);

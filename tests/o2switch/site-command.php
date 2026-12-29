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
    }

    protected function run(array $command, bool $capture = false, ?string $cwd = null): string
    {
        if (array_slice($command, 3) === ['remote', 'get-url', 'origin']) return 'https://github.com/Starbugstone/darwins-drones.git';
        return parent::run($command, $capture, $cwd);
    }
}

umask(0027); // deploy.php's own entry point sets this.
(new SiteDeployer(HostingDeployer::readJson($argv[1]), $argv[2]))->command($argv[3], $argv[4] ?? null);

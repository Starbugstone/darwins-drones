<?php
/**
 * Deploys the artifacts that CI publishes to a deploy-* branch of this public repository.
 * CI moves that branch only after its tests pass, so the host needs no GitHub token, no Node
 * and no project sources. Everything else is the shared controller, unchanged.
 * Run: php deploy.php /absolute/config.json COMMAND [RELEASE_ID]
 */
declare(strict_types=1);
require __DIR__.'/controller.php';

class ArtifactDeployer extends HostingDeployer
{
    private string $artifact = '';

    public function __construct(array $config)
    {
        // The shared constructor validates these, but no artifact deployment uses them.
        parent::__construct($config + [
            'workflow' => 'ci.yml', 'token_file' => '/unused', 'composer_bin' => '/unused', 'node_bin_dir' => '/usr/bin',
        ]);
    }

    protected function preflight(): void
    {
        if (!filter_var(ini_get('allow_url_fopen'), FILTER_VALIDATE_BOOLEAN)) throw new RuntimeException('Enable allow_url_fopen for the HTTPS health check.');
        $this->run(['git', '--version']);
        $this->run(['tar', '--version']);
    }

    /** The source commit names the release. The artifact commit that carries it is what gets unpacked. */
    protected function head(): string
    {
        $artifact = parent::head();
        $source = json_decode($this->run(['git', '-C', $this->config['repository_path'], 'show', "$artifact:source.json"], true), true, 8, JSON_THROW_ON_ERROR);
        if (($source['branch'] ?? null) !== $this->config['source_branch'] || !preg_match('/^[a-f0-9]{40}$/D', $source['commit'] ?? '')) {
            throw new RuntimeException("The artifact was not built from this target's source branch.");
        }
        $this->artifact = $artifact;
        return $source['commit'];
    }

    protected function approved(string $sha): bool
    {
        return true; // Being on the deploy branch is the approval: see .github/workflows/ci.yml.
    }

    protected function build(string $sha, string $id): void
    {
        parent::build($this->artifact, $id);
    }
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    umask(0027);
    try {
        if (PHP_SAPI !== 'cli') throw new RuntimeException('CLI only.');
        $path = $argv[1] ?? '';
        if (!is_file($path) || (fileperms($path) & 0077) !== 0) throw new RuntimeException('Supply a private config.json with chmod 600.');
        (new ArtifactDeployer(HostingDeployer::readJson($path)))->command($argv[2] ?? 'status', $argv[3] ?? null);
    } catch (Throwable $e) {
        fwrite(STDERR, gmdate(DATE_ATOM).' '.$e->getMessage()."\n");
        exit(1);
    }
}

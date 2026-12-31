<?php
/**
 * Deploys the artifacts that CI publishes to a deploy-* branch of this public repository.
 * CI moves that branch only after its tests pass, so the host needs no GitHub token, no Node
 * and no project sources. Everything else is the shared controller.
 * Run: php deploy.php /absolute/config.json COMMAND [RELEASE_ID]
 *      php deploy.php /absolute/config.json server [on|off]
 *
 * A release is the game alone until the host's owner runs "server on". After that, it also has the
 * server, if CI ships it. If the server part fails, the earlier release stays online.
 */
declare(strict_types=1);
require __DIR__.'/controller.php';

class ArtifactDeployer extends HostingDeployer
{
    private string $artifact = '';
    /** What the server part of this release is doing, or nothing outside that part. */
    private string $step = '';
    /** Where the shared controller writes what the commands of this release print. */
    private string $details = '';

    public function __construct(array $config)
    {
        // The shared constructor validates these, but no artifact deployment uses them.
        parent::__construct($config + [
            'workflow' => 'ci.yml', 'token_file' => '/unused', 'composer_bin' => '/unused', 'node_bin_dir' => '/usr/bin',
        ]);
    }

    public function command(string $command, ?string $argument = null): void
    {
        if ($command === 'server') {
            $this->switchServer($argument);
            return;
        }
        try {
            parent::command($command, $argument);
        } catch (Throwable $failure) {
            if ($this->step === '') throw $failure;
            throw new RuntimeException("The server part failed while $this->step: ".$failure->getMessage().' The earlier release is online.'
                .($this->details === '' ? '' : " The details are in $this->details.").$this->waysOn(), 0, $failure);
        }
        if ($command === 'poll' && $this->serverIsOn()) $this->reportCutOff();
    }

    /** The host stops a release that takes 15 minutes. That one can't say so itself, and no poll tries it again. */
    private function reportCutOff(): void
    {
        $state = $this->config['root'].'/state/state.json';
        $attempt = is_file($state) ? (self::readJson($state)['attempt'] ?? []) : [];
        if (($attempt['status'] ?? '') !== 'building') return;
        throw new RuntimeException('The last release was cut off before it was ready. The details are in '.$this->config['root']."/logs/{$attempt['id']}.log.".$this->waysOn());
    }

    private function waysOn(): string
    {
        return ' After a fix, run retry. To publish the game without the server instead, run this, then the same with retry: '
            .$this->config['php_bin'].' '.$this->config['root'].'/control/deploy.php '.$this->config['root'].'/control/config.json server off';
    }

    private function switchServer(?string $to): void
    {
        $switch = $this->config['root'].'/state/server';
        if (!in_array($to, ['on', 'off', null], true)) throw new RuntimeException('Say server on or server off.');
        if ($to === 'on') file_put_contents($switch, "on\n");
        if ($to === 'off' && is_file($switch)) unlink($switch);
        echo $this->serverIsOn()
            ? "The server is on. The next release includes it, if CI ships it.\n"
            : "The server is off. The next release is the game alone.\n";
        if ($to !== null) echo "To publish that now, run retry.\n";
    }

    private function serverIsOn(): bool
    {
        return is_file($this->config['root'].'/state/server');
    }

    private function serverIsShipped(): bool
    {
        return trim($this->run(['git', '-C', $this->config['repository_path'], 'ls-tree', '--name-only', $this->artifact, 'server'], true)) === 'server';
    }

    /** A rollback can lead to either kind, whatever the switch says. */
    private function hasServer(string $id): bool
    {
        return is_file($this->config['root']."/releases/$id/bin/console");
    }

    /** Overridden in the tests, which run on computers without a MySQL driver. */
    protected function hasExtension(string $name): bool
    {
        return extension_loaded($name);
    }

    protected function preflight(): void
    {
        if (!filter_var(ini_get('allow_url_fopen'), FILTER_VALIDATE_BOOLEAN)) throw new RuntimeException('Enable allow_url_fopen for the HTTPS health check.');
        $this->run(['git', '--version']);
        $this->run(['tar', '--version']);
        // The check command comes here before it knows the artifact.
        if (!$this->serverIsOn() || ($this->artifact !== '' && !$this->serverIsShipped())) return;
        $this->step = 'checking what it needs';
        $settings = $this->config['root'].'/shared/.env.local';
        if (!is_file($settings)) throw new RuntimeException('shared/.env.local is missing. See "Set up a new server" in backend/README.md.');
        if ((fileperms($settings) & 0077) !== 0) throw new RuntimeException('Others can read shared/.env.local. Run chmod 600 on it.');
        if (PHP_VERSION_ID < 80300) throw new RuntimeException('It needs PHP 8.3.');
        foreach (['ctype', 'iconv', 'pdo_mysql'] as $name) {
            if (!$this->hasExtension($name)) throw new RuntimeException("PHP has no $name extension.");
        }
        $this->step = '';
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
        if (!$this->serverIsOn()) {
            parent::build($this->artifact, $id);
            return;
        }
        if (!$this->serverIsShipped()) {
            echo "The server is on, but CI doesn't ship it yet. This release is the game alone.\n";
            parent::build($this->artifact, $id);
            return;
        }
        $this->details = $this->config['root']."/logs/$id.log";
        $this->step = 'copying its files';
        $this->with(['custom_build_script' => __DIR__.'/build-server.sh'], fn () => parent::build($this->artifact, $id));
        $this->step = '';
    }

    protected function prepare(string $id): void
    {
        if (!$this->hasServer($id)) return;
        $this->step = 'linking its settings';
        $release = $this->config['root']."/releases/$id";
        if (!symlink($this->config['root'].'/shared/.env.local', "$release/.env.local")) throw new RuntimeException('Cannot link shared/.env.local.');
        // The database never goes back to an earlier version. So an earlier release has to work with the
        // newer tables, and a change that stopped halfway has to go on here. See backend/README.md.
        $this->step = 'changing the database';
        $this->run([$this->config['php_bin'], 'bin/console', 'doctrine:migrations:migrate', '--no-interaction', '--allow-no-migration'], false, $release);
        $this->step = 'preparing its cache';
        $this->run([$this->config['php_bin'], 'bin/console', 'cache:clear'], false, $release);
        $this->step = '';
    }

    /** The game must always be there. A release with the server has to answer for that as well. */
    protected function healthy(string $id, ?string $previous = null): bool
    {
        if (!parent::healthy($id, $previous)) return false;
        if (!$this->hasServer($id)) return true;
        if ($this->details === '') $this->details = $this->config['root'].'/logs/control.log'; // A rollback has no log of its own.
        $this->step = 'answering its first request';
        $healthy = $this->with(['health_mode' => 'symfony'], fn () => parent::healthy($id, $previous));
        if ($healthy) $this->step = '';
        return $healthy;
    }

    /** The shared controller reads its configuration at each step, so change it for one step only. */
    private function with(array $config, callable $step): mixed
    {
        $before = $this->config;
        $this->config = $config + $before;
        try {
            return $step();
        } finally {
            $this->config = $before;
        }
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

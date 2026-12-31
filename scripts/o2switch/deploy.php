<?php
/**
 * Deploys the artifacts that CI publishes to a deploy-* branch of this public repository.
 * CI moves that branch only after its tests pass, so the host needs no GitHub token, no Node
 * and no project sources. Everything else is the shared controller.
 * Run: php deploy.php /absolute/config.json COMMAND [RELEASE_ID]
 *      php deploy.php /absolute/config.json server [on|off|check|visitor]
 *
 * A release is the game alone until the host's owner runs "server on". After that, it also has the
 * server, if CI ships it. If the server part fails, the earlier release goes back online.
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
    /** Settled once for each release, before anything is built. */
    private bool $withServer = false;
    /** The release whose server was checked last, or nothing before that. */
    private string $checked = '';
    /** @var list<string> which releases answered the health requests since this was last emptied */
    private array $answered = [];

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
            match ($argument) {
                'check' => $this->checkServer(),
                'visitor' => $this->findProxy(),
                default => $this->switchServer($argument),
            };
            return;
        }
        try {
            parent::command($command, $argument);
        } catch (Throwable $failure) {
            if ($this->step === '') throw $failure;
            // Putting the earlier release back can fail too.
            $online = match ($this->online()) {
                '' => ' No release is online.',
                $this->checked => ' The release that failed is online.',
                default => ' The earlier release is online.',
            };
            throw new RuntimeException("The server part failed while $this->step: ".$failure->getMessage().$online
                .($this->details === '' ? '' : " The details are in $this->details.").$this->waysOn(), 0, $failure);
        }
        if ($command === 'poll' && $this->serverIsOn()) $this->reportCutOff();
    }

    /** The host stops a release that takes 15 minutes. That one can't say so itself, and no poll tries it again. */
    private function reportCutOff(): void
    {
        $root = $this->config['root'];
        // While another command runs, the state says the same about a release that is doing well.
        if (!is_file("$root/state/enabled") || !$lock = $this->lock()) return;
        $attempt = is_file("$root/state/state.json") ? (self::readJson("$root/state/state.json")['attempt'] ?? []) : [];
        $online = $this->online();
        fclose($lock);
        if (($attempt['status'] ?? '') !== 'building') return;
        throw new RuntimeException('The last release was cut off before it was ready.'
            .($attempt['id'] === $online ? ' It is online, but its last check never finished.' : ' The earlier release is online.')
            ." The details are in $root/logs/{$attempt['id']}.log.".$this->waysOn());
    }

    private function online(): string
    {
        $current = $this->config['root'].'/current';
        return is_link($current) ? basename(readlink($current)) : '';
    }

    /** @return resource|null the lock of the shared controller, until it is closed, or null if another command has it */
    private function lock()
    {
        $lock = fopen($this->config['root'].'/deploy.lock', 'c');
        return $lock && flock($lock, LOCK_EX | LOCK_NB) ? $lock : null;
    }

    private function waysOn(): string
    {
        return ' After a fix, run retry. To publish the game without the server instead, run this, then the same with retry: '
            .$this->config['php_bin'].' '.$this->config['root'].'/control/deploy.php '.$this->config['root'].'/control/config.json server off';
    }

    private function switchServer(?string $to): void
    {
        $switch = $this->config['root'].'/state/server';
        if (!in_array($to, ['on', 'off', null], true)) throw new RuntimeException('Say server on, server off, server check or server visitor.');
        if ($to !== null) {
            // A release that is being built must not change its kind halfway.
            if (!$lock = $this->lock()) throw new RuntimeException('Another deployment command is running, so the switch stays as it is. Try again in a minute.');
            // The file alone counts, whatever is in it. On a full disk, an empty one can still be made.
            $to === 'on' ? @touch($switch) : @unlink($switch);
            if ($this->serverIsOn() !== ($to === 'on')) throw new RuntimeException('Cannot write state/server, so the switch stays as it is.');
            fclose($lock);
        }
        echo $this->serverIsOn()
            ? "The server is on. The next release includes it, if CI ships it.\n"
            : "The server is off. The next release is the game alone.\n";
        if ($to !== null) echo "To publish that now, run retry.\n";
    }

    /** Tries this site's settings with the server that CI ships, whatever the switch says. It releases nothing. */
    private function checkServer(): void
    {
        $root = $this->config['root'];
        if (!$lock = $this->lock()) throw new RuntimeException('Another deployment command is running. Try again in a minute.');
        // What an interrupted command left behind. A release does the same.
        foreach (new FilesystemIterator("$root/builds") as $entry) self::removeTree($entry->getPathname());
        $this->head();
        if (!$this->serverIsShipped()) throw new RuntimeException("CI doesn't ship the server yet, so there is nothing to check.");
        $this->requireServerNeeds();
        $folder = "$root/builds/check-".bin2hex(random_bytes(4));
        mkdir($folder, 0700);
        try {
            $this->run(['git', '-C', $this->config['repository_path'], 'archive', '--format=tar', "--output=$folder/server.tar", "$this->artifact:server"]);
            $this->run(['tar', '-xf', "$folder/server.tar", '-C', $folder]);
            if (!symlink("$root/shared/.env.local", "$folder/.env.local")) throw new RuntimeException('Cannot link shared/.env.local.');
            // The answer is for the person at the terminal, so it doesn't go to the log.
            $check = proc_open([$this->config['php_bin'], 'bin/console', 'app:check'], [1 => ['pipe', 'w'], 2 => ['redirect', 1]], $pipes, $folder, ['PATH' => (string) getenv('PATH')]);
            echo stream_get_contents($pipes[1]);
            if (proc_close($check) !== 0) throw new RuntimeException('The server is not ready yet. Nothing has changed on this site.');
        } finally {
            self::removeTree($folder);
            fclose($lock);
        }
    }

    /** Whether the server sees each visitor's own address. It needs no lock, because it changes nothing and can take minutes. */
    private function findProxy(): void
    {
        $release = $this->config['root'].'/releases/'.$this->online();
        if (!is_file("$release/src/Command/VisitorCommand.php")) throw new RuntimeException('The server is not online, or it is too old for this.');
        $command = proc_open([$this->config['php_bin'], 'bin/console', 'app:visitor'], [1 => STDOUT, 2 => STDERR], $pipes, $release, ['PATH' => (string) getenv('PATH')]);
        if (proc_close($command) !== 0) throw new RuntimeException('Keep accounts closed until this is settled.');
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

    /** Both are overridden in the tests, which run on computers without a MySQL driver. */
    protected function hasExtension(string $name): bool
    {
        return extension_loaded($name);
    }

    protected function phpVersion(): int
    {
        return PHP_VERSION_ID;
    }

    protected function preflight(): void
    {
        if (!filter_var(ini_get('allow_url_fopen'), FILTER_VALIDATE_BOOLEAN)) throw new RuntimeException('Enable allow_url_fopen for the HTTPS health check.');
        $this->run(['git', '--version']);
        $this->run(['tar', '--version']);
        // The check command comes here before it knows the artifact.
        $this->withServer = $this->serverIsOn() && ($this->artifact === '' || $this->serverIsShipped());
        if (!$this->withServer) return;
        $this->step = 'checking what it needs';
        $this->requireServerNeeds();
        $this->step = '';
    }

    private function requireServerNeeds(): void
    {
        $settings = $this->config['root'].'/shared/.env.local';
        if (!is_file($settings)) throw new RuntimeException('shared/.env.local is missing. See "Set up a new server" in backend/README.md.');
        if ((fileperms($settings) & 0077) !== 0) throw new RuntimeException('Others can read shared/.env.local. Run chmod 600 on it.');
        if ($this->phpVersion() < 80300) throw new RuntimeException('It needs PHP 8.3.');
        foreach (['ctype', 'iconv', 'pdo_mysql'] as $name) {
            if (!$this->hasExtension($name)) throw new RuntimeException("PHP has no $name extension.");
        }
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
        if (!$this->withServer) {
            if ($this->serverIsOn()) echo "The server is on, but CI doesn't ship it yet. This release is the game alone.\n";
            parent::build($this->artifact, $id);
            return;
        }
        $this->details = $this->config['root']."/logs/$id.log";
        $this->step = 'copying its files';
        $this->with(['custom_build_script' => $this->config['root'].'/control/build-server.sh'], fn () => parent::build($this->artifact, $id));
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
        $this->console($release, 'doctrine:migrations:migrate', '--no-interaction', '--allow-no-migration');
        $this->step = 'preparing its cache';
        $this->console($release, 'cache:clear');
        $this->step = '';
    }

    /**
     * With an empty environment, so that only the settings file counts, as for the website. run() would set
     * APP_ENV and APP_DEBUG, and hide a mistake in them until the database has changed.
     */
    private function console(string $release, string ...$words): void
    {
        try {
            $this->run(['env', '-i', 'PATH='.getenv('PATH'), $this->config['php_bin'], 'bin/console', ...$words], false, $release);
        } catch (RuntimeException $failure) {
            throw new RuntimeException("bin/console $words[0] failed.", 0, $failure);
        }
    }

    /** The game must always be there. A release with the server has to answer for that as well. */
    protected function healthy(string $id, ?string $previous = null): bool
    {
        if (!$this->hasServer($id)) return parent::healthy($id, $previous);
        // The server brings its own .htaccess, so it can also stop the game from loading.
        $this->step = 'answering its first request';
        $this->checked = $id;
        if ($this->details === '') $this->details = $this->config['root'].'/logs/control.log'; // A rollback has no log of its own.
        $log = $this->config['root']."/releases/$id/var/error.log";
        $known = is_file($log) ? filesize($log) : 0;
        if (parent::healthy($id, $previous) && $this->serverAnswers($id, $previous)) {
            $this->step = '';
            return true;
        }
        $this->keepErrors($log, $known);
        return false;
    }

    /**
     * PHP can go on answering from an older release for a while. The shared controller waits for that only if it's
     * the release just before. It can also be one that failed a minute ago, or one from before the game alone. So
     * only an answer from the new release itself settles it. That server may have needed a moment, so it gets one
     * full round of tries.
     */
    private function serverAnswers(string $id, ?string $previous): bool
    {
        $deadline = $this->healthNow() + $this->config['health_stale_timeout_seconds'];
        do {
            $this->answered = [];
            $rest = (int) ceil($deadline - $this->healthNow());
            if ($this->with(['health_mode' => 'symfony', 'health_stale_timeout_seconds' => $rest], fn () => parent::healthy($id, $previous))) return true;
        } while (array_unique($this->answered) !== [$id] && $this->healthNow() < $deadline);
        return false;
    }

    protected function healthRequest(string $path, int $limit): array
    {
        $answer = $this->ask($path, $limit);
        $this->answered[] = $answer['release'];
        return $answer;
    }

    /** Overridden in the tests, which have no web server. */
    protected function ask(string $path, int $limit): array
    {
        return parent::healthRequest($path, $limit);
    }

    /**
     * A failed release is deleted, and its own log with it. Only what this check added counts, and at most its
     * last 32 KB. Players can already have used the release, so whatever has an @ in it is left out, and so is the
     * name of a session, which would let anyone in as that player.
     */
    private function keepErrors(string $log, int $known): void
    {
        clearstatcache(true, $log);
        if (!is_file($log) || filesize($log) <= $known) return;
        $from = max($known, filesize($log) - 32768);
        $errors = file_get_contents($log, false, null, $from);
        // The cut can go through the middle of something that has to be left out, so that line goes as a whole.
        if ($from > $known) $errors = (string) strstr($errors, "\n");
        file_put_contents($this->details, "The server's own log:\n".preg_replace(['/(?<!\S)[^\s@]*+@\S*/', '/sess_[A-Za-z0-9,-]+/'], '[left out]', $errors)."\n", FILE_APPEND);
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

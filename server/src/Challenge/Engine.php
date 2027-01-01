<?php

namespace App\Challenge;

use App\Site;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;

/**
 * Starts Node with the game's own engine, once for each flight. Only app:work and app:check use it, never a request.
 *
 * Each race has its folder in shared/challenge, with the cave and with the engine that the race began with. So neither
 * a release nor a rollback changes a race. The cave is a secret until the month ends:
 *  - PHP never reads it. Node opens it in the folder where it starts, and that folder isn't among its arguments.
 *  - What Node says about an error is thrown away. The words here are the server's own.
 *  - The brain and the flight go through pipes. Node cannot write files. A host with a zero hard core limit may still receive a filtered crash report.
 *  - Node itself opens only the script and the folder where it starts. This is a second layer. It doesn't cover the network.
 */
final class Engine
{
    /** Where o2switch has it. See docs/phase-0.md. NODE_BIN is for other hosts. */
    private const NODE = '/opt/alt/alt-nodejs24/root/usr/bin/node';
    /** It ends a flight by the clock, and goes on counting if something kills PHP. The host's job runs under it too. */
    private const GUARD = '/usr/bin/timeout';
    /** Drop PHP's files and connections before starting Node. If Linux can't list them, nothing starts. */
    private const CLOSE_FILES = 'set -e; [[ -e /proc/self/fd/0 ]]; for file in /proc/self/fd/*; do n=${file##*/}; ((n < 3)) || exec {n}>&-; done;';
    /** The filter belongs to this process and survives exec. Require Linux to confirm it before handing over to Node. */
    private const FILTER = 'printf 0 > /proc/self/coredump_filter; read -r mask < /proc/self/coredump_filter; [[ $mask == 00000000 ]];';
    /** It sets the limits and then becomes Node. If it can't set one, it ends, so nothing ever starts without them. */
    private const LIMITER = '/usr/bin/prlimit';
    /** Of computing time, and the same again by the clock. A flight needs a fifth of one. */
    private const SECONDS = 10;
    /** Node reserves 600 million at its start and uses little of it. A flight needs 60 million in all. */
    private const BYTES = 1_000_000_000;
    /** Megabytes for JavaScript, then pages of 64 KB for the engine. So 64 MB each. */
    private const MEMORY = ['--max-old-space-size=64', '--wasm-max-mem-pages=1024'];
    /** Without more, it opens no file, starts no program and no other thread. The dot is the folder where it starts. */
    private const LOCKED_IN = ['--permission', '--allow-fs-read=.'];
    /** More than the longest flight can say. */
    private const MOST = 1_000_000;
    /** Seconds to find out what is missing if Node can't start. */
    private const TO_ASK = 3;

    public readonly bool $filteredCrashReports;

    public function __construct(
        private readonly Site $site,
        #[Autowire('%kernel.project_dir%')] private readonly string $release,
        #[Autowire(env: 'NODE_BIN')] private readonly string $node = '',
        private readonly int $seconds = self::SECONDS,
    ) {
        // Linux can pipe a crash report to a program even at zero. One byte stops that, but some hosts
        // forbid raising the hard limit from zero. Only that case needs the filter. PHP may lack ext-posix.
        $this->filteredCrashReports = \function_exists('posix_getrlimit')
            ? 0 === (posix_getrlimit()['hard core'] ?? null)
            : 1 === preg_match('/^Max core file size +0 +0 +bytes *$/m', (string) @file_get_contents('/proc/self/limits'));
    }

    /** @throws CantFly */
    public function fly(Uuid $race, #[\SensitiveParameter] string $brain): Flight|NoFlight
    {
        $folder = "{$this->site->races}/$race";
        if (!is_dir($folder) || 0 !== (fileperms($folder) & 0077)) {
            throw new CantFly('Its folder in shared/challenge is missing, or others may open it.');
        }
        $lines = $this->start($folder, $brain);
        if ('ready' !== array_shift($lines)) {
            throw new CantFly($this->whatIsMissing() ?? 'Node starts, but a file in its folder in shared/challenge is missing or broken.');
        }

        return ['refused'] === $lines ? NoFlight::Refused : Flight::read($lines) ?? NoFlight::BrokeOff;
    }

    /**
     * Three flights that hold no secret, with the engine of this release.
     *
     * @return array{node: string, seconds: float, megabytes: int}
     *
     * @throws CantFly
     */
    public function practice(): array
    {
        $folder = "$this->release/engine";
        if (!is_file("$folder/practice.txt")) {
            throw new CantFly('This server came without the engine.');
        }
        $began = hrtime(true);
        $said = json_decode($this->start($folder, '', 'practice')[0] ?? '', true)
            ?? throw new CantFly($this->whatIsMissing() ?? "Node starts, but it can't run the engine.");
        if ($said['digest'] !== trim(file_get_contents("$folder/practice.txt"))) {
            throw new CantFly("Node {$said['node']} doesn't calculate like the game.");
        }

        return ['node' => $said['node'], 'seconds' => (hrtime(true) - $began) / 1e9, 'megabytes' => intdiv($said['kilobytes'], 1000)];
    }

    /** Why Node said nothing. It's asked only then, because each answer costs another start. */
    private function whatIsMissing(): ?string
    {
        return match (true) {
            !self::mayStartPrograms() => 'PHP may not start other programs here. See disable_functions in its settings.',
            ['1'] !== self::run([...$this->limits(), '/bin/cat'], '/', "1\n", self::TO_ASK) => $this->filteredCrashReports
                ? "The server couldn't apply the flight limits and verify the crash report filter. No flight starts."
                : "The host doesn't let the server limit the time and the memory of a flight. Without limits, none starts.",
            !is_executable($this->node()) => '' === $this->node ? 'There is no Node 24 where o2switch has it. NODE_BIN can name another place.' : 'There is no Node at NODE_BIN.',
            ['1'] !== self::run([...$this->limits(), $this->node(), ...self::MEMORY, ...self::LOCKED_IN, '-p', '1'], '/', '', self::TO_ASK) => "Node is there, but it can't start within its limits. It has to be Node 24.",
            default => null,
        };
    }

    /** @return list<string> the lines that Node said */
    private function start(string $folder, #[\SensitiveParameter] string $input, string ...$arguments): array
    {
        if (!self::mayStartPrograms()) {
            return [];
        }
        // One at a time, also if the owner starts app:check meanwhile. The guard inherits this lock, but Node doesn't. So
        // it stays until the flight is over, even if something kills PHP before that, and no bot can keep it.
        is_dir($this->site->shared) || @mkdir($this->site->shared, 0700, true);
        if (!$lock = @fopen("{$this->site->shared}/flight", 'c')) {
            throw new CantFly("The server can't write in its shared folder.");
        }
        flock($lock, \LOCK_EX);
        $script = "$this->release/bin/fly.mjs";
        try {
            return self::run([...$this->limits(), $this->node(), ...self::MEMORY, ...self::LOCKED_IN, "--allow-fs-read=$script", $script, ...$arguments], $folder, $input, $this->seconds);
        } finally {
            flock($lock, \LOCK_UN);
        }
    }

    /**
     * @param list<string> $command
     *
     * @return list<string> every line that it finished
     */
    private static function run(array $command, string $folder, #[\SensitiveParameter] string $input, int $seconds): array
    {
        $end = hrtime(true) + $seconds * 1_000_000_000;
        // With an empty environment, so Node learns no setting.
        $process = @proc_open($command, [['pipe', 'r'], ['pipe', 'w'], ['file', '/dev/null', 'w']], $pipes, $folder, []);
        if (!$process) {
            return [];
        }
        stream_set_blocking($pipes[0], false);
        $said = '';
        while (!feof($pipes[1]) && \strlen($said) < self::MOST && 0 < $rest = intdiv($end - hrtime(true), 1000)) {
            if ('' === $input && \is_resource($pipes[0])) {
                fclose($pipes[0]); // Node waits for this end.
            }
            [$reads, $writes, $others] = [[$pipes[1]], '' === $input ? [] : [$pipes[0]], []];
            if (!stream_select($reads, $writes, $others, intdiv($rest, 1_000_000), $rest % 1_000_000)) {
                break;
            }
            if ($writes) {
                $taken = @fwrite($pipes[0], $input);
                $input = false === $taken ? '' : substr($input, $taken); // It fails if the program has just ended.
            }
            $said .= $reads ? fread($pipes[1], 65_536) : '';
        }
        proc_terminate($process); // The guard passes this on to Node. It wouldn't get the chance to pass on a KILL.
        proc_close($process);

        return \array_slice(explode("\n", $said), 0, -1);
    }

    /** @return list<string> */
    private function limits(): array
    {
        $filter = $this->filteredCrashReports ? self::FILTER : '';

        return [
            // PHP's own clock comes first. In the foreground, the guard and Node stay with the job. So whatever ends all of that ends them.
            self::GUARD, '--foreground', '--signal=KILL', (string) ($this->seconds + 1),
            '/bin/bash', '-c', self::CLOSE_FILES.$filter.'exec -c "$@"', 'bash',
            self::LIMITER, "--cpu=$this->seconds", '--data='.self::BYTES, '--fsize=0', $this->filteredCrashReports ? '--core=0' : '--core=1',
        ];
    }

    private function node(): string
    {
        return $this->node ?: self::NODE;
    }

    private static function mayStartPrograms(): bool
    {
        return \function_exists('proc_open') && \function_exists('proc_terminate') && \function_exists('proc_close');
    }
}

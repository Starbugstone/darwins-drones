<?php
/**
 * Releases with and without the server, through the real deploy.php and Git. The server is a stand-in
 * that fails when a test asks it to. No network, database or web server.
 */
declare(strict_types=1);
require __DIR__.'/../../scripts/o2switch/deploy.php';

function verify(bool $condition, string $message): void {
    if (!$condition) throw new RuntimeException($message);
}
class LocalDeployer extends ArtifactDeployer
{
    public array $extensions = ['ctype', 'iconv', 'pdo_mysql'];
    public int $php = 80338;
    public array $asked = [];
    /** Runs while this command holds the lock, at its first health request. */
    public ?Closure $meanwhile = null;
    /** Runs once the release has settled whether it gets the server. */
    public ?Closure $settled = null;
    /** For the first seconds of a check, PHP answers from this older release. */
    public string $stale = '';
    /** After those first seconds, PHP answers from this one for good. */
    public string $lingering = '';
    /** Until this second, the new release itself answers with a fault. */
    public float $faulty = 0;
    public float $clock = 0;
    protected function preflight(): void { parent::preflight(); if ($this->settled) ($this->settled)(); }
    protected function phpVersion(): int { return $this->php; }
    protected function hasExtension(string $name): bool { return in_array($name, $this->extensions, true); }
    protected function run(array $command, bool $capture = false, ?string $cwd = null): string {
        if (array_slice($command, 3) === ['remote', 'get-url', 'origin']) return 'https://github.com/owner/repo.git';
        return parent::run($command, $capture, $cwd);
    }
    /** Answers from the live folder, as Apache and PHP would. */
    protected function ask(string $path, int $limit): array {
        $path = strtok($path, '?');
        $this->asked[] = $path;
        if ($meanwhile = $this->meanwhile) { $this->meanwhile = null; $meanwhile(); }
        $root = $this->config['root'];
        $public = "$root/current/public";
        $release = trim(file_get_contents("$public/release.txt"));
        // Apache refuses every address below a folder whose .htaccess it can't read.
        if (str_contains(file_get_contents("$public/.htaccess"), 'broken')) return ['status' => 500, 'body' => 'Internal Server Error', 'release' => ''];
        if ($path !== '/api/health') return ['status' => 200, 'body' => file_get_contents($public.($path === '/' ? '/index.html' : $path)), 'release' => ''];
        if (!is_file("$public/index.php")) return ['status' => 404, 'body' => '', 'release' => ''];
        if ($this->stale !== '' && $this->clock < 100) return ['status' => 200, 'body' => '{"status":"ok"}', 'release' => $this->stale];
        if ($this->lingering !== '') return ['status' => 200, 'body' => '{"status":"ok"}', 'release' => $this->lingering];
        if ($this->clock < $this->faulty) return ['status' => 503, 'body' => '{"error":{}}', 'release' => $release];
        if (is_file("$root/shared/sick")) {
            if (!is_dir("$root/current/var")) mkdir("$root/current/var");
            file_put_contents("$root/current/var/error.log", file_get_contents("$root/shared/sick"), FILE_APPEND);
        }
        return is_file("$root/shared/sick") ? ['status' => 503, 'body' => '{"error":{}}', 'release' => $release] : ['status' => 200, 'body' => '{"status":"ok"}', 'release' => $release];
    }
    protected function healthPause(int $seconds): void { $this->clock += $seconds; }
    protected function healthNow(): float { return $this->clock; }
}

$home = sys_get_temp_dir().'/server-deploy-test-'.bin2hex(random_bytes(6));
$root = "$home/site";
$checkout = "$home/checkout";
$origin = "$home/origin";
mkdir("$root/control", 0700, true);
umask(0027); // deploy.php's own entry point sets this.
$git = function (string ...$words) use ($origin): string {
    exec('git -C '.escapeshellarg($origin).' -c user.name=Fixture -c user.email=fixture@example.com '.implode(' ', array_map(escapeshellarg(...), $words)).' 2>&1', $lines, $exit);
    verify($exit === 0, implode("\n", $lines));
    return implode("\n", $lines);
};
/** Puts an artifact on the deploy branch, as CI does. @return string its source commit */
$ship = function (array $server = []) use ($origin, $git): string {
    static $count = 0;
    $source = sprintf('%040x', ++$count);
    HostingDeployer::removeTree("$origin/server");
    $files = ['public/index.html' => "<html>game $count", 'public/.htaccess' => '# game', "public/assets/index-$count.js" => 'game', 'source.json' => json_encode(['branch' => 'develop', 'commit' => $source])];
    HostingDeployer::removeTree("$origin/public");
    foreach ($files + $server as $path => $text) {
        if (!is_dir(dirname("$origin/$path"))) mkdir(dirname("$origin/$path"), 0755, true);
        str_starts_with($text, 'link:') ? symlink(substr($text, 5), "$origin/$path") : file_put_contents("$origin/$path", $text);
    }
    $git('add', '-A', '-f');
    $git('commit', '-qm', "Artifact $count");
    return $source;
};
$server = [
    'server/.env' => 'APP_ENV=prod',
    'server/src/Kernel.php' => '<?php',
    'server/public/.htaccess' => '# game and server',
    'server/public/index.php' => '<?php',
    'server/bin/console' => <<<'CONSOLE'
        <?php
        $shared = dirname(__DIR__, 3).'/shared';
        file_put_contents("$shared/ran", $argv[1]."\n", FILE_APPEND);
        // Otherwise a mistake in the settings file would only show on the website, after the database has changed.
        if (getenv('APP_ENV') !== false || getenv('APP_DEBUG') !== false) { fwrite(STDERR, "The settings file must decide\n"); exit(1); }
        // It must find the host's settings by itself. This one stands for a value that nobody may see.
        if (!str_contains(file_get_contents(dirname(__DIR__).'/.env.local'), 'marmalade')) exit(1);
        if ($argv[1] === 'app:check') {
            echo "Database: ok.\n";
            // Nothing else may run meanwhile, because a release empties the folder that this runs in.
            if (flock(fopen(dirname($shared).'/deploy.lock', 'c'), LOCK_EX | LOCK_NB)) echo "The check holds no lock.\n";
        }
        if ($argv[1] === 'app:visitor') {
            echo "Open this address.\n";
            // The owner can take minutes, and releases go on meanwhile.
            if (!flock(fopen(dirname($shared).'/deploy.lock', 'c'), LOCK_EX | LOCK_NB)) echo "It holds the lock.\n";
        }
        if (is_file("$shared/fail") && file_get_contents("$shared/fail") === $argv[1]) { fwrite(STDERR, "Stand-in failure\n"); exit(1); }
        CONSOLE,
];
try {
    exec('git init -q --initial-branch=deploy-preprod '.escapeshellarg($origin));
    $first = $ship();
    exec('git clone -q '.escapeshellarg($origin).' '.escapeshellarg($checkout));
    $config = ['root' => $root, 'repository_path' => $checkout, 'github_repository' => 'owner/repo', 'branch' => 'deploy-preprod', 'source_branch' => 'develop',
        'php_bin' => PHP_BINARY, 'url' => 'https://demo.example.com', 'keep_releases' => 3, 'profile' => 'custom', 'custom_build_script' => "$root/control/build.sh", 'health_mode' => 'static'];
    foreach (['build.sh', 'build-server.sh'] as $script) copy(__DIR__."/../../scripts/o2switch/$script", "$root/control/$script");
    // The host runs its own copy of the scripts, not the one beside deploy.php.
    file_put_contents("$root/control/build-server.sh", "echo installed > \"\$2/src/copied-by\"\n", FILE_APPEND);
    $live = fn (): string => basename(readlink("$root/current"));
    $holds = fn (): array => array_values(array_diff(scandir("$root/current/"), ['.', '..']));
    $public = fn (string $file): string => file_get_contents("$root/current/public/$file");
    $extensions = ['ctype', 'iconv', 'pdo_mysql'];
    $asked = [];
    $waited = 0;
    $with_these = [];
    /** @return string what the command prints, or why it failed */
    $control = function (string ...$words) use ($config, &$extensions, &$asked, &$waited, &$with_these): string {
        // Every run on the host is a new process.
        $deployer = new LocalDeployer($config);
        $deployer->extensions = $extensions;
        foreach ($with_these as $name => $value) $deployer->$name = $value;
        $with_these = [];
        ob_start();
        try { $deployer->command(...$words); } catch (RuntimeException $failure) { echo 'FAILED '.$failure->getMessage(); }
        $asked = array_values(array_unique($deployer->asked));
        $waited = $deployer->clock;
        return trim(ob_get_clean());
    };
    /** @return string the file with the details, or nothing if there is none */
    $failed = function (string $said, string $why, string $online) use ($live, $root, $config): string {
        verify(str_starts_with($said, "FAILED The server part failed while $why"), "Expected a failure while $why, got: $said");
        verify(!str_contains($said, "\n") && str_ends_with($said, "$root/control/deploy.php $root/control/config.json server off"), 'The failure must be one line that ends with the way back');
        verify(!str_contains($said, 'marmalade'), 'The failure must not show a setting');
        verify($live() === $online, 'The earlier release must stay online');
        $details = preg_match('~ The details are in (\S+/logs/\S+\.log)\. ~', $said, $log) ? $log[1] : '';
        verify($details === '' ? str_starts_with($why, 'checking') : is_file($details), "The failure must name the file with the details: $said");
        if ($why === 'changing the database') verify(str_contains(file_get_contents($details), 'Stand-in failure'), 'The details must be in that file');
        return $details;
    };

    // Off is the default, whatever CI ships.
    $control('enable');
    $control('poll');
    verify(str_starts_with($live(), $first) && $holds() === ['deployment.json', 'public'], 'The first release must be the game alone');
    verify($control('server') === 'The server is off. The next release is the game alone.', 'The switch must be off at first');
    $source = $ship($server);
    $control('poll');
    verify(str_starts_with($live(), $source) && $holds() === ['deployment.json', 'public'] && $public('.htaccess') === '# game' && !is_file("$root/current/public/index.php"), 'With the switch off, only the game may be published');
    verify(!is_file("$root/shared/ran") && $asked === ['/release.txt', '/'], 'With the switch off, nothing of the server may run');
    $static = $live();

    // The owner can try the settings before anything is switched on.
    verify($control('server', 'check') === 'FAILED shared/.env.local is missing. See "Set up a new server" in backend/README.md.', 'The check must say what is missing');
    $settings = "$root/shared/.env.local";
    file_put_contents($settings, "DATABASE_NAME='marmalade'\n");
    chmod($settings, 0600);
    // The host stopped an earlier check halfway.
    mkdir("$root/builds/check-00000000/server", 0700, true);
    verify($control('server', 'check') === 'Database: ok.', 'The check must show what the server found');
    verify(!glob("$root/builds/*"), 'The check must clear what an interrupted one left behind');
    file_put_contents("$root/shared/fail", 'app:check');
    verify($control('server', 'check') === "Database: ok.\nStand-in failure\nFAILED The server is not ready yet. Nothing has changed on this site.", 'The check must fail with the server');
    verify(file("$root/shared/ran", FILE_IGNORE_NEW_LINES) === ['app:check', 'app:check'] && $live() === $static && !glob("$root/builds/*") && !is_file("$root/state/server"), 'The check must change nothing and leave nothing behind');
    foreach (['fail', 'ran', '.env.local'] as $file) unlink("$root/shared/$file");

    // On, but not ready. Each poll says so, and the first one after the repair publishes.
    verify(str_starts_with($control('server', 'maybe'), 'FAILED Say server on'), 'Only on and off are switches');
    verify(str_starts_with($control('server', 'on'), 'The server is on.'), 'The switch must say what it does');
    $source = $ship($server);
    $failed($control('poll'), 'checking what it needs: shared/.env.local is missing.', $static);
    file_put_contents($settings, "DATABASE_NAME='marmalade'\n");
    chmod($settings, 0644);
    $failed($control('poll'), 'checking what it needs: Others can read shared/.env.local.', $static);
    chmod($settings, 0600);
    $extensions = ['ctype', 'iconv'];
    $failed($control('check'), 'checking what it needs: PHP has no pdo_mysql extension.', $static);
    $extensions[] = 'pdo_mysql';
    $with_these = ['php' => 80230];
    $failed($control('check'), 'checking what it needs: It needs PHP 8.3.', $static);
    $said = $control('poll');
    $with = $live();
    verify(str_starts_with($with, $source), "The release must go out once the settings are there, got: $said");
    verify($holds() === ['.env', '.env.local', 'bin', 'deployment.json', 'public', 'src'], 'The release must hold the server: '.implode(' ', $holds()));
    verify(readlink("$root/current/.env.local") === $settings, 'The release must use the shared settings');
    verify(is_file("$root/current/src/copied-by"), 'The installed script must copy the server');
    verify($public('.htaccess') === '# game and server' && str_starts_with($public('index.html'), '<html>game') && trim($public('release.txt')) === $with, 'The public folder must hold the game with the server\'s rules');
    verify(count(glob("$root/current/public/assets/*")) === 1, 'The public folder must hold the game\'s script');
    verify(file("$root/shared/ran", FILE_IGNORE_NEW_LINES) === ['doctrine:migrations:migrate', 'cache:clear'], 'The database must change before anything else runs');
    verify($asked === ['/release.txt', '/', '/api/health'], 'Both the game and the server must answer');
    foreach (['bin/console' => 0640, 'src' => 0750, 'public' => 0755, 'public/index.html' => 0644, 'public/index.php' => 0644] as $path => $mode) {
        verify((fileperms("$root/current/$path") & 0777) === $mode, sprintf('%s has mode %o', $path, fileperms("$root/current/$path") & 0777));
    }

    // A failure holds the game back, says so once, and has two ways out.
    foreach (['doctrine:migrations:migrate' => 'changing the database', 'cache:clear' => 'preparing its cache'] as $command => $step) {
        file_put_contents("$root/shared/fail", $command);
        $source = $ship($server);
        $failed($control('poll'), $step, $with);
        verify($control('poll') === '', 'The same commit must not be tried again by itself');
        verify(count(glob("$root/releases/*")) === 3 && !glob("$root/builds/*"), 'A failed release must leave nothing behind');
    }
    unlink("$root/shared/fail");

    // The host can also stop a release halfway. Then only the state knows.
    $state = json_decode(file_get_contents("$root/state/state.json"), true);
    $cutOff = ['attempt' => ['status' => 'building'] + $state['attempt']] + $state;
    file_put_contents("$root/state/state.json", json_encode($cutOff));
    foreach ([1, 2] as $poll) {
        $said = $control('poll');
        verify(str_starts_with($said, 'FAILED The last release was cut off before it was ready. The earlier release is online.') && str_contains($said, "/logs/{$state['attempt']['id']}.log.") && str_ends_with($said, 'server off'), "Every poll must say that a release was cut off, got: $said");
    }
    $control('disable');
    verify($control('poll') === '', 'While polling is off, a poll must say nothing');
    $control('enable');
    // It can also stop one during the last check. Then that release is the one online.
    $cutOff['attempt']['id'] = $with;
    file_put_contents("$root/state/state.json", json_encode($cutOff));
    verify(str_starts_with($said = $control('poll'), 'FAILED The last release was cut off before it was ready. It is online, but its last check never finished.'), "A release that is online unchecked must be named as that, got: $said");
    $control('server', 'off');
    verify($control('poll') === '', 'Without the server, a poll says what it always said');
    $control('server', 'on');
    file_put_contents("$root/state/state.json", json_encode($state));

    // Its own log is deleted with the release, so the reason has to be in the file that stays.
    $filler = str_repeat("[31-Dec-2026 12:00:00 UTC] Something else\n", 1200);
    file_put_contents("$root/shared/sick", "An old line\n{$filler}Access denied for user 'marmalade'@'localhost'. Duplicate entry 'pip@example.test' for key 'email'. No such file: missing.php\nsession_start(): open(/sessions/sess_marmalade4,-5, O_RDWR) failed: Permission denied (13)\n");
    $log = $failed($control('retry'), 'answering its first request: Health check failed; prior code restored.', $with);
    $details = file_get_contents($log);
    verify($waited < 20.0, "A server that reports its own fault must not hold the game up for $waited seconds");
    verify(str_contains($details, 'open(/sessions/[left out] O_RDWR) failed: Permission denied'), 'The details must not name a session that works');
    verify(str_contains($details, 'No such file: missing.php') && str_contains($details, 'Access denied for user [left out]'), "The details must say what went wrong in the server: $log");
    verify(!str_contains($details, 'marmalade') && !str_contains($details, 'pip@') && !str_contains($details, 'example.test'), 'The details must hold no address');
    verify(!str_contains($details, 'An old line') && strlen($details) < 60_000, 'The details must stay short: '.strlen($details));
    // The cut can fall inside what has to be left out. The rest of the name would then look like any other word.
    $rest = "s_marmalade4, O_RDWR) failed\n";
    file_put_contents("$root/shared/sick", 'open(/sessions/ses'.$rest.str_pad("The last line\n", 32768 - strlen($rest), "Something else\n", STR_PAD_LEFT));
    $details = file_get_contents($failed($control('retry'), 'answering its first request', $with));
    verify(str_contains($details, 'The last line') && !str_contains($details, 'marmalade'), 'The details must not start in the middle of a line');
    verify(str_starts_with($control('server', 'off'), 'The server is off.'), 'The way back must work');
    $control('retry');
    verify(str_starts_with($live(), $source) && $holds() === ['deployment.json', 'public'], 'After server off and retry, the same game must be online without the server');
    $alone = $live();
    unlink("$root/shared/sick");
    $control('server', 'on');
    $control('retry');
    verify(str_starts_with($live(), $source) && $holds() !== ['deployment.json', 'public'], 'After a repair, retry must publish the server');

    // Another command can run at the same time, by cron or by hand.
    $heard = [];
    $with_these = ['meanwhile' => function () use (&$heard, $control) {
        foreach ([['poll'], ['poll'], ['server', 'off'], ['server', 'on'], ['server', 'check']] as $words) $heard[] = $control(...$words);
    }];
    $said = $control('retry');
    verify(str_starts_with($said, 'Deployed') && $heard[0] === 'Another deployment command holds the lock; skipping.' && $heard[1] === $heard[0], 'A poll during a release must only say that it skips: '.implode(' | ', $heard));
    verify(str_starts_with($heard[2], 'FAILED Another deployment command is running') && $heard[3] === $heard[2] && is_file("$root/state/server"), 'The switch must not change during a release: '.$heard[2]);
    verify($heard[4] === 'FAILED Another deployment command is running. Try again in a minute.', 'A check must not run during a release: '.$heard[4]);
    // Not even if somebody changes it by hand. The checks before the build belong to one kind of release.
    $control('server', 'off');
    $with_these = ['settled' => fn () => touch("$root/state/server")];
    $control('retry');
    verify($holds() === ['deployment.json', 'public'], 'A release without the checks for the server must not get one');
    $alone = $live();
    unlink("$root/state/server");
    mkdir("$root/state/server");
    verify(str_starts_with($said = $control('server', 'on'), 'FAILED Cannot write state/server'), "The switch must say when it can't change, got: $said");
    rmdir("$root/state/server");
    // The disk is full, so the file can be made but not written. This is the real script, in a process that may write nothing.
    file_put_contents("$root/control/config.json", json_encode($config));
    chmod("$root/control/config.json", 0600);
    $real = fn (string ...$words): string => implode(' ', array_map(escapeshellarg(...), [PHP_BINARY, __DIR__.'/../../scripts/o2switch/deploy.php', "$root/control/config.json", ...$words])).' 2>&1';
    $said = (string) shell_exec("bash -c 'trap \"\" XFSZ; ulimit -f 0; exec \"\$@\"' _ ".$real('server', 'on'));
    verify(str_starts_with($said, 'The server is on.') && is_file("$root/state/server"), "On a full disk, the switch must do what it says, got: $said");

    // PHP still answers from the last release with the server, and the one just before had none.
    $control('server', 'on');
    $with_these = ['stale' => $with];
    $said = $control('retry');
    verify(str_starts_with($said, 'Deployed') && $holds() !== ['deployment.json', 'public'], "A release must wait until PHP no longer answers from an old one, got: $said");
    $with = $live();

    // The owner looks for a proxy. The server's words have to appear while it waits, so they go past this script.
    $too_old = 'The server is not online, or it is too old for this.';
    verify($control('server', 'visitor') === "FAILED $too_old", 'A server without this command must be told apart');
    mkdir("$root/current/src/Command");
    touch("$root/current/src/Command/VisitorCommand.php");
    verify(shell_exec($real('server', 'visitor')) === "Open this address.\n", 'The owner must see what the server says, and releases must go on');
    file_put_contents("$root/shared/fail", 'app:visitor');
    exec($real('server', 'visitor'), $lines, $exit);
    verify($exit !== 0 && count($lines) === 3 && str_ends_with($lines[2], ' Keep accounts closed until this is settled.'), 'The owner must know what to do: '.implode(' | ', $lines));
    unlink("$root/shared/fail");

    // Back and forth between both kinds.
    $control('rollback', $alone);
    verify($live() === $alone && $asked === ['/release.txt', '/'], 'A rollback to the game alone must not ask for the server');
    verify($control('server', 'visitor') === "FAILED $too_old", 'The game alone has no such command');
    $control('rollback', $with);
    verify($live() === $with && $asked === ['/release.txt', '/', '/api/health'], 'A rollback to a release with the server must ask for it');
    file_put_contents("$root/shared/sick", "New fault\n");
    mkdir("$root/current/var");
    file_put_contents("$root/current/var/error.log", "Old fault\n"); // A release that was online for a while has a history.
    $control('rollback', $alone);
    verify($live() === $alone, 'The game alone must be reachable when the server is broken');
    $details = file_get_contents($failed($control('rollback', $with), 'answering its first request', $alone));
    verify(str_contains($details, 'New fault') && !str_contains($details, 'Old fault'), 'After a rollback, only the new errors count');
    unlink("$root/shared/sick");

    // A release fails its check. After the repair, PHP still answers from that one, although it's gone.
    $control('rollback', $with);
    file_put_contents("$root/shared/sick", "A fault\n");
    $source = $ship($server);
    $failed($control('deploy'), 'answering its first request', $with);
    unlink("$root/shared/sick");
    $gone = json_decode(file_get_contents("$root/state/state.json"), true)['attempt']['id'];
    // The new server needs a moment itself. A few faults among the old answers settle nothing.
    $with_these = ['stale' => $gone, 'faulty' => 106.0];
    $said = $control('retry');
    $with = $live();
    verify(str_starts_with($said, 'Deployed') && str_starts_with($with, $source), "A release must also wait while PHP answers from one that failed, got: $said");
    $with_these = ['stale' => $gone, 'faulty' => 1000.0];
    $failed($control('retry'), 'answering its first request', $with);
    verify($waited > 100 && $waited < 130, "The wait must end once the new server reports its own fault, not after $waited seconds");

    // The wait has one end, whoever answers. Here, PHP goes from one old release to another.
    $with_these = ['stale' => $gone, 'lingering' => $with];
    $failed($control('retry'), 'answering its first request', $with);
    verify($waited >= 150 && $waited < 160, "The wait must end after two and a half minutes, not after $waited seconds");

    // The earlier release can't be put back either.
    $ship($server);
    $with_these = ['faulty' => 1000.0, 'meanwhile' => fn () => chmod($root, 0500)];
    set_error_handler(fn () => true); // PHP warns about each link that it can't make.
    $said = $control('deploy');
    restore_error_handler();
    chmod($root, 0700);
    verify($live() !== $with && str_starts_with($said, 'FAILED The server part failed while answering its first request') && str_contains($said, ' The release that failed is online.') && !str_contains($said, 'The earlier release'), "The failure must say which release is online, got: $said");

    $source = $ship();
    verify(str_contains($control('server', 'check'), "CI doesn't ship the server yet"), 'Without a server from CI, there is nothing to check');
    verify(str_contains($control('deploy'), "CI doesn't ship it yet"), 'The log must say why there is no server');
    verify(str_starts_with($live(), $source) && $holds() === ['deployment.json', 'public'], 'Without a server from CI, the game must still go out');
    $online = $live();
    // Apache can refuse the server's rules, and then the game is gone as well.
    $ship(['server/public/.htaccess' => 'broken'] + $server);
    $failed($control('deploy'), 'answering its first request', $online);
    $ship(['server/src/link' => 'link:/etc/passwd'] + $server);
    $failed($control('deploy'), 'copying its files', $online);
    $ship(['public/link' => 'link:/etc/passwd'] + $server);
    $failed($control('deploy'), 'copying its files: Public output must not contain symlinks.', $online);
    echo "Releases with and without the server passed.\n";
} finally {
    HostingDeployer::removeTree($home);
}

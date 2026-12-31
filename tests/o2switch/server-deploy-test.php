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
    public array $asked = [];
    protected function hasExtension(string $name): bool { return in_array($name, $this->extensions, true); }
    protected function run(array $command, bool $capture = false, ?string $cwd = null): string {
        if (array_slice($command, 3) === ['remote', 'get-url', 'origin']) return 'https://github.com/owner/repo.git';
        return parent::run($command, $capture, $cwd);
    }
    /** Answers from the live folder, as Apache and PHP would. */
    protected function healthRequest(string $path, int $limit): array {
        $path = strtok($path, '?');
        $this->asked[] = $path;
        $root = $this->config['root'];
        $public = "$root/current/public";
        $release = trim(file_get_contents("$public/release.txt"));
        if ($path !== '/api/health') return ['status' => 200, 'body' => file_get_contents($public.($path === '/' ? '/index.html' : $path)), 'release' => ''];
        if (!is_file("$public/index.php")) return ['status' => 404, 'body' => '', 'release' => ''];
        return is_file("$root/shared/sick") ? ['status' => 503, 'body' => '{"error":{}}', 'release' => $release] : ['status' => 200, 'body' => '{"status":"ok"}', 'release' => $release];
    }
    protected function healthPause(int $seconds): void {}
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
        // It must find the host's settings by itself. This one stands for a value that nobody may see.
        if (!str_contains(file_get_contents(dirname(__DIR__).'/.env.local'), 'marmalade')) exit(1);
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
    $live = fn (): string => basename(readlink("$root/current"));
    $holds = fn (): array => array_values(array_diff(scandir("$root/current/"), ['.', '..']));
    $public = fn (string $file): string => file_get_contents("$root/current/public/$file");
    $extensions = ['ctype', 'iconv', 'pdo_mysql'];
    $asked = [];
    /** @return string what the command prints, or why it failed */
    $control = function (string ...$words) use ($config, &$extensions, &$asked): string {
        // Every run on the host is a new process.
        $deployer = new LocalDeployer($config);
        $deployer->extensions = $extensions;
        ob_start();
        try { $deployer->command(...$words); } catch (RuntimeException $failure) { echo 'FAILED '.$failure->getMessage(); }
        $asked = array_values(array_unique($deployer->asked));
        return trim(ob_get_clean());
    };
    $failed = function (string $said, string $why, string $online) use ($live, $root, $config): void {
        verify(str_starts_with($said, "FAILED The server part failed while $why"), "Expected a failure while $why, got: $said");
        verify(!str_contains($said, "\n") && str_ends_with($said, "$root/control/deploy.php $root/control/config.json server off"), 'The failure must be one line that ends with the way back');
        verify(!str_contains($said, 'marmalade'), 'The failure must not show a setting');
        verify($live() === $online, 'The earlier release must stay online');
        $details = preg_match('~ The details are in (\S+/logs/\S+\.log)\. ~', $said, $log) ? $log[1] : '';
        verify($details === '' ? str_starts_with($why, 'checking') : is_file($details), "The failure must name the file with the details: $said");
        if ($why === 'changing the database') verify(str_contains(file_get_contents($details), 'Stand-in failure'), 'The details must be in that file');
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

    // On, but not ready. Each poll says so, and the first one after the repair publishes.
    verify(str_starts_with($control('server', 'maybe'), 'FAILED Say server on'), 'Only on and off are switches');
    verify(str_starts_with($control('server', 'on'), 'The server is on.'), 'The switch must say what it does');
    $source = $ship($server);
    $failed($control('poll'), 'checking what it needs: shared/.env.local is missing.', $static);
    $settings = "$root/shared/.env.local";
    file_put_contents($settings, "DATABASE_NAME='marmalade'\n");
    chmod($settings, 0644);
    $failed($control('poll'), 'checking what it needs: Others can read shared/.env.local.', $static);
    chmod($settings, 0600);
    $extensions = ['ctype', 'iconv'];
    $failed($control('check'), 'checking what it needs: PHP has no pdo_mysql extension.', $static);
    $extensions[] = 'pdo_mysql';
    $said = $control('poll');
    $with = $live();
    verify(str_starts_with($with, $source), "The release must go out once the settings are there, got: $said");
    verify($holds() === ['.env', '.env.local', 'bin', 'deployment.json', 'public', 'src'], 'The release must hold the server: '.implode(' ', $holds()));
    verify(readlink("$root/current/.env.local") === $settings, 'The release must use the shared settings');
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
    $said = $control('poll');
    verify(str_starts_with($said, 'FAILED The last release was cut off') && str_contains($said, "/logs/{$state['attempt']['id']}.log.") && str_ends_with($said, 'server off'), "Every poll must say that a release was cut off, got: $said");
    $control('server', 'off');
    verify($control('poll') === '', 'Without the server, a poll says what it always said');
    $control('server', 'on');
    file_put_contents("$root/state/state.json", json_encode($state));

    touch("$root/shared/sick");
    $failed($control('retry'), 'answering its first request: Health check failed; prior code restored.', $with);
    verify(str_starts_with($control('server', 'off'), 'The server is off.'), 'The way back must work');
    $control('retry');
    verify(str_starts_with($live(), $source) && $holds() === ['deployment.json', 'public'], 'After server off and retry, the same game must be online without the server');
    $alone = $live();
    unlink("$root/shared/sick");
    $control('server', 'on');
    $control('retry');
    verify(str_starts_with($live(), $source) && $holds() !== ['deployment.json', 'public'], 'After a repair, retry must publish the server');

    // Back and forth between both kinds.
    $control('rollback', $alone);
    verify($live() === $alone && $asked === ['/release.txt', '/'], 'A rollback to the game alone must not ask for the server');
    $control('rollback', $with);
    verify($live() === $with && $asked === ['/release.txt', '/', '/api/health'], 'A rollback to a release with the server must ask for it');
    touch("$root/shared/sick");
    $control('rollback', $alone);
    verify($live() === $alone, 'The game alone must be reachable when the server is broken');
    $failed($control('rollback', $with), 'answering its first request', $alone);
    unlink("$root/shared/sick");

    $source = $ship();
    verify(str_contains($control('deploy'), "CI doesn't ship it yet"), 'The log must say why there is no server');
    verify(str_starts_with($live(), $source) && $holds() === ['deployment.json', 'public'], 'Without a server from CI, the game must still go out');
    $online = $live();
    $ship(['server/src/link' => 'link:/etc/passwd'] + $server);
    $failed($control('deploy'), 'copying its files', $online);
    $ship(['public/link' => 'link:/etc/passwd'] + $server);
    $failed($control('deploy'), 'copying its files: Public output must not contain symlinks.', $online);
    echo "Releases with and without the server passed.\n";
} finally {
    HostingDeployer::removeTree($home);
}

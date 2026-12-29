<?php
declare(strict_types=1);

/**
 * The only place that ties a target to its branches, host and paths. Every path contains the
 * target name, so the two installations share no checkout, lock, state or release.
 */
function darwinsDronesTarget(string $target, string $home, string $php): array
{
    [$source, $host] = match ($target) {
        'preprod' => ['develop', 'preprod.darwins-drones.starbugstone.com'],
        'production' => ['main', 'darwins-drones.starbugstone.com'],
        default => throw new InvalidArgumentException('Choose preprod or production.'),
    };
    $name = "darwins-drones-$target";
    $root = "$home/apps/$name";
    return [
        'root' => $root,
        // Separate checkouts keep one poller's fetch from changing the other's FETCH_HEAD.
        'repository_path' => "$home/repositories/$name",
        'github_repository' => 'Starbugstone/darwins-drones',
        'branch' => "deploy-$target", // Holds only CI's artifacts, never project sources.
        'source_branch' => $source,
        'php_bin' => $php,
        'url' => "https://$host",
        'keep_releases' => 3,
        'profile' => 'custom',
        'custom_build_script' => "$root/control/build.sh",
        'health_mode' => 'static',
    ];
}

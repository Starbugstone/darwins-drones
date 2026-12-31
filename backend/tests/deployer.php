<?php

/**
 * The steps that the host's own deploy script takes for a new release, before it goes online. Symfony isn't loaded,
 * and nothing is copied here, so ReleaseTest can't pass with other steps than the host's.
 * Usage: php deployer.php SITE RELEASE
 */
require '/host/deploy.php';

[, $site, $release] = $argv;
umask(0027); // deploy.php sets this when it's started by itself.
(new class(['root' => $site, 'repository_path' => $site, 'github_repository' => 'owner/repo', 'branch' => 'deploy-preprod', 'source_branch' => 'develop', 'php_bin' => \PHP_BINARY, 'url' => 'https://example.test', 'keep_releases' => 3, 'profile' => 'vite-static', 'health_mode' => 'static']) extends ArtifactDeployer {
    public function release(string $id): void
    {
        $this->prepare($id);
    }
})->release($release);

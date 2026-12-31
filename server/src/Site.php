<?php

namespace App;

use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Which site this server runs for. The host's folders say so. A setting would be copied to the other site along
 * with the rest of the file, and then lie.
 */
final class Site
{
    /** The site's folder on the host, such as darwins-drones-preprod. On a developer's computer it's "local". */
    public readonly string $name;
    /** For what has to outlive a release, such as sessions and the counts of the limits. */
    public readonly string $shared;

    public function __construct(#[Autowire('%kernel.project_dir%')] string $project)
    {
        // The deploy controller keeps a release in SITE/releases/ID. Before that, it checks the settings from SITE/builds/ID.
        $onHost = preg_match('~/([\w.-]+)/(?:releases|builds)/[^/]+$~D', $project, $folders);
        $this->name = $onHost ? $folders[1] : 'local';
        $this->shared = $onHost ? \dirname($project, 2).'/shared/server' : $project.'/var/share';
    }
}

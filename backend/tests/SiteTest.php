<?php

namespace App\Tests;

use App\Site;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;

final class SiteTest extends TestCase
{
    private const RELEASE = '0123456789012345678901234567890123456789-20261231120000-01234567';

    #[TestWith(['/home/someone/apps/darwins-drones-preprod/releases/'.self::RELEASE, 'darwins-drones-preprod', '/home/someone/apps/darwins-drones-preprod/shared/server'])]
    #[TestWith(['/home/someone/apps/darwins-drones-production/releases/'.self::RELEASE, 'darwins-drones-production', '/home/someone/apps/darwins-drones-production/shared/server'])]
    #[TestWith(['/home/someone/apps/darwins-drones-preprod/builds/check-01234567', 'darwins-drones-preprod', '/home/someone/apps/darwins-drones-preprod/shared/server'])]
    #[TestWith(['/home/some.one/apps/drones.example.com/releases/'.self::RELEASE, 'drones.example.com', '/home/some.one/apps/drones.example.com/shared/server'])]
    #[TestWith(['/app', 'local', '/app/var/share'])]
    #[TestWith(['/home/developer/releases/drones/backend', 'local', '/home/developer/releases/drones/backend/var/share'])]
    public function testTheFoldersOfTheHostNameTheSite(string $project, string $name, string $shared): void
    {
        $site = new Site($project);
        self::assertSame([$name, $shared], [$site->name, $site->shared]);
    }

    public function testBothSitesHaveTheAddressFromTheInstaller(): void
    {
        require_once '/host/target.php';
        foreach (['preprod', 'production'] as $target) {
            $host = darwinsDronesTarget($target, '/home/someone', '/php');
            self::assertSame($host['url'], (new Site($host['root'].'/releases/'.self::RELEASE))->address);
        }
        self::assertNull((new Site('/app'))->address);
    }
}

<?php

namespace App;

use Symfony\Bundle\FrameworkBundle\Kernel\MicroKernelTrait;
use Symfony\Component\DependencyInjection\ContainerBuilder;
use Symfony\Component\HttpKernel\Kernel as BaseKernel;

final class Kernel extends BaseKernel
{
    use MicroKernelTrait;

    /** Not a setting, because without it each release would sign everyone out and start the limits again. */
    public function getShareDir(): string
    {
        return (new Site($this->getProjectDir()))->shared;
    }

    protected function build(ContainerBuilder $container): void
    {
        $container->setParameter('app.site', (new Site($this->getProjectDir()))->name);
    }
}

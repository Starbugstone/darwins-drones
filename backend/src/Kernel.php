<?php

namespace App;

use App\Http\LimitCounts;
use Symfony\Bundle\FrameworkBundle\Kernel\MicroKernelTrait;
use Symfony\Component\DependencyInjection\Compiler\CompilerPassInterface;
use Symfony\Component\DependencyInjection\ContainerBuilder;
use Symfony\Component\HttpKernel\Kernel as BaseKernel;

final class Kernel extends BaseKernel implements CompilerPassInterface
{
    use MicroKernelTrait;

    /** Not a setting, because without it each release would sign everyone out and start the limits again. */
    public function getShareDir(): string
    {
        return (new Site($this->getProjectDir()))->shared;
    }

    /** Every limit, also one that someone adds later, has to notice when it can't count. */
    public function process(ContainerBuilder $container): void
    {
        foreach (preg_grep('/^limiter\.storage\./', array_keys($container->getDefinitions())) as $storage) {
            $container->setAlias($storage, LimitCounts::class);
        }
    }

    protected function build(ContainerBuilder $container): void
    {
        $container->setParameter('app.site', (new Site($this->getProjectDir()))->name);
    }
}

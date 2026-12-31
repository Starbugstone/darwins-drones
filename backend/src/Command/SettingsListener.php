<?php

namespace App\Command;

use App\Settings;
use Symfony\Component\Console\Event\ConsoleCommandEvent;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;

/** Stops a release before it touches the database if the host's settings aren't ready. The old release stays. */
final class SettingsListener
{
    public function __construct(private readonly Settings $settings)
    {
    }

    #[AsEventListener]
    public function check(ConsoleCommandEvent $event): void
    {
        // The first command that the deploy controller runs in a new release.
        if ('doctrine:migrations:migrate' === $event->getCommand()?->getName() && $faults = $this->settings->faults()) {
            throw new \RuntimeException("Fix these settings in .env.local. See .env.example.\n".implode("\n", $faults));
        }
    }
}

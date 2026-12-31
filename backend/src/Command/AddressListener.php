<?php

namespace App\Command;

use Symfony\Component\Console\Event\ConsoleErrorEvent;
use Symfony\Component\Console\Event\ConsoleEvent;
use Symfony\Component\Console\Event\ConsoleTerminateEvent;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;

/**
 * No log may hold a player's address, but Symfony logs every word of a failed command, and with -vvv once more when it ends.
 * A command that doesn't exist can be a misspelled one with an address behind it. The Terminal still shows the error.
 */
final class AddressListener
{
    #[AsEventListener(ConsoleErrorEvent::class)]
    #[AsEventListener(ConsoleTerminateEvent::class)]
    public function keepOutOfTheLog(ConsoleEvent $event): void
    {
        if (!$event->getCommand() || str_starts_with($event->getCommand()->getName(), 'app:player:')) {
            $event->stopPropagation();
        }
    }
}

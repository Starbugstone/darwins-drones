<?php

namespace App\Command;

use Symfony\Component\Console\Event\ConsoleErrorEvent;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;

/** No log may hold a player's address, but Symfony logs every word of a failed command. The Terminal still shows the error. */
final class AddressListener
{
    #[AsEventListener]
    public function keepOutOfTheLog(ConsoleErrorEvent $event): void
    {
        if (str_starts_with($event->getCommand()?->getName() ?? '', 'app:player:')) {
            $event->stopPropagation();
        }
    }
}

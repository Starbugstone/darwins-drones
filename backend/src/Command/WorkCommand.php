<?php

namespace App\Command;

use App\Email\Outbox;
use App\Settings;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\DependencyInjection\Attribute\AutowireServiceClosure;

/** For a job that runs every minute. It says nothing unless something is wrong, and it never names an address. */
#[AsCommand('app:work', 'Send the emails that wait. It does nothing while accounts are closed.')]
final class WorkCommand
{
    /** @param \Closure(): Outbox $outbox a wrong setting must not stop this before faults() can name it */
    public function __construct(
        private readonly Settings $settings,
        #[AutowireServiceClosure(Outbox::class)] private readonly \Closure $outbox,
    ) {
    }

    public function __invoke(OutputInterface $output): int
    {
        if (!$this->settings->accountsEnabled) {
            return Command::SUCCESS;
        }
        $trouble = $this->settings->faults() ?: array_filter([($this->outbox)()->sendWaiting()]);
        $output->writeln($trouble);

        return $trouble ? Command::FAILURE : Command::SUCCESS;
    }
}

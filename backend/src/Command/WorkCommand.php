<?php

namespace App\Command;

use App\Account\SignUps;
use App\Email\Outbox;
use App\Settings;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\DependencyInjection\Attribute\AutowireServiceClosure;

/** For a job that runs every minute. It says nothing unless something is wrong, and it never names an address. */
#[AsCommand('app:work', 'Delete old sign-ups, and send the emails that wait. None leaves while accounts are closed.')]
final class WorkCommand
{
    /** @param \Closure(): Outbox $outbox a wrong setting must not stop this before faults() can name it */
    public function __construct(
        private readonly Settings $settings,
        private readonly SignUps $signUps,
        #[AutowireServiceClosure(Outbox::class)] private readonly \Closure $outbox,
    ) {
    }

    public function __invoke(OutputInterface $output): int
    {
        // While accounts are closed, the settings for email don't count.
        $trouble = $this->settings->faults();
        if (!$trouble) {
            $this->signUps->removeOld();
            $trouble = $this->settings->accountsEnabled ? array_filter([($this->outbox)()->sendWaiting()]) : [];
        }
        $output->writeln($trouble);

        return $trouble ? Command::FAILURE : Command::SUCCESS;
    }
}

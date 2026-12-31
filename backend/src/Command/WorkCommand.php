<?php

namespace App\Command;

use App\Cleanup;
use App\Database\WrongDatabase;
use App\Email\Outbox;
use App\Http\NotCounted;
use App\Job;
use App\Settings;
use Doctrine\DBAL\Exception as DatabaseFailure;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\DependencyInjection\Attribute\AutowireServiceClosure;

/**
 * For a job that runs every minute. scripts/o2switch/run.sh starts it on a host, and looks for this file by its name.
 * It says nothing unless something is wrong, and it never names an address.
 */
#[AsCommand('app:work', 'Send the emails that wait, and delete what is too old. No email leaves while accounts are closed.')]
final class WorkCommand
{
    /** @param \Closure(): Outbox $outbox a wrong setting must not stop this before faults() can name it */
    public function __construct(
        private readonly Job $job,
        private readonly Settings $settings,
        private readonly Cleanup $cleanup,
        #[AutowireServiceClosure(Outbox::class)] private readonly \Closure $outbox,
    ) {
    }

    public function __invoke(OutputInterface $output): int
    {
        // Seconds to wait for each answer of the database. A table can be locked, or the whole database can hang.
        ini_set('mysqlnd.net_read_timeout', '10');
        $trouble = $this->work();
        $output->writeln($trouble);

        return $trouble ? Command::FAILURE : Command::SUCCESS;
    }

    /** @return list<string> */
    private function work(): array
    {
        if (!$this->job->begins()) {
            return ["The server can't write in its shared folder. The disk may be full. No email leaves until it can."];
        }
        if ($faults = $this->settings->faults()) {
            return $faults;
        }
        try {
            $this->cleanup->run();

            return $this->settings->accountsEnabled ? array_filter([($this->outbox)()->sendWaiting()]) : [];
        } catch (DatabaseFailure|WrongDatabase) {
            return ['The database gives no answer, or not the right one. "control server check" says more.'];
        } catch (NotCounted $failure) {
            return [$failure->getMessage()];
        }
    }
}

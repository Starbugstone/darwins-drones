<?php

namespace App\Command;

use App\Challenge\Flights;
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
#[AsCommand('app:work', 'Send the emails that wait, delete what is too old, and fly the bots that wait. No email leaves while accounts are closed, and no bot flies while the challenge is.')]
final class WorkCommand
{
    /** @param \Closure(): Outbox $outbox a wrong setting must not stop this before faults() can name it */
    public function __construct(
        private readonly Job $job,
        private readonly Settings $settings,
        private readonly Cleanup $cleanup,
        private readonly Flights $flights,
        #[AutowireServiceClosure(Outbox::class)] private readonly \Closure $outbox,
    ) {
    }

    public function __invoke(OutputInterface $output): int
    {
        // Seconds to wait for each answer of the database. A table can be locked, or the whole database can hang.
        ini_set('mysqlnd.net_read_timeout', '10');
        $code = Command::SUCCESS;
        // Each one at once, because the host may stop this at any moment.
        foreach ($this->work() as $trouble) {
            $output->writeln($trouble);
            $code = Command::FAILURE;
        }

        return $code;
    }

    /** @return iterable<string> */
    private function work(): iterable
    {
        $began = time();
        if (!$this->job->begins()) {
            yield "The server can't write in its shared folder. The disk may be full. No email leaves until it can.";

            return;
        }
        if ($faults = $this->settings->faults()) {
            yield from $faults;

            return;
        }
        try {
            $this->cleanup->run();

            if ($this->settings->accountsEnabled && $trouble = ($this->outbox)()->sendWaiting()) {
                yield $trouble;
            }
            // Last, so that no flight keeps an email waiting.
            if ($this->settings->challengeEnabled) {
                yield from $this->flights->flyWaiting($began);
            }
        } catch (DatabaseFailure|WrongDatabase) {
            yield 'The database gives no answer, or not the right one. "control server check" says more.';
        } catch (NotCounted $failure) {
            yield $failure->getMessage();
        }
    }
}

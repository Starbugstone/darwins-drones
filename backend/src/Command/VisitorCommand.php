<?php

namespace App\Command;

use App\Http\ProxyFinder;
use App\Settings;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Output\OutputInterface;

/** For the owner, before accounts open. "control server visitor" starts it on the host. */
#[AsCommand('app:visitor', 'Find out whether the host has a proxy that hides its visitors from the server.')]
final class VisitorCommand
{
    /** @param int $wait seconds for each visit */
    public function __construct(private readonly ProxyFinder $finder, private readonly Settings $settings, private readonly int $wait = 180)
    {
    }

    public function __invoke(OutputInterface $output): int
    {
        $link = "{$this->settings->address}/api/health?check=".$this->finder->start();
        try {
            $output->writeln([
                '1. Turn off Wi-Fi on your phone, so that it uses the mobile network.',
                "2. Open this address there: $link",
                '   The page shows only {"status":"ok"}. This waits for three minutes.',
            ]);
            $found = $this->wait(1);
            if (null === $found && $this->finder->visits()) {
                $output->writeln('That visit has arrived. 3. Now open the same address on this computer.');
                $found = $this->wait(2);
            }
            $visits = $this->finder->visits();
        } finally {
            $this->finder->stop();
        }
        $output->writeln(match (true) {
            false === $found => ['No proxy hides your visitors. There is nothing to change.'],
            !$visits => ['No visit has arrived. Run this again.'],
            null === $found && 1 === \count($visits) => ['The second visit has not arrived. Run this again.'],
            null === $found => ['Both visits came from the same address. Either the phone still used the Wi-Fi, or a proxy hides your visitors. Run this again without Wi-Fi on the phone. If it says the same, ask whoever helps you before accounts open.'],
            $visits[0]['usable'] => [
                'The host has a proxy, so the server would take all your visitors for one. Add these two lines to shared/.env.local, then run this again:',
                "SYMFONY_TRUSTED_PROXIES='{$visits[0]['connection']}'",
                "SYMFONY_TRUSTED_HEADERS='x-forwarded-for'",
                'If it then says the same, ask whoever helps you before accounts open.',
            ],
            default => ['The host has a proxy, so the server would take all your visitors for one. Ask whoever helps you before accounts open.'],
        });

        return false === $found ? Command::SUCCESS : Command::FAILURE;
    }

    /** @return ?bool as in ProxyFinder::found(), once that is settled, there are enough visits or the time is up */
    private function wait(int $visits): ?bool
    {
        for ($end = time() + $this->wait; time() < $end; usleep(300_000)) {
            $seen = $this->finder->visits();
            $found = ProxyFinder::found($seen);
            if (null !== $found || \count($seen) >= $visits) {
                return $found;
            }
        }

        return null;
    }
}

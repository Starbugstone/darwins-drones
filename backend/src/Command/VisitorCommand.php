<?php

namespace App\Command;

use App\Http\ProxyAnswer;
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
            $answer = $this->wait(1);
            if (ProxyAnswer::OneDevice === $answer) {
                $output->writeln('That visit has arrived. 3. Now open the same address on this computer.');
                $answer = $this->wait(2);
            }
            $visits = $this->finder->visits();
        } finally {
            $this->finder->stop();
        }
        $output->writeln(match ($answer) {
            ProxyAnswer::NoVisit => ['No visit has arrived. Run this again.'],
            ProxyAnswer::OneDevice => 1 === \count($visits)
                ? ['The second visit has not arrived. Run this again.']
                : ['Both visits came from the same address. Either the phone still used the Wi-Fi, or a proxy hides your visitors. Run this again without Wi-Fi on the phone. If it says the same, ask whoever helps you before accounts open.'],
            ProxyAnswer::None => ['No proxy of the host hides your visitors. There is nothing to change.'],
            ProxyAnswer::Found => [
                'The host has a proxy, so the server would take all your visitors for one. Add these two lines to shared/.env.local, then run this again:',
                "SYMFONY_TRUSTED_PROXIES='{$visits[0]['connection']}'",
                "SYMFONY_TRUSTED_HEADERS='x-forwarded-for'",
                'If it then says the same, ask whoever helps you before accounts open.',
            ],
            ProxyAnswer::Unusable => ['The host has a proxy, so the server would take all your visitors for one. Ask whoever helps you before accounts open.'],
            ProxyAnswer::Several => ['Each visit came through a proxy, but not through the same one. Change nothing, and ask whoever helps you before accounts open.'],
        });

        return ProxyAnswer::None === $answer ? Command::SUCCESS : Command::FAILURE;
    }

    /** Until there are as many visits, or the time is up. */
    private function wait(int $visits): ProxyAnswer
    {
        $end = time() + $this->wait;
        while (\count($seen = $this->finder->visits()) < $visits && time() < $end) {
            usleep(300_000);
        }

        return ProxyFinder::answer($seen);
    }
}

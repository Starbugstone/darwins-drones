<?php

namespace App\Command;

use App\Account\Role;
use App\Repository\PlayerRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\Argument;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** The only way to change a role. It needs access to the host, so no request can do it. */
#[AsCommand('app:player:role', 'Make a player an admin, or an ordinary player again.')]
final class PlayerRoleCommand
{
    public function __construct(private readonly EntityManagerInterface $entities, private readonly PlayerRepository $players)
    {
    }

    public function __invoke(SymfonyStyle $io, #[Argument] string $email, #[Argument('player or admin')] Role $role): int
    {
        $player = $this->players->loadUserByIdentifier($email);
        if (!$player) {
            $io->error('No account has this address.');

            return Command::FAILURE;
        }
        $player->setRole($role);
        $this->entities->flush();
        $io->success("The role is now $role->value. If it changed, the player has to sign in again.");

        return Command::SUCCESS;
    }
}

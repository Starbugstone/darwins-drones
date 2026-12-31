<?php

namespace App\Command;

use App\Account\SignUps;
use App\Entity\Player;
use App\Entity\SignUp;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\Argument;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Stands in for the link in the confirmation email, for tests that have no mailbox. */
#[AsCommand('app:sign-up:confirm', 'Confirm a test sign-up. Only for local tests.')]
final class ConfirmSignUpCommand
{
    public function __construct(private readonly EntityManagerInterface $entities, private readonly SignUps $signUps)
    {
    }

    public function __invoke(SymfonyStyle $io, #[Argument] string $email): int
    {
        $waiting = $this->entities->getRepository(SignUp::class)->findBy(['email' => Player::normalizeEmail($email)]);
        if (1 !== \count($waiting)) {
            // Only the link in the owner's inbox can say which one of several is theirs.
            $io->error(\sprintf('Expected one sign-up for this address, found %d.', \count($waiting)));

            return Command::FAILURE;
        }
        try {
            $this->signUps->confirm($waiting[0]);
        } catch (\DomainException $tooOld) {
            $io->error($tooOld->getMessage());

            return Command::FAILURE;
        } catch (UniqueConstraintViolationException) {
            $io->error('This address already has an account.');

            return Command::FAILURE;
        }
        $io->success('Confirmed. The player can sign in.');

        return Command::SUCCESS;
    }
}

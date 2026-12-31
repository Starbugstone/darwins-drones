<?php

namespace App\Command;

use App\Account\OwnData;
use App\Database\WrongDatabase;
use App\Entity\Player;
use App\Repository\PlayerRepository;
use Doctrine\DBAL\Exception as DatabaseFailure;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Helper\QuestionHelper;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Question\Question;

/**
 * For the owner, if a player can't sign in, or while accounts are closed. The account page uses the same OwnData.
 *
 * It asks for the address. As an argument, the address would stay in the Terminal's history after the deletion.
 */
#[AsCommand('app:player:data', 'Show what the server keeps about a player, and then delete the account if you want to.')]
final class PlayerDataCommand
{
    public function __construct(
        private readonly EntityManagerInterface $entities,
        private readonly PlayerRepository $players,
        private readonly OwnData $data,
    ) {
    }

    public function __invoke(InputInterface $input, OutputInterface $output): int
    {
        // Seconds to wait for each answer of the database, as in WorkCommand.
        ini_set('mysqlnd.net_read_timeout', '10');
        try {
            [$done, $says] = $this->showAndDelete($output, static fn (string $question): string => (new QuestionHelper())->ask($input, $output, new Question($question, '')));
        } catch (DatabaseFailure|WrongDatabase) {
            [$done, $says] = [false, 'The database gives no answer, or not the right one. app:check says more. Then run this again to see whether the account is still there.'];
        }
        $output->writeln($says);

        return $done ? Command::SUCCESS : Command::FAILURE;
    }

    /**
     * @param \Closure(string): string $ask
     *
     * @return array{bool, string} whether it did what the owner wanted, and what to tell them
     */
    private function showAndDelete(OutputInterface $output, \Closure $ask): array
    {
        $player = $this->player($ask('Type the email address of the account: '));
        if (!$player) {
            return [false, 'No account has this address. A sign-up that nobody confirmed goes by itself after a day.'];
        }
        $output->writeln(json_encode($this->data->export($player), \JSON_PRETTY_PRINT | \JSON_UNESCAPED_SLASHES | \JSON_UNESCAPED_UNICODE | \JSON_THROW_ON_ERROR), OutputInterface::OUTPUT_RAW);
        $email = $player->getUserIdentifier();
        $again = $ask('To delete this account for good, type its address once more. To keep it, press Enter: ');
        if ('' === $again) {
            return [true, 'Nothing was deleted.'];
        }
        if (Player::normalizeEmail($again) !== $email) {
            return [false, 'This is not the same address. Nothing was deleted.'];
        }
        if (!$player = $this->player($email)) {
            return [false, 'The account is already gone.'];
        }

        return $this->data->delete($player)
            ? [true, 'The account is deleted, and the player is signed out everywhere. The server sends no email about it.']
            : [false, 'This is the only admin, so nothing was deleted. Make someone else an admin first, or take the role back with app:player:role.'];
    }

    /** Looks again each time. The owner may read for long, and many hosts end a connection that does nothing. */
    private function player(string $email): ?Player
    {
        $this->entities->clear();
        $this->entities->getConnection()->close();

        return $this->players->loadUserByIdentifier($email);
    }
}

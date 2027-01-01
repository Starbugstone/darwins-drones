<?php

namespace App\Command;

use App\Account\OwnData;
use App\Database\WrongDatabase;
use App\Entity\Player;
use App\Repository\PlayerRepository;
use Doctrine\DBAL\Exception as DatabaseFailure;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Helper\QuestionHelper;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Question\Question;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * For the owner, if a player can't sign in, or while accounts are closed. The account page uses the same OwnData.
 *
 * It asks for the address. As an argument, the address would stay in the Terminal's history after the deletion.
 */
#[AsCommand('app:player:data', 'Show what the server keeps about a player, and then delete the account if you want to.')]
final class PlayerDataCommand
{
    public function __construct(
        private readonly ManagerRegistry $doctrine,
        private readonly EntityManagerInterface $entities,
        private readonly PlayerRepository $players,
        private readonly OwnData $data,
        #[Autowire('%kernel.secret%')] #[\SensitiveParameter] private readonly string $secret,
    ) {
    }

    /** It stays until the owner stops it. An address can hold a character that the Terminal itself would act on. */
    public function __invoke(InputInterface $input, OutputInterface $output): int
    {
        // Seconds to wait for each answer of the database, as in WorkCommand.
        ini_set('mysqlnd.net_read_timeout', '10');
        $ask = static fn (string $question): string => (new QuestionHelper())->ask($input, $output, new Question($question, ''));
        $done = true;
        while ('' !== $email = $ask('Type the email address of the account. To stop, press Enter: ')) {
            try {
                [$done, $says] = $this->showAndDelete($email, $output, $ask);
            } catch (DatabaseFailure|WrongDatabase) {
                $this->doctrine->resetManager(); // After a deletion that failed, Doctrine refuses to start another one.
                [$done, $says] = [false, 'The database gives no answer, or not the right one. "control server check" says more. After that, look here again whether the account is still there.'];
            }
            $output->writeln("$says\n");
        }

        return $done ? Command::SUCCESS : Command::FAILURE;
    }

    /**
     * @param \Closure(string): string $ask
     *
     * @return array{bool, string} whether it did what the owner wanted, and what to tell them
     */
    private function showAndDelete(string $email, OutputInterface $output, \Closure $ask): array
    {
        $player = $this->player($email);
        if (!$player) {
            return [false, 'No account has this address. If you copied it, type it by hand, because it can hold a space that nobody sees. A sign-up that nobody confirmed goes by itself after a day.'];
        }
        [$email, $shown] = [$player->getUserIdentifier(), $player->getId()];
        $data = $this->data->export($player);
        // Nobody can read a brain, and one fills the whole Terminal.
        foreach ($data['attempts'] as &$attempt) {
            if (isset($attempt['brain'])) {
                $attempt['brain'] = 'Left out here. The download on the account page has it.';
            }
        }
        $output->writeln([
            json_encode($data, \JSON_PRETTY_PRINT | \JSON_UNESCAPED_SLASHES | \JSON_UNESCAPED_UNICODE | \JSON_THROW_ON_ERROR),
            '',
            ...$data['bots'] || array_filter(array_column($data['attempts'], 'brain')) ? ["The brains of the player's bots are left out. Only the player can download them, on the account page."] : [],
            "The number for this player is {$this->number($player)}. Ask the player for it, as the list in docs/opening-accounts.md says.",
            "To delete this account for good, type this: delete $email",
        ], OutputInterface::OUTPUT_RAW);
        self::forgetWhatWasTyped();
        $answer = $ask('To keep it, press Enter: ');
        if ('' === $answer) {
            return [true, 'Nothing was deleted.'];
        }
        if (!preg_match('/^delete\s+(.+)$/isD', $answer, $typed) || Player::normalizeEmail($typed[1]) !== $email) {
            return [false, 'This is not what it asked for. Nothing was deleted.'];
        }
        if (!$player = $this->player($email)) {
            return [false, 'The account is already gone.'];
        }
        if (!$player->getId()->equals($shown)) {
            return [false, 'The player has deleted that account and made a new one. Nothing was deleted. Look at the new one first.'];
        }

        return $this->data->delete($player)
            ? [true, 'The account is deleted, and the player is signed out everywhere. The server sends no email about it.']
            : [false, 'This is the only admin, so nothing was deleted. Ask whoever helps you.'];
    }

    /**
     * The owner sends it to the account's address and asks for it back. A stranger can write in the player's name, also as
     * an answer, but would have to guess it. It never changes for an account, so nobody has to keep it.
     */
    private function number(Player $player): int
    {
        return 100_000 + hexdec(substr(hash_hmac('sha256', "Who asks for {$player->getId()}?", $this->secret), 0, 12)) % 900_000;
    }

    /** If the database is slow, someone may type again, although no question is there yet. That must not answer the next one. */
    private static function forgetWhatWasTyped(): void
    {
        stream_set_blocking(\STDIN, false);
        while (false !== fgets(\STDIN));
        stream_set_blocking(\STDIN, true);
    }

    /** Looks again each time. The owner may read for long, and many hosts end a connection that does nothing. */
    private function player(string $email): ?Player
    {
        $this->entities->clear();
        $this->entities->getConnection()->close();

        return $this->players->loadUserByIdentifier($email);
    }
}

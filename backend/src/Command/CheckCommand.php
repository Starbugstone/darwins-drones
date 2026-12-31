<?php

namespace App\Command;

use App\Database\WrongDatabase;
use App\MailAccount;
use App\Settings;
use App\Site;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Exception\DriverException;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;

/**
 * For the owner, before the server goes live. The words are its own, because those of the database and the mail
 * server can hold a setting.
 */
#[AsCommand('app:check', 'Try the settings, the database and the mail account. Changes nothing and shows no setting.')]
final class CheckCommand
{
    /** What a release and the running server need. */
    private const RIGHTS = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'CREATE', 'ALTER', 'INDEX', 'REFERENCES', 'DROP'];
    private const LACKS_RIGHTS = 'The user lacks some rights. In cPanel, tick ALL PRIVILEGES for this user and database.';

    public function __construct(
        private readonly Site $site,
        private readonly Settings $settings,
        private readonly Connection $database,
        private readonly MailAccount $mail,
    ) {
    }

    public function __invoke(OutputInterface $output): int
    {
        $output->writeln("Site: {$this->site->name}");
        $passed = true;
        foreach (['Settings' => $this->settings(...), 'Database' => $this->database(...), 'Mail' => $this->mail(...)] as $part => $check) {
            [$works, $lines] = $check();
            $passed = $passed && $works;
            $output->writeln("$part: ".($works ? '' : 'NOT READY. ').implode("\n  ", $lines));
        }
        $output->writeln($passed ? 'Ready.' : 'Fix this in shared/.env.local or in cPanel, then check again.');

        return $passed ? Command::SUCCESS : Command::FAILURE;
    }

    /** @return array{bool, list<string>} */
    private function settings(): array
    {
        $faults = $this->settings->faults();

        return $faults ? [false, $faults] : [true, ['ok.']];
    }

    /** @return array{bool, list<string>} */
    private function database(): array
    {
        try {
            // Some users can also see the rights of others. The name in the list can be a pattern, and cPanel writes
            // its underscores as \_.
            $missing = array_diff(self::RIGHTS, $this->database->fetchFirstColumn(<<<'SQL'
                WITH me AS (SELECT CONCAT("'", REGEXP_REPLACE(CURRENT_USER(), '@([^@]*)$', "'@'\\1'")) AS name)
                SELECT privilege_type FROM information_schema.schema_privileges, me WHERE grantee = me.name AND DATABASE() LIKE table_schema
                UNION SELECT privilege_type FROM information_schema.user_privileges, me WHERE grantee = me.name
                SQL));
            $role = $missing ? $this->database->fetchOne('SELECT CURRENT_ROLE()') : null;
            // Only the first part, because a host can add its own name.
            preg_match('/^[\d.]+(?:-MariaDB)?/', $this->database->fetchOne('SELECT VERSION()'), $version);
            // SiteDatabase lets only an empty one through without this table.
            $empty = !$this->database->fetchOne("SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'site'");
        } catch (WrongDatabase $wrong) {
            return [false, [$wrong->getMessage()]];
        } catch (DriverException $failure) {
            return [false, [match ($failure->getCode()) {
                1045 => 'It refuses DATABASE_USER or DATABASE_PASSWORD.',
                1142 => self::LACKS_RIGHTS,
                1044, 1049, 1102 => 'DATABASE_NAME is wrong, or the user has not been added to that database.',
                2002 => 'No database answers at DATABASE_HOST.',
                default => "It doesn't work. The error has the number {$failure->getCode()}.",
            }]];
        }

        if ($missing && null === $role) {
            return [false, [self::LACKS_RIGHTS]];
        }

        return [true, [
            // MariaDB lists only what the user got directly. cPanel gives no roles.
            $missing ? 'the sign-in works. The user has rights through a role, and this check can\'t see whether they are enough.' : "ok. Version $version[0].",
            ...$empty ? ["It's empty, so the first release will claim it for this site."] : [],
        ]];
    }

    /** @return array{bool, list<string>} */
    private function mail(): array
    {
        if ($faults = $this->settings->mailFaults()) {
            return $this->settings->accountsEnabled
                ? [false, ['See the settings above.']]
                : [true, ['not checked. These settings can wait until accounts open:', ...$faults]];
        }
        $account = $this->mail->connection();
        try {
            $account->start();
            $account->stop();
        } catch (TransportExceptionInterface $failure) {
            $code = $failure->getCode();

            return [false, [match (true) {
                535 === $code => 'The mail server refuses MAIL_USER or MAIL_PASSWORD.',
                MailAccount::OFFERS_NO_SIGN_IN === $code => 'The mail server offers no sign-in, so nobody tried the password. Check MAIL_HOST and MAIL_PORT.',
                // From 500 on, waiting doesn't help. Symfony uses 504 itself if it knows none of the server's ways to sign in.
                $code >= 400 => "The mail server answers, but it refuses to go on. Its error has the number $code. "
                    .($code < 500 ? 'Some pass, so try again later.' : 'Ask the mail provider, or check MAIL_HOST and MAIL_PORT.'),
                default => 'No mail server with encryption and a valid certificate answers at MAIL_HOST and MAIL_PORT.',
            }]];
        }

        return [true, ['ok. It accepted the sign-in, and no email was sent.']];
    }
}

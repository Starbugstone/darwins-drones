<?php

namespace App\Command;

use App\Challenge\CantFly;
use App\Challenge\Engine;
use App\Database\WrongDatabase;
use App\Entity\WaitingEmail;
use App\Http\LimitCounts;
use App\Http\LimitLocks;
use App\Http\SessionFiles;
use App\Job;
use App\MailAccount;
use App\MailConnection;
use App\Settings;
use App\Site;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Exception as DatabaseFailure;
use Doctrine\DBAL\Exception\DriverException;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\DependencyInjection\Attribute\AutowireServiceClosure;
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
    private const WARNING = 'WARNING: ';
    /** Seconds for the three practice flights. Most of that is Node's start, so a single official flight takes about as long. */
    private const SLOW = .5;
    private const LACKS_RIGHTS = 'The user lacks some rights. In cPanel, tick ALL PRIVILEGES for this user and database.';

    /** @param \Closure(): SessionFiles $sessions it can't even start if nobody can make its folder */
    public function __construct(
        private readonly Site $site,
        private readonly Settings $settings,
        private readonly Connection $database,
        private readonly MailAccount $mail,
        private readonly LimitLocks $locks,
        private readonly LimitCounts $counts,
        #[AutowireServiceClosure(SessionFiles::class)] private readonly \Closure $sessions,
        private readonly Job $job,
        private readonly Engine $engine,
    ) {
    }

    public function __invoke(OutputInterface $output): int
    {
        $output->writeln("Site: {$this->site->name}");
        $passed = true;
        $warned = false;
        foreach (['Settings' => $this->settings(...), 'Database' => $this->database(...), 'Mail' => $this->mail(...), 'Files' => $this->files(...), 'Job' => $this->job(...), 'Flights' => $this->flights(...)] as $part => $check) {
            [$works, $lines] = $check();
            $passed = $passed && $works;
            $text = "$part: ".($works ? '' : 'NOT READY. ').implode("\n  ", $lines);
            $warned = $warned || str_contains($text, self::WARNING);
            $output->writeln($text);
        }
        $output->writeln(match (true) {
            !$passed => 'Not ready. Do what it says above, then check again.',
            $warned => 'Ready, but ask about the warning first.',
            default => 'Ready.',
        });

        return $passed ? Command::SUCCESS : Command::FAILURE;
    }

    /** @return array{bool, list<string>} */
    private function settings(): array
    {
        $faults = $this->settings->faults();

        return $faults ? [false, $faults] : [true, ['ok.', ...match (true) {
            !$this->settings->adminCanCompete => [],
            Site::PRODUCTION === $this->site->name => [self::WARNING.'Admins can enter the monthly challenge here, although they can see its cave. Set ADMIN_CAN_COMPETE to 0.'],
            default => ['Admins can enter the monthly challenge here, for tests. See ADMIN_CAN_COMPETE.'],
        }]];
    }

    /** @return array{bool, list<string>} */
    private function database(): array
    {
        try {
            // First, because an older one may not even know what comes next.
            [$works, $about] = self::version(
                $this->database->fetchOne('SELECT VERSION()'),
                $this->database->getNativeConnection()->getAttribute(\PDO::ATTR_CLIENT_VERSION),
            );
            if (!$works) {
                return [false, $about];
            }
            // Some users can also see the rights of others. The name in the list can be a pattern, and cPanel writes
            // its underscores as \_.
            $missing = array_diff(self::RIGHTS, $this->database->fetchFirstColumn(<<<'SQL'
                WITH me AS (SELECT CONCAT("'", REGEXP_REPLACE(CURRENT_USER(), '@([^@]*)$', "'@'\\1'")) AS name)
                SELECT privilege_type FROM information_schema.schema_privileges, me WHERE grantee = me.name AND DATABASE() LIKE table_schema
                UNION SELECT privilege_type FROM information_schema.user_privileges, me WHERE grantee = me.name
                SQL));
            $role = $missing ? $this->database->fetchOne('SELECT CURRENT_ROLE()') : null;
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
            ...$about,
            // MariaDB lists only what the user got directly. cPanel gives no roles.
            ...$missing ? ['The user has rights through a role, and this check can\'t see whether they are enough.'] : [],
            ...$empty ? ["It's empty, so the first release will claim it for this site."] : [],
        ]];
    }

    /**
     * Whether the server works with this database, and what the owner should know about it. On its own, because the
     * tests have only one version and one driver.
     *
     * @return array{bool, list<string>}
     */
    public static function version(string $database, string $driver): array
    {
        // As Doctrine reads it. Some hosts put 5.5.5- in front, and most add something of their own at the end.
        preg_match('/^(?:5\.5\.5-)?(?:mariadb-)?(\d+\.\d+[.\d]*)/i', $database, $number);
        $number = $number[1] ?? 'unknown';
        $isMariaDb = false !== stripos($database, 'mariadb');
        if (!$isMariaDb || version_compare($number, '10.6', '<')) {
            return [false, [
                ($isMariaDb ? "This is MariaDB $number." : "This isn't MariaDB. Its version is $number.")
                    .' The server needs MariaDB 10.6 or newer. Keep the server off, change nothing in cPanel, and ask whoever helps you. A newer version can affect your other sites.',
            ]];
        }

        // Only mysqlnd knows the time limit in public/index.php.
        return [true, str_starts_with($driver, 'mysqlnd')
            ? ["ok. MariaDB $number, through PHP's driver mysqlnd."]
            : ["ok. MariaDB $number, but PHP doesn't use its driver mysqlnd.", self::WARNING.'If the database hangs, visitors\' requests can then wait without end. Ask whoever helps you before you turn the server on.']];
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
            $account->trySender($this->mail->sender()->getAddress());
            $account->stop();
        } catch (TransportExceptionInterface $failure) {
            $code = $failure->getCode();

            return [false, [match (true) {
                $code >= 400 && null !== $account->step() => "The mail server accepts the sign-in, but no email from MAIL_FROM. Its error has the number $code. MAIL_FROM has to be a mailbox that exists and isn't full.",
                535 === $code => 'The mail server refuses MAIL_USER or MAIL_PASSWORD.',
                MailConnection::OFFERS_NO_SIGN_IN === $code => 'The mail server offers no sign-in, so nobody tried the password. Check MAIL_HOST and MAIL_PORT.',
                // From 500 on, waiting doesn't help. Symfony uses 504 itself if it knows none of the server's ways to sign in.
                $code >= 400 => "The mail server answers, but it refuses to go on. Its error has the number $code. "
                    .($code < 500 ? 'Some pass, so try again later.' : 'Ask the mail provider, or check MAIL_HOST and MAIL_PORT.'),
                default => 'No mail server with encryption and a valid certificate answers at MAIL_HOST and MAIL_PORT.',
            }]];
        }

        return [true, ['ok. It accepted the sign-in and the sender, and no email was sent.', "Links in emails lead to {$this->settings->address}."]];
    }

    /**
     * Without one of these folders, nobody can sign in, but the health check still passes. So only this names it.
     *
     * @return array{bool, list<string>}
     */
    private function files(): array
    {
        try {
            $sessions = ($this->sessions)()->work();
        } catch (\RuntimeException) {
            $sessions = false;
        }
        $folder = match (false) {
            $sessions => 'sessions',
            $this->locks->work() => 'locks',
            $this->counts->work() => 'pools',
            default => null,
        };
        if (!$folder) {
            return [true, ['ok.']];
        }
        $says = "The server can't use its folder shared/server/$folder, so nobody could sign up or sign in. See whether the disk is full. If it isn't, delete that folder in File Manager. The server makes a new one, and at worst, players have to sign in again. If that doesn't help, ask whoever helps you.";

        return $this->settings->accountsEnabled ? [false, [$says]] : [true, [self::WARNING.$says]];
    }

    /**
     * Whether the host starts app:work, and whether emails get out. Until accounts open, the server can do without it.
     *
     * @return array{bool, list<string>}
     */
    private function job(): array
    {
        $last = $this->job->lastRun();
        $runs = $last > time() - 300;
        $lines = [match (true) {
            $runs => 'ok. It ran less than five minutes ago.',
            null === $last => 'not there yet. It sends the emails, and it comes with newer control files. See "Update the controller" in docs/deployment.md.',
            default => 'stopped. It last ran on '.gmdate('Y-m-d \a\t H:i', $last).' UTC, but it should run every minute. In cPanel, look at Cron Jobs and at the free space. The last line of logs/job.log can say more.',
        }];
        if (!$runs && !$this->settings->accountsEnabled) {
            $lines[] = 'Nothing needs it until accounts open.';
        }
        try {
            // After an hour, a link for a new password would be gone, and with it the only sign that it never left.
            $waiting = fn (string $refusals): int => (int) $this->database->fetchOne("SELECT COUNT(*) FROM waiting_email WHERE created_at < UTC_TIMESTAMP() - INTERVAL IF(kind = ?, 15, 60) MINUTE AND refusals $refusals", [WaitingEmail::NEW_PASSWORD]);
            [$late, $refused] = [$waiting('= 0'), $waiting('> 0')];
        } catch (DatabaseFailure|WrongDatabase) {
            $late = $refused = 0; // Either it's said above, or this is before the first release, and there is no such table.
        }
        if ($late) {
            $lines[] = self::WARNING."Emails that wait for too long: $late. The last line of logs/job.log says why.";
        }
        if ($refused) {
            // Some visitors mistype their address, and that is no reason to worry.
            $lines[] = ($refused < 5 ? '' : self::WARNING)."Emails that the mail server keeps refusing: $refused. A few can have a wrong address. If it refuses all of them, ask the mail provider.";
        }

        return [$runs || !$this->settings->accountsEnabled, $lines];
    }

    /**
     * Whether this host can fly the bots of the monthly challenge, and whether they fly. While the challenge is closed,
     * nothing else starts Node.
     *
     * @return array{bool, list<string>}
     */
    private function flights(): array
    {
        $open = $this->settings->challengeEnabled;
        try {
            ['node' => $node, 'seconds' => $seconds, 'megabytes' => $megabytes] = $this->engine->practice();
            $lines = [\sprintf('ok. Node %s calculates exactly like the game. Three practice flights took %.1f seconds and %d MB.', $node, $seconds, $megabytes)];
            if ($this->engine->filteredCrashReports) {
                $lines[] = 'The host sets a zero core limit. It can still receive a filtered crash report.';
            }
            if ($seconds > self::SLOW) {
                $lines[] = self::WARNING.'That is slow. They usually take 0.2 seconds, and an official flight should end within one. Check again in a few minutes. If it stays slow, a race has to give each flight more time, so fewer bots fly in a minute.';
            }
            $works = true;
        } catch (CantFly $failure) {
            $lines = [$failure->getMessage(), ...$open ? [] : ['Nothing needs it until the monthly challenge opens.']];
            $works = false;
        }
        try {
            $late = $open ? (int) $this->database->fetchOne("SELECT COUNT(*) FROM attempt WHERE state = 'waiting' AND sent_at < UTC_TIMESTAMP() - INTERVAL 1 HOUR") : 0;
        } catch (DatabaseFailure|WrongDatabase) {
            $late = 0; // As for the emails above.
        }
        if ($late) {
            $lines[] = self::WARNING."Bots that wait for too long: $late. The last line of logs/job.log says why.";
        }

        return [$works || !$open, $lines];
    }
}

<?php

namespace App\Tests;

/** A site on a host with a mail server. app:work runs by hand here, so that nothing leaves by itself. */
abstract class EmailTestCase extends OnAHost
{
    /** The only one on which Symfony encrypts from the start. CheckTest needs it too, so both are in one test suite. */
    protected const PORT = 465;
    protected const ADDRESS = 'https://drones.example.test';
    protected static MailServer $server;
    /** What a job on a host would write into its log. */
    protected static string $said = '';

    public static function setUpBeforeClass(): void
    {
        self::$server = new MailServer([self::PORT => 'ssl']);
        self::start('one');
        file_put_contents(self::$site.'/releases/one/config/packages/test.yaml', <<<'YAML'
            framework:
                rate_limiter:
                    # So that a test can let an hour pass for this limit, but not for the one of a day.
                    sign_up_address_hour: { policy: sliding_window, limit: '%env(int:SIGN_UPS_AN_HOUR)%', interval: '1 hour' }
                    # Smaller than on a host, so that a test reaches it sooner.
                    new_session_visitor: { policy: sliding_window, limit: 20, interval: '1 hour' }
            # Most of the time here would go into passwords. AccountsTest has the real cost.
            security: { password_hashers: { App\Entity\Player: { algorithm: auto, cost: 4 } } }
            YAML);
        self::prepare('one');
    }

    public static function tearDownAfterClass(): void
    {
        self::$server->stop();
        parent::tearDownAfterClass();
    }

    protected static function settings(): array
    {
        return ['MAIL_HOST' => 'localhost', 'MAIL_PORT' => self::PORT, 'MAIL_USER' => MailServer::USER, 'MAIL_PASSWORD' => self::$server->password, 'SITE_URL' => self::ADDRESS, 'EMAILS_PER_HOUR' => '10000', 'SIGN_UPS_AN_HOUR' => '100'] + parent::settings();
    }

    /** No log may hold an address, a link or its token, whatever went wrong. */
    protected function tearDown(): void
    {
        $log = self::$site.'/releases/one/var/error.log';
        $written = self::$said.(is_file($log) ? file_get_contents($log) : '');
        self::assertDoesNotMatchRegularExpression('~@|/confirm|/new-password|[A-Za-z0-9_-]{43}|marmalade~', $written);
        self::$server->behave();
        self::fillIn(self::settings());
        self::database()->exec('DELETE FROM '.static::DATABASE.'.sign_up');
        self::database()->exec('DELETE FROM '.static::DATABASE.'.waiting_email');
    }

    protected static function visitor(): Browser
    {
        return new Browser(server: self::address('one'));
    }

    /** Signed up, confirmed and signed in. */
    protected static function player(): Browser
    {
        $player = self::visitor();
        $player->signUp();
        self::work();
        self::assertSame(200, $player->confirmLink(self::link(self::emailsTo($player)[0]))->status);

        return $player;
    }

    /** @return list<string> */
    protected static function job(): array
    {
        return ['env', '-i', 'PATH='.getenv('PATH'), 'SSL_CERT_FILE='.self::$server->certificate, 'php', 'bin/console', 'app:work'];
    }

    /** Runs the job once. */
    protected static function work(int $expected = 0): string
    {
        $job = proc_open(self::job(), [1 => ['pipe', 'w'], 2 => ['redirect', 1]], $pipes, self::$site.'/releases/one');
        self::$said .= $text = stream_get_contents($pipes[1]);
        self::assertSame($expected, proc_close($job), $text);

        return $text;
    }

    /** @return list<array{id: string, subject: string, head: string, text: string}> */
    protected static function emailsTo(Browser $player): array
    {
        $found = [];
        foreach (self::$server->emails() as $email) {
            [$head, $body] = explode("\n\n", $email, 2);
            if (str_contains($head, "\nTo: $player->email\n")) {
                preg_match('/^Message-ID: (.+)$/m', $head, $id);
                $found[] = ['id' => $id[1], 'subject' => iconv_mime_decode_headers($head, 0, 'UTF-8')['Subject'], 'head' => "\n$head\n", 'text' => quoted_printable_decode($body)];
            }
        }

        return $found;
    }

    /** @param array{text: string} $email */
    protected static function link(array $email, string $page = 'confirm'): string
    {
        self::assertSame(1, preg_match("~/#/$page/(\S+)\n~", $email['text'], $link));

        return $link[1];
    }

    /** @return list<array{int, int}> how often each waiting email was refused, and how many tries had no known end */
    protected static function waiting(string $order = 'created_at'): array
    {
        return self::database()->query('SELECT refusals, unfinished FROM '.static::DATABASE.".waiting_email ORDER BY $order")->fetchAll(\PDO::FETCH_NUM);
    }

    protected static function later(int $minutes): void
    {
        self::sql("UPDATE waiting_email SET next_try_at = next_try_at - INTERVAL $minutes * 60 - 20 SECOND");
        self::assertSame('', self::work(), "Not before $minutes minutes have passed.");
        self::sql('UPDATE waiting_email SET next_try_at = next_try_at - INTERVAL 20 SECOND');
    }

    /**
     * Another request at the same moment. It has done this, and needs one more second to finish.
     *
     * @return resource
     */
    protected static function meanwhile(string $statement)
    {
        $process = proc_open(['php', '-r', <<<'PHP'
            $database = new PDO('mysql:host='.getenv('DATABASE_HOST').";dbname=$argv[1]", getenv('DATABASE_USER'), getenv('DATABASE_PASSWORD'));
            $database->beginTransaction();
            $database->exec($argv[2]);
            echo "started\n";
            sleep(1);
            $database->commit();
            PHP, static::DATABASE, $statement], [1 => ['pipe', 'w']], $pipes);
        self::assertSame("started\n", fgets($pipes[1]));

        return $process;
    }

    protected static function rows(string $table): int
    {
        return (int) self::database()->query('SELECT COUNT(*) FROM '.static::DATABASE.".$table")->fetchColumn();
    }

    protected static function sql(string $statement): void
    {
        $database = self::database();
        $database->exec('USE '.static::DATABASE);
        self::assertGreaterThan(0, $database->exec($statement));
    }
}

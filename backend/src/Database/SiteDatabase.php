<?php

namespace App\Database;

use App\Site;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsMiddleware;
use Doctrine\DBAL\Driver;
use Doctrine\DBAL\Driver\Connection;
use Doctrine\DBAL\Driver\Exception;
use Doctrine\DBAL\Driver\Middleware;
use Doctrine\DBAL\Driver\Middleware\AbstractDriverMiddleware;

/**
 * Preprod must never use production's database, or the other way round. So the first migration writes the site's
 * name into an empty database, and no other site can connect to it after that. This covers requests and commands.
 */
#[AsMiddleware]
final class SiteDatabase implements Middleware
{
    private const NO_SUCH_TABLE = 1146;

    public function __construct(private readonly Site $site)
    {
    }

    public function wrap(Driver $driver): Driver
    {
        return new class($driver, $this->site) extends AbstractDriverMiddleware {
            public function __construct(Driver $driver, private readonly Site $site)
            {
                parent::__construct($driver);
            }

            public function connect(#[\SensitiveParameter] array $params): Connection
            {
                $connection = parent::connect($params);
                SiteDatabase::check($connection, $this->site);

                return $connection;
            }
        };
    }

    public static function check(Connection $connection, Site $site): void
    {
        try {
            $owner = $connection->query('SELECT name FROM site')->fetchOne();
        } catch (Exception $failure) {
            if (self::NO_SUCH_TABLE !== $failure->getCode()) {
                throw $failure;
            }
            // Doctrine makes its own table just before the first migration runs.
            if ($connection->query("SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name <> 'doctrine_migration_versions' LIMIT 1")->fetchOne()) {
                throw new WrongDatabase('The database already holds something else. Give this server an empty one, and check DATABASE_NAME in .env.local.');
            }

            return;
        }
        if ($owner !== $site->name) {
            throw new WrongDatabase("The database belongs to $owner, but this is $site->name. Check DATABASE_NAME in .env.local.");
        }
    }
}

<?php

namespace DoctrineMigrations;

use App\Site;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** It has to stay the first one. See src/Database/SiteDatabase.php. */
final class Version20261231090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Write down which site the database belongs to.';
    }

    public function up(Schema $schema): void
    {
        // One statement, because a table without the name would lock this site out too.
        $this->addSql(\sprintf(<<<'SQL'
            CREATE TABLE IF NOT EXISTS site (
                name VARCHAR(100) NOT NULL,
                PRIMARY KEY (name)
            ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
            SELECT %s AS name
            SQL, $this->connection->quote((new Site(\dirname(__DIR__)))->name)));
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE site');
    }

    public function isTransactional(): bool
    {
        return false;
    }
}

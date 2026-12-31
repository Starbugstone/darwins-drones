<?php

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Every statement of a migration must be able to run again, because MariaDB can't undo one. See README.md. */
final class Version20261231100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Create the players.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE IF NOT EXISTS player (
                id BINARY(16) NOT NULL,
                email VARCHAR(180) NOT NULL,
                password VARCHAR(255) NOT NULL,
                role VARCHAR(20) DEFAULT 'player' NOT NULL,
                role_changed_at DATETIME DEFAULT NULL,
                created_at DATETIME NOT NULL,
                UNIQUE INDEX UNIQ_98197A65E7927C74 (email),
                PRIMARY KEY (id)
            ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE player');
    }

    public function isTransactional(): bool
    {
        return false;
    }
}

<?php

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20270101040100 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Give a player five slots for private training saves.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE IF NOT EXISTS garage_save (
                id VARCHAR(32) NOT NULL,
                player_id BINARY(16) NOT NULL,
                slot SMALLINT NOT NULL,
                pending TINYINT(1) NOT NULL,
                name VARCHAR(24) NOT NULL,
                size INT NOT NULL,
                sha256 VARCHAR(64) NOT NULL,
                updated_at DATETIME NOT NULL,
                UNIQUE INDEX garage_slot (player_id, slot, pending),
                INDEX garage_cleanup (pending, updated_at),
                CONSTRAINT garage_owner FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE,
                PRIMARY KEY (id)
            ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE garage_save');
    }

    public function isTransactional(): bool
    {
        return false;
    }
}

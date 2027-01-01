<?php

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20270101040000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keep an optional private nickname for a signed-in player.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE IF NOT EXISTS player_profile (
                id BINARY(16) NOT NULL,
                nickname VARCHAR(24) NOT NULL,
                CONSTRAINT profile_owner FOREIGN KEY (id) REFERENCES player (id) ON DELETE CASCADE,
                PRIMARY KEY (id)
            ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE player_profile');
    }

    public function isTransactional(): bool
    {
        return false;
    }
}

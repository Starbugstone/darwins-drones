<?php

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261231150000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Create the emails that still have to be sent.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE IF NOT EXISTS waiting_email (
                id BINARY(16) NOT NULL,
                kind VARCHAR(20) NOT NULL,
                recipient VARCHAR(180) NOT NULL,
                lang VARCHAR(2) NOT NULL,
                sign_up_id BINARY(16) DEFAULT NULL,
                created_at DATETIME NOT NULL,
                next_try_at DATETIME NOT NULL,
                refusals SMALLINT DEFAULT 0 NOT NULL,
                unfinished SMALLINT DEFAULT 0 NOT NULL,
                INDEX IDX_8E757303146962B (sign_up_id),
                INDEX waiting_email_next_try_at (next_try_at),
                CONSTRAINT FK_8E757303146962B FOREIGN KEY (sign_up_id) REFERENCES sign_up (id) ON DELETE CASCADE,
                PRIMARY KEY (id)
            ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE waiting_email');
    }

    public function isTransactional(): bool
    {
        return false;
    }
}

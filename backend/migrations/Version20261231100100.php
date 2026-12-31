<?php

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261231100100 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Create the sign-ups that wait for a confirmed email address.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE IF NOT EXISTS sign_up (
                id BINARY(16) NOT NULL,
                email VARCHAR(180) NOT NULL,
                password VARCHAR(255) NOT NULL,
                created_at DATETIME NOT NULL,
                INDEX sign_up_email (email),
                INDEX sign_up_created_at (created_at),
                PRIMARY KEY (id)
            ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE sign_up');
    }

    public function isTransactional(): bool
    {
        return false;
    }
}

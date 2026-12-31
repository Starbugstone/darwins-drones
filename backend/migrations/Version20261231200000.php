<?php

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261231200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Create the races of the monthly challenge.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE IF NOT EXISTS race (
                id BINARY(16) NOT NULL,
                opens_at DATETIME NOT NULL,
                closes_at DATETIME NOT NULL,
                brain_kind VARCHAR(40) NOT NULL,
                PRIMARY KEY (id)
            ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE race');
    }

    public function isTransactional(): bool
    {
        return false;
    }
}

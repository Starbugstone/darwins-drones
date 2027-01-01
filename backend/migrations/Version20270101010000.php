<?php

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20270101010000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Count the tries of a mailbox on one day of a race.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE IF NOT EXISTS tries_of_a_day (
                whose VARCHAR(64) NOT NULL,
                day DATE NOT NULL,
                used SMALLINT NOT NULL,
                refused SMALLINT NOT NULL,
                unseen SMALLINT NOT NULL,
                unseen_until DATETIME DEFAULT NULL,
                PRIMARY KEY (whose)
            ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE tries_of_a_day');
    }

    public function isTransactional(): bool
    {
        return false;
    }
}

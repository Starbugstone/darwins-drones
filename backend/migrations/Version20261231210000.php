<?php

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261231210000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Count how often the server has started the flight of an attempt.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE attempt ADD COLUMN IF NOT EXISTS starts SMALLINT DEFAULT 0 NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE attempt DROP COLUMN starts');
    }

    public function isTransactional(): bool
    {
        return false;
    }
}

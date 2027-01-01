<?php

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20270101030000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Set how many seconds every flight of a race takes.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE race ADD COLUMN IF NOT EXISTS flight_seconds SMALLINT DEFAULT 1 NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE race DROP COLUMN flight_seconds');
    }

    public function isTransactional(): bool
    {
        return false;
    }
}

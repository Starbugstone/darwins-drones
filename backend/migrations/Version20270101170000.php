<?php

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20270101170000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keep one result per training division. Existing submissions have no verified training history.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql("ALTER TABLE attempt ADD COLUMN IF NOT EXISTS division VARCHAR(10) DEFAULT 'advanced' NOT NULL");
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE attempt DROP COLUMN division');
    }

    public function isTransactional(): bool
    {
        return false;
    }
}

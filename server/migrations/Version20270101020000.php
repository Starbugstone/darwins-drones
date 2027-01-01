<?php

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20270101020000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Note from which minute on a player may see how an attempt went.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE attempt ADD COLUMN IF NOT EXISTS shown_at DATETIME DEFAULT NULL, ADD INDEX IF NOT EXISTS attempt_race_shown (race_id, shown_at)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE attempt DROP INDEX attempt_race_shown, DROP COLUMN shown_at');
    }

    public function isTransactional(): bool
    {
        return false;
    }
}

<?php

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20270101040200 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Store each training save in parts that fit in a request.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE IF NOT EXISTS garage_chunk (
                save_id VARCHAR(32) NOT NULL,
                part SMALLINT NOT NULL,
                bytes MEDIUMBLOB NOT NULL,
                CONSTRAINT garage_parts FOREIGN KEY (save_id) REFERENCES garage_save (id) ON DELETE CASCADE,
                PRIMARY KEY (save_id, part)
            ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE garage_chunk');
    }

    public function isTransactional(): bool
    {
        return false;
    }
}

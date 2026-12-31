<?php

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261231200100 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Create the attempts of the players in a race.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE IF NOT EXISTS attempt (
                id BINARY(16) NOT NULL,
                race_id BINARY(16) NOT NULL,
                player_id BINARY(16) NOT NULL,
                sent_at DATETIME NOT NULL,
                drone VARCHAR(20) NOT NULL,
                fingerprint VARCHAR(64) NOT NULL,
                state VARCHAR(20) NOT NULL,
                outcome VARCHAR(20) DEFAULT NULL,
                hp SMALLINT DEFAULT NULL,
                gates JSON DEFAULT NULL,
                ms INT DEFAULT NULL,
                reached INT DEFAULT NULL,
                verdict VARCHAR(20) DEFAULT NULL,
                brain MEDIUMBLOB DEFAULT NULL,
                recording MEDIUMBLOB DEFAULT NULL,
                INDEX IDX_18EC026699E6F5DF (player_id),
                INDEX attempt_state (state),
                INDEX attempt_race_state (race_id, state),
                UNIQUE INDEX attempt_same_brain (race_id, player_id, fingerprint),
                CONSTRAINT FK_18EC02666E59D40D FOREIGN KEY (race_id) REFERENCES race (id) ON DELETE CASCADE,
                CONSTRAINT FK_18EC026699E6F5DF FOREIGN KEY (player_id) REFERENCES player (id) ON DELETE CASCADE,
                PRIMARY KEY (id)
            ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE attempt');
    }

    public function isTransactional(): bool
    {
        return false;
    }
}

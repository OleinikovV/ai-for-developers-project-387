<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261219000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Основной тип встречи владельца';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE event_type ADD is_primary BOOLEAN DEFAULT false NOT NULL');
        // У каждого владельца основным становится активная «Консультация», иначе первый активный тип.
        $this->addSql(<<<'SQL'
            UPDATE event_type SET is_primary = true
            WHERE id IN (
                SELECT DISTINCT ON (owner_id) id FROM event_type
                WHERE active
                ORDER BY owner_id, title = 'Консультация' DESC, id
            )
        SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_event_type_primary ON event_type (owner_id) WHERE is_primary');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX uniq_event_type_primary');
        $this->addSql('ALTER TABLE event_type DROP is_primary');
    }
}

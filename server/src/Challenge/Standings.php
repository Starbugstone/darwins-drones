<?php

namespace App\Challenge;

use App\Entity\Race;
use Doctrine\DBAL\Connection;

/** No account identifiers, submitted brains, distances or replays leave this query. */
final readonly class Standings
{
    public function __construct(private Connection $db)
    {
    }

    /** @return list<array{place: int, drone: string, time: ?float, gates: int, hp: int}> */
    public function top(Race $race, Division $division, \DateTimeImmutable $now, bool $final): array
    {
        // Even the cutoff at tenth place must reveal nothing about distance during the month.
        $tie = $final ? 'reached DESC, hp DESC' : 'IF(ms IS NULL, NULL, hp) DESC';
        $rows = $this->db->fetchAllAssociative(<<<SQL
            SELECT drone, ms, JSON_LENGTH(gates) AS passed, hp
            FROM attempt
            WHERE race_id = ? AND division = ? AND state = 'saved' AND (shown_at IS NULL OR shown_at <= ?)
            ORDER BY ms IS NULL, ms, IF(ms IS NULL, JSON_LENGTH(gates), 0) DESC, $tie, sent_at, id
            LIMIT 10
            SQL, [$race->id->toBinary(), $division->value, $now->format('Y-m-d H:i:s')]);
        $board = [];
        $place = 0;
        $lastFailed = null;
        foreach ($rows as $i => $row) {
            $passed = (int) $row['passed'];
            if ($final || null !== $row['ms'] || $lastFailed !== $passed) {
                $place = $i + 1;
            }
            $lastFailed = null === $row['ms'] ? $passed : null;
            $board[] = [
                'place' => $place, 'drone' => $row['drone'],
                'time' => null === $row['ms'] ? null : intdiv((int) $row['ms'], 10) / 100.0,
                'gates' => $passed, 'hp' => (int) $row['hp'],
            ];
        }

        return $board;
    }
}

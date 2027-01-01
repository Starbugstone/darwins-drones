<?php

namespace App\Challenge;

use App\Entity\Race;
use App\Settings;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bridge\Doctrine\Types\UuidType;

/** When a race is open, and when it's really over. */
final class Races
{
    public function __construct(private readonly EntityManagerInterface $entities, private readonly Settings $settings)
    {
    }

    /** The one that takes entries now. */
    public function open(\DateTimeImmutable $now): ?Race
    {
        return $this->settings->challengeEnabled ? $this->first('r.opensAt <= :now AND r.closesAt > :now ORDER BY r.opensAt DESC', $now) : null;
    }

    /** The last one that takes no entries anymore. */
    public function closed(\DateTimeImmutable $now): ?Race
    {
        return $this->settings->challengeEnabled ? $this->first('r.closesAt <= :now ORDER BY r.closesAt DESC', $now) : null;
    }

    /**
     * Whether nothing about a closed race can change anymore. Bots that were sent in the last minutes still fly after
     * its end. Before this says yes, no place in it is final.
     */
    public function isOver(Race $race, \DateTimeImmutable $now): bool
    {
        ['shown' => $shown, 'open' => $open] = $this->entities->createQuery(<<<'DQL'
            SELECT MAX(a.shownAt) AS shown, (SELECT COUNT(b.id) FROM App\Entity\Attempt b WHERE b.race = :race AND b.state IN (:open)) AS open FROM App\Entity\Attempt a WHERE a.race = :race
            DQL)->setParameter('race', $race->id, UuidType::NAME)->setParameter('open', [State::Waiting, State::Asks])->getSingleResult();

        return 0 === (int) $open && (null === $shown || new \DateTimeImmutable($shown) <= $now);
    }

    private function first(string $which, \DateTimeImmutable $now): ?Race
    {
        return $this->entities->createQuery("SELECT r FROM App\Entity\Race r WHERE $which")->setMaxResults(1)->setParameter('now', $now)->getOneOrNullResult();
    }
}

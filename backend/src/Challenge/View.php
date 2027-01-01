<?php

namespace App\Challenge;

use App\Entity\Player;
use App\Entity\Race;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bridge\Doctrine\Types\UuidType;

/**
 * What a player sees of the monthly challenge. PlayerFields lists every field again.
 *
 * Never add a place in the queue, or how long the wait will be. Both would show, second by second, how long each flight
 * takes. A bot whose flight broke off still waits here, until it has used up its starts.
 */
final class View
{
    public function __construct(private readonly EntityManagerInterface $entities, private readonly Races $races, private readonly Tries $tries)
    {
    }

    /** @return array{race: ?array<string, mixed>, lastRace: ?array<string, mixed>, triesLeft: ?int} */
    public function of(Player $player, \DateTimeImmutable $now = new \DateTimeImmutable()): array
    {
        // Both, because a new race opens while the last bots of the old one still fly.
        [$open, $closed] = [$this->races->open($now), $this->races->closed($now)];
        $latest = $open ? $this->attempt($open, $player, 'ORDER BY a.sentAt DESC') : null;

        return [
            'race' => $open ? $this->race($open, 'open', $latest, $player, $now) : null,
            'lastRace' => $closed ? $this->race($closed, $this->races->isOver($closed, $now) ? 'over' : 'last_flights', $this->attempt($closed, $player, 'ORDER BY a.sentAt DESC'), $player, $now) : null,
            'triesLeft' => $open ? $this->tries->left($open->id, $player->getUserIdentifier(), $now) : null,
        ];
    }

    /**
     * How an attempt went, as far as its player may know. Until its minute has come, it looks as if it still flew.
     *
     * @param array{state: State, shownAt: ?\DateTimeImmutable, outcome: ?Outcome, hp: ?int, gates: ?array, ms: ?int, reached: ?int, verdict: ?Verdict} $attempt
     *
     * @return array<string, mixed>
     */
    public static function result(array $attempt, \DateTimeImmutable $now): array
    {
        $state = $attempt['state']->seen($attempt['shownAt'], $now);

        return ['state' => $state->value, ...State::Waiting === $state || null === $attempt['outcome'] ? [] : [
            ...(new Result($attempt['outcome'], $attempt['hp'], $attempt['gates'], $attempt['ms'], $attempt['reached']))->forPlayer(),
            'verdict' => $attempt['verdict']->value,
        ]];
    }

    /** @return array<string, mixed> */
    private function race(Race $race, string $state, ?array $latest, Player $player, \DateTimeImmutable $now): array
    {
        $division = $latest['division'] ?? Division::Advanced;
        $saved = $this->attempt($race, $player, 'AND a.state = :saved AND a.division = :division', ['saved' => State::Saved, 'division' => $division]);
        $standings = new Standings($this->entities->getConnection());

        return [
            'state' => $state,
            'opensAt' => self::time($race->opensAt),
            'closesAt' => self::time($race->closesAt),
            'brainKind' => $race->brainKind,
            'latest' => $latest ? self::shown($latest, $now) : null,
            'saved' => $saved ? self::shown($saved, $now) : null,
            'normal' => $standings->top($race, Division::Normal, $now, 'over' === $state),
            'advanced' => $standings->top($race, Division::Advanced, $now, 'over' === $state),
        ];
    }

    /** @return array<string, mixed> */
    private static function shown(array $attempt, \DateTimeImmutable $now): array
    {
        return ['id' => $attempt['id']->toRfc4122(), 'sentAt' => self::time($attempt['sentAt']), 'drone' => $attempt['drone'], 'division' => $attempt['division']->value, ...self::result($attempt, $now)];
    }

    /** @return ?array<string, mixed> */
    private function attempt(Race $race, Player $player, string $which, array $values = []): ?array
    {
        $query = $this->entities->createQuery("SELECT a.id, a.sentAt, a.drone, a.division, a.state, a.shownAt, a.outcome, a.hp, a.gates, a.ms, a.reached, a.verdict FROM App\Entity\Attempt a WHERE a.race = :race AND a.player = :player $which")
            ->setParameter('race', $race->id, UuidType::NAME)->setParameter('player', $player->getId(), UuidType::NAME);
        foreach ($values as $name => $value) {
            $query->setParameter($name, $value);
        }

        return $query->setMaxResults(1)->getOneOrNullResult();
    }

    private static function time(\DateTimeImmutable $time): string
    {
        return $time->format('Y-m-d\TH:i:s\Z');
    }
}

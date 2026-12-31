<?php

namespace App\Challenge;

use App\Account\Role;
use App\Database\Deadlock;
use App\Entity\Attempt;
use App\Entity\Player;
use App\Entity\Race;
use App\Settings;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Query;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Uid\Uuid;

/**
 * The rules for entries in docs/monthly-championship.md: five tries a day, one saved run, and the question which run to
 * keep. No request reaches this yet, and nothing flies.
 *
 * Every change locks the player first. So of two requests at the same moment, the second one sees what the first has done.
 */
final class Attempts
{
    /** In a race, from midnight to midnight UTC. */
    private const A_DAY = 5;

    public function __construct(
        private readonly EntityManagerInterface $entities,
        private readonly Settings $settings,
    ) {
    }

    /** Keeps the brain until it has flown. This counts as one of the player's tries. */
    public function send(Player $player, string $brainKind, string $brain, string $drone, \DateTimeImmutable $now = new \DateTimeImmutable()): Attempt|Refusal
    {
        $race = $this->openRace($now);
        if (null === $race) {
            return Refusal::Closed;
        }
        $changed = $player->getRoleChangedAt();
        if (Role::Admin === $player->getRole() || (null !== $changed && $changed >= $race->opensAt)) {
            return Refusal::Admin;
        }
        if ($brainKind !== $race->brainKind) {
            return Refusal::OtherBrainKind;
        }

        return $this->locked($player->getId(), function () use ($race, $player, $now, $drone, $brain): Attempt|Refusal {
            $attempt = new Attempt($race, $player, $now, $drone, $brain);
            $earlier = $this->ofPlayer('a.fingerprint, a.state, a.sentAt', $race->id, $player->getId(), ...State::cases());
            $states = array_column($earlier, 'state');
            $today = array_filter($earlier, static fn (array $one): bool => $one['sentAt']->format('Y-m-d') === $now->format('Y-m-d'));
            $refusal = match (true) {
                \in_array($attempt->fingerprint, array_column($earlier, 'fingerprint'), true) => Refusal::SameBrain,
                \in_array(State::Waiting, $states, true) => Refusal::StillFlying,
                \in_array(State::Asks, $states, true) => Refusal::AnswerFirst,
                \count($today) >= self::A_DAY => Refusal::NoTriesLeft,
                default => null,
            };
            if (null === $refusal) {
                $this->entities->persist($attempt);
            }

            return $refusal ?? $attempt;
        });
    }

    /**
     * How the attempt flew. Only the server may say so. The same attempt again changes nothing.
     *
     * @param string $recording the whole flight, for the replay
     */
    public function record(Uuid $id, Result $result, string $recording, \DateTimeImmutable $now = new \DateTimeImmutable()): void
    {
        $attempt = $this->find($id);
        if (null === $attempt) {
            return; // The player has deleted the account.
        }
        $this->locked($attempt['player'], function () use ($id, $attempt, $result, $recording, $now): void {
            if (!$this->is($id, State::Waiting)) {
                return;
            }
            $saved = $this->ofPlayer('NEW App\Challenge\Result(a.outcome, a.hp, a.gates, a.ticks, a.reached)', $attempt['race'], $attempt['player'], State::Saved)[0] ?? null;
            $this->entities->createQuery(<<<'DQL'
                UPDATE App\Entity\Attempt a
                SET a.state = :state, a.outcome = :outcome, a.hp = :hp, a.gates = :gates, a.ticks = :ticks, a.reached = :reached, a.verdict = :verdict, a.recording = :recording
                WHERE a.id = :id
                DQL)
                ->setParameter('id', $id, UuidType::NAME)->setParameter('state', State::Asks)->setParameter('verdict', Verdict::of($result, $saved))
                ->setParameter('outcome', $result->outcome)->setParameter('hp', $result->hp)->setParameter('gates', $result->gates, 'json')
                ->setParameter('ticks', $result->ticks)->setParameter('reached', $result->reached)->setParameter('recording', $recording, 'blob')->execute();
            if (null !== $saved && $result->compareTo($saved) <= 0) {
                $this->drop($id);
            } elseif ($attempt['closesAt'] <= $now) {
                $this->save($id, $attempt['race'], $attempt['player']); // It was sent in time, and nobody can answer anymore.
            }
        });
    }

    /**
     * Which run the player wants to keep.
     *
     * @return bool false if there was nothing to answer: it was answered before, or the race is over
     */
    public function answer(Player $player, Uuid $id, bool $save, \DateTimeImmutable $now = new \DateTimeImmutable()): bool
    {
        $attempt = $this->find($id);
        if (!$this->settings->challengeEnabled || null === $attempt || !$attempt['player']->equals($player->getId()) || $attempt['closesAt'] <= $now) {
            return false;
        }

        return $this->locked($attempt['player'], function () use ($id, $attempt, $save): bool {
            if (!$this->is($id, State::Asks)) {
                return false;
            }
            $save ? $this->save($id, $attempt['race'], $attempt['player']) : $this->drop($id);

            return true;
        });
    }

    /** If a race ends without an answer, the better run counts. So nobody loses a result by closing the page. */
    public function answerForTheAbsent(\DateTimeImmutable $now = new \DateTimeImmutable()): void
    {
        $open = $this->entities->createQuery('SELECT a.id, r.id AS race, p.id AS player FROM App\Entity\Attempt a JOIN a.race r JOIN a.player p WHERE a.state = :asks AND r.closesAt <= :now')
            ->execute(['asks' => State::Asks, 'now' => $now]);
        foreach ($open as ['id' => $id, 'race' => $race, 'player' => $player]) {
            $this->locked($player, function () use ($id, $race, $player): void {
                if ($this->is($id, State::Asks)) {
                    $this->save($id, $race, $player);
                }
            });
        }
    }

    /** One month after a race, only its saved runs stay. They go one by one, for the same reason as in SignUps::removeOld(). */
    public function removeOld(\DateTimeImmutable $now = new \DateTimeImmutable()): void
    {
        $old = $this->entities->createQuery("SELECT a.id FROM App\Entity\Attempt a JOIN a.race r WHERE a.state <> :saved AND DATE_ADD(r.closesAt, 1, 'MONTH') <= :now")
            ->execute(['saved' => State::Saved, 'now' => $now]);
        foreach ($old as ['id' => $id]) {
            Deadlock::retry(fn () => $this->entities->createQuery('DELETE FROM App\Entity\Attempt a WHERE a.id = :id')->setParameter('id', $id, UuidType::NAME)->execute());
        }
    }

    private function openRace(\DateTimeImmutable $now): ?Race
    {
        return $this->settings->challengeEnabled
            ? $this->entities->createQuery('SELECT r FROM App\Entity\Race r WHERE r.opensAt <= :now AND r.closesAt > :now ORDER BY r.opensAt DESC')
                ->setMaxResults(1)->setParameter('now', $now)->getOneOrNullResult()
            : null;
    }

    /** @return array{player: Uuid, race: Uuid, closesAt: \DateTimeImmutable}|null null if there is none, or not anymore */
    private function find(Uuid $id): ?array
    {
        return $this->entities->createQuery('SELECT p.id AS player, r.id AS race, r.closesAt FROM App\Entity\Attempt a JOIN a.race r JOIN a.player p WHERE a.id = :id')
            ->setParameter('id', $id, UuidType::NAME)->getOneOrNullResult();
    }

    private function is(Uuid $id, State $state): bool
    {
        return [] !== $this->entities->createQuery('SELECT a.id FROM App\Entity\Attempt a WHERE a.id = :id AND a.state = :state')
            ->setParameter('id', $id, UuidType::NAME)->setParameter('state', $state)->getResult();
    }

    /** @return list<mixed> */
    private function ofPlayer(string $what, Uuid $race, Uuid $player, State ...$states): array
    {
        return $this->entities->createQuery("SELECT $what FROM App\Entity\Attempt a WHERE a.race = :race AND a.player = :player AND a.state IN (:states)")
            ->setParameter('race', $race, UuidType::NAME)->setParameter('player', $player, UuidType::NAME)->setParameter('states', $states)->getResult();
    }

    /** The run that was saved before keeps only its result. */
    private function save(Uuid $id, Uuid $race, Uuid $player): void
    {
        array_map($this->drop(...), array_column($this->ofPlayer('a.id', $race, $player, State::Saved), 'id'));
        $this->entities->createQuery('UPDATE App\Entity\Attempt a SET a.state = :saved WHERE a.id = :id')
            ->setParameter('id', $id, UuidType::NAME)->setParameter('saved', State::Saved)->execute();
    }

    /** The result and the fingerprint stay for a while. See removeOld(). */
    private function drop(Uuid $id): void
    {
        $this->entities->createQuery('UPDATE App\Entity\Attempt a SET a.state = :not_saved, a.brain = NULL, a.recording = NULL WHERE a.id = :id')
            ->setParameter('id', $id, UuidType::NAME)->setParameter('not_saved', State::NotSaved)->execute();
    }

    /**
     * @template T
     *
     * @param \Closure(): T $change
     *
     * @return T
     */
    private function locked(Uuid $player, \Closure $change): mixed
    {
        return $this->entities->wrapInTransaction(function () use ($player, $change): mixed {
            // This has to be the first statement. The database shows the next ones what it holds at that moment.
            $this->entities->createQuery('SELECT p.id FROM App\Entity\Player p WHERE p.id = :id')->setParameter('id', $player, UuidType::NAME)
                ->setLockMode(LockMode::PESSIMISTIC_WRITE)->getResult(Query::HYDRATE_SCALAR);

            return $change();
        });
    }
}

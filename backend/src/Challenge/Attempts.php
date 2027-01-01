<?php

namespace App\Challenge;

use App\Account\Role;
use App\Database\Deadlock;
use App\Entity\Attempt;
use App\Entity\Player;
use App\Settings;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Query;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Uid\Uuid;

/**
 * The rules for entries in docs/monthly-championship.md: five tries a day, one saved run per division, and the question which run to
 * keep.
 *
 * Every change locks the player first. So of two requests at the same moment, the second one sees what the first has done.
 */
final class Attempts
{
    /** A flight that has broken off so often gets no other turn. */
    public const STARTS = 3;
    /** What one run of the job may settle or delete. The rest waits for the next minute, so that emails always leave. */
    private const AT_ONCE = 1000;

    public function __construct(
        private readonly EntityManagerInterface $entities,
        private readonly Settings $settings,
        private readonly Races $races,
        private readonly Tries $tries,
        private readonly int $atOnce = self::AT_ONCE,
    ) {
    }

    /** Keeps the brain until it has flown. This uses one of the player's tries. */
    public function enter(Player $player, string $brainKind, string $brain, string $drone, \DateTimeImmutable $now = new \DateTimeImmutable(), Division $division = Division::Advanced): Attempt|Refusal
    {
        $race = $this->races->open($now);
        if (null === $race) {
            return Refusal::Closed;
        }

        return $this->locked($player->getId(), function (Role $role, ?\DateTimeImmutable $roleChangedAt) use ($race, $player, $brainKind, $now, $drone, $brain, $division): Attempt|Refusal {
            $attempt = new Attempt($race, $player, $now, $drone, $brain, $division);
            $earlier = $this->ofPlayer('a.fingerprint, a.state, a.shownAt', $race->id, $player->getId(), ...State::cases());
            $states = array_map(static fn (array $one): State => $one['state']->seen($one['shownAt'], $now), $earlier);
            $refusal = match (true) {
                !$this->settings->adminCanCompete && (Role::Admin === $role || $roleChangedAt >= $race->opensAt) => Refusal::Admin,
                $brainKind !== $race->brainKind => Refusal::OtherBrainKind,
                \in_array($attempt->fingerprint, array_column($earlier, 'fingerprint'), true) => Refusal::SameBrain,
                \in_array(State::Waiting, $states, true) => Refusal::StillFlying,
                \in_array(State::Asks, $states, true) => Refusal::AnswerFirst,
                // Last, because it uses one.
                !$this->tries->take($race->id, $player->getUserIdentifier(), $now) => Refusal::NoTriesLeft,
                default => null,
            };
            if (null === $refusal) {
                $this->entities->persist($attempt);
            }

            return $refusal ?? $attempt;
        }) ?? Refusal::NoAccount;
    }

    /**
     * How the attempt flew. Only the server may say so. The same attempt again changes nothing.
     *
     * @param string             $recording the whole flight, for the replay. It shows the cave.
     * @param \DateTimeImmutable $shownAt   see State::seen()
     */
    public function record(Uuid $id, Result $result, #[\SensitiveParameter] string $recording, \DateTimeImmutable $shownAt): void
    {
        $attempt = $this->find($id);
        if (null === $attempt) {
            return; // The player has deleted the account.
        }
        $this->locked($attempt['player'], function () use ($id, $attempt, $result, $recording, $shownAt): void {
            if (!$this->is($id, State::Waiting)) {
                return;
            }
            $saved = $this->saved('NEW App\Challenge\Result(a.outcome, a.hp, a.gates, a.ms, a.reached)', $attempt['race'], $attempt['player'], $attempt['division'])[0] ?? null;
            $this->entities->createQuery(<<<'DQL'
                UPDATE App\Entity\Attempt a
                SET a.state = :state, a.outcome = :outcome, a.hp = :hp, a.gates = :gates, a.ms = :ms, a.reached = :reached, a.verdict = :verdict, a.recording = :recording, a.shownAt = :shownAt
                WHERE a.id = :id
                DQL)
                ->setParameter('id', $id, UuidType::NAME)->setParameter('state', State::Asks)->setParameter('verdict', Verdict::of($result, $saved))
                ->setParameter('outcome', $result->outcome)->setParameter('hp', $result->hp)->setParameter('gates', $result->gates, 'json')
                ->setParameter('ms', $result->ms)->setParameter('reached', $result->reached)->setParameter('recording', $recording, 'blob')->setParameter('shownAt', $shownAt)->execute();
            if (null !== $saved && $result->compareTo($saved) <= 0) {
                $this->drop($id);
            }
        });
    }

    /**
     * The one that flies next. Whoever has waited longest comes first, but a flight that has broken off gets its next
     * turn after all others.
     *
     * @param Uuid ...$without attempts and races that have had their turn
     *
     * @return array{id: Uuid, race: Uuid, seconds: int, starts: int, size: int}|null with the seconds that a flight takes there, and the size of the brain in bytes
     */
    public function next(Uuid ...$without): ?array
    {
        $query = $this->entities->createQuery('SELECT a.id, r.id AS race, r.flightSeconds AS seconds, a.starts, LENGTH(a.brain) AS size FROM App\Entity\Attempt a JOIN a.race r WHERE a.state = :waiting'
            .($without ? ' AND a.id NOT IN (:without) AND r.id NOT IN (:without)' : '').' ORDER BY a.starts, a.sentAt, a.id')->setParameter('waiting', State::Waiting);
        if ($without) {
            $query->setParameter('without', array_map(static fn (Uuid $one): string => $one->toBinary(), $without), ArrayParameterType::BINARY);
        }

        return $query->setMaxResults(1)->getOneOrNullResult();
    }

    /**
     * Counts a start, right before it.
     *
     * @return ?string the brain, or null if it doesn't wait anymore
     */
    public function start(Uuid $id): ?string
    {
        return $this->whileItWaits($id, function () use ($id): string {
            $this->count($id, 1);

            return $this->entities->createQuery('SELECT a.brain FROM App\Entity\Attempt a WHERE a.id = :id')->setParameter('id', $id, UuidType::NAME)->getSingleScalarResult();
        });
    }

    /**
     * Before each flight. The database can hang up on a connection that waits for too long. Then the result of a good
     * flight would be lost, and three of those cost the try. The next question connects again by itself.
     */
    public function hangUp(): void
    {
        $this->entities->getConnection()->close();
    }

    /** That start wasn't the brain's fault, so it doesn't count. */
    public function putBack(Uuid $id): void
    {
        $this->whileItWaits($id, fn () => $this->count($id, -1));
    }

    /** The engine doesn't take this brain. Without this, it would fly forever, and the player could send no other one. */
    public function couldNotFly(Uuid $id, \DateTimeImmutable $shownAt, \DateTimeImmutable $now = new \DateTimeImmutable()): void
    {
        $this->whileItWaits($id, function (array $attempt) use ($id, $shownAt, $now): void {
            $this->end($id, State::CouldNotFly, $shownAt);
            $this->tries->giveBack($attempt['race'], $attempt['email'], $attempt['sentAt'], $shownAt, $now);
        });
    }

    /** It has broken off too often. See State::Crashed. */
    public function crashed(Uuid $id, \DateTimeImmutable $shownAt): void
    {
        $this->whileItWaits($id, fn () => $this->end($id, State::Crashed, $shownAt));
    }

    /**
     * Which run the player wants to keep.
     *
     * @return bool false if there was nothing to answer: it was answered before, its minute hasn't come, or the race is over
     */
    public function answer(Player $player, Uuid $id, bool $save, \DateTimeImmutable $now = new \DateTimeImmutable()): bool
    {
        $attempt = $this->find($id);
        if (!$this->settings->challengeEnabled || null === $attempt || !$attempt['player']->equals($player->getId()) || $attempt['closesAt'] <= $now) {
            return false;
        }

        return $this->locked($attempt['player'], function () use ($id, $attempt, $save, $now): bool {
            if (!$this->is($id, State::Asks, $now)) {
                return false;
            }
            $save ? $this->save($id, $attempt['race'], $attempt['player'], $attempt['division']) : $this->drop($id);

            return true;
        }) ?? false;
    }

    /**
     * If a race ends without an answer, the better run counts. So nobody loses a result by closing the page. This waits for
     * the minute of the result too, because the saved run would change before the player may notice.
     */
    public function answerForTheAbsent(\DateTimeImmutable $now = new \DateTimeImmutable()): void
    {
        $open = $this->entities->createQuery('SELECT a.id, r.id AS race, p.id AS player, a.division FROM App\Entity\Attempt a JOIN a.race r JOIN a.player p WHERE a.state = :asks AND r.closesAt <= :now AND (a.shownAt IS NULL OR a.shownAt <= :now)')
            ->setMaxResults($this->atOnce)->execute(['asks' => State::Asks, 'now' => $now]);
        foreach ($open as ['id' => $id, 'race' => $race, 'player' => $player, 'division' => $division]) {
            $this->locked($player, function () use ($id, $race, $player, $division): void {
                if ($this->is($id, State::Asks)) {
                    $this->save($id, $race, $player, $division);
                }
            });
        }
    }

    /**
     * One month after a race, only its saved runs stay. The others go one by one, for the same reason as in SignUps::removeOld().
     * A question that is still open waits for answerForTheAbsent(), because it can hold the player's best run.
     */
    public function removeOld(\DateTimeImmutable $now = new \DateTimeImmutable()): void
    {
        $old = $this->entities->createQuery("SELECT a.id FROM App\Entity\Attempt a JOIN a.race r WHERE a.state NOT IN (:kept) AND DATE_ADD(r.closesAt, 1, 'MONTH') <= :now")
            ->setMaxResults($this->atOnce)->execute(['kept' => [State::Saved, State::Asks], 'now' => $now]);
        foreach ($old as ['id' => $id]) {
            Deadlock::retry(fn () => $this->entities->createQuery('DELETE FROM App\Entity\Attempt a WHERE a.id = :id')->setParameter('id', $id, UuidType::NAME)->execute());
        }
    }

    /** @return array{player: Uuid, email: string, race: Uuid, closesAt: \DateTimeImmutable, sentAt: \DateTimeImmutable, division: Division}|null null if there is none, or not anymore */
    private function find(Uuid $id): ?array
    {
        return $this->entities->createQuery('SELECT p.id AS player, p.email, r.id AS race, r.closesAt, a.sentAt, a.division FROM App\Entity\Attempt a JOIN a.race r JOIN a.player p WHERE a.id = :id')
            ->setParameter('id', $id, UuidType::NAME)->getOneOrNullResult();
    }

    /** @param ?\DateTimeImmutable $now for a player's request, which may only know what the player sees */
    private function is(Uuid $id, State $state, ?\DateTimeImmutable $now = null): bool
    {
        $found = $this->entities->createQuery('SELECT a.state, a.shownAt FROM App\Entity\Attempt a WHERE a.id = :id')->setParameter('id', $id, UuidType::NAME)->getOneOrNullResult();

        return null !== $found && $state === ($now ? $found['state']->seen($found['shownAt'], $now) : $found['state']);
    }

    /**
     * @template T
     *
     * @param \Closure(array{race: Uuid, email: string, sentAt: \DateTimeImmutable, division: Division}): T $change
     *
     * @return T|null null if it's gone, or doesn't wait anymore
     */
    private function whileItWaits(Uuid $id, \Closure $change): mixed
    {
        $attempt = $this->find($id);

        return $attempt ? $this->locked($attempt['player'], fn (): mixed => $this->is($id, State::Waiting) ? $change($attempt) : null) : null;
    }

    private function count(Uuid $id, int $starts): void
    {
        $this->entities->createQuery('UPDATE App\Entity\Attempt a SET a.starts = a.starts + :starts WHERE a.id = :id')
            ->setParameter('id', $id, UuidType::NAME)->setParameter('starts', $starts)->execute();
    }

    /** @return list<mixed> */
    private function ofPlayer(string $what, Uuid $race, Uuid $player, State ...$states): array
    {
        return $this->entities->createQuery("SELECT $what FROM App\Entity\Attempt a WHERE a.race = :race AND a.player = :player AND a.state IN (:states)")
            ->setParameter('race', $race, UuidType::NAME)->setParameter('player', $player, UuidType::NAME)->setParameter('states', $states)->getResult();
    }

    /** @return list<mixed> */
    private function saved(string $what, Uuid $race, Uuid $player, Division $division): array
    {
        return $this->entities->createQuery("SELECT $what FROM App\Entity\Attempt a WHERE a.race = :race AND a.player = :player AND a.division = :division AND a.state = :saved")
            ->setParameter('race', $race, UuidType::NAME)->setParameter('player', $player, UuidType::NAME)
            ->setParameter('division', $division)->setParameter('saved', State::Saved)->getResult();
    }

    /** The run that was saved before keeps only its result. */
    private function save(Uuid $id, Uuid $race, Uuid $player, Division $division): void
    {
        array_map($this->drop(...), array_column($this->saved('a.id', $race, $player, $division), 'id'));
        $this->entities->createQuery('UPDATE App\Entity\Attempt a SET a.state = :saved WHERE a.id = :id')
            ->setParameter('id', $id, UuidType::NAME)->setParameter('saved', State::Saved)->execute();
    }

    /** The result and the fingerprint stay for a while. See removeOld(). */
    private function drop(Uuid $id): void
    {
        $this->entities->createQuery('UPDATE App\Entity\Attempt a SET a.state = :state, a.brain = NULL, a.recording = NULL WHERE a.id = :id')
            ->setParameter('id', $id, UuidType::NAME)->setParameter('state', State::NotSaved)->execute();
    }

    /** Without a result. */
    private function end(Uuid $id, State $state, \DateTimeImmutable $shownAt): void
    {
        $this->entities->createQuery('UPDATE App\Entity\Attempt a SET a.state = :state, a.brain = NULL, a.shownAt = :shownAt WHERE a.id = :id')
            ->setParameter('id', $id, UuidType::NAME)->setParameter('state', $state)->setParameter('shownAt', $shownAt)->execute();
    }

    /**
     * @template T
     *
     * @param \Closure(Role, ?\DateTimeImmutable): T $change gets the player's role, and when it last changed
     *
     * @return T|null null if the account is gone
     */
    private function locked(Uuid $player, \Closure $change): mixed
    {
        return $this->entities->wrapInTransaction(function () use ($player, $change): mixed {
            // This has to be the first statement. The database shows the next ones what it holds at that moment.
            $found = $this->entities->createQuery('SELECT p.role, p.roleChangedAt FROM App\Entity\Player p WHERE p.id = :id')->setParameter('id', $player, UuidType::NAME)
                ->setLockMode(LockMode::PESSIMISTIC_WRITE)->getOneOrNullResult(Query::HYDRATE_ARRAY);

            return $found ? $change($found['role'], $found['roleChangedAt']) : null;
        });
    }
}

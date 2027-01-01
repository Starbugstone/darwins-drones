<?php

namespace App\Account;

use App\Challenge\State;
use App\Challenge\View;
use App\Entity\Player;
use App\Entity\SignUp;
use App\Entity\WaitingEmail;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Query;
use Symfony\Bridge\Doctrine\Types\UuidType;

/**
 * Everything that the database holds about a player, for that player to read or to delete.
 *
 * OwnDataTest looks at every table and column. It fails for a new one until both methods here cover it, or until the
 * test says why the export leaves it out. A table that points to player can go by itself, with ON DELETE CASCADE.
 */
final class OwnData
{
    public function __construct(private readonly EntityManagerInterface $entities, private readonly Garage $garage)
    {
    }

    /** @return array<string, mixed> */
    public function export(Player $player, \DateTimeImmutable $now = new \DateTimeImmutable()): array
    {
        $about = fn (string $entity, string $address): array => $this->entities->getRepository($entity)->findBy([$address => $player->getUserIdentifier()], ['createdAt' => 'ASC']);

        return [
            'exportedAt' => self::time($now),
            'account' => [
                'id' => $player->getId()->toRfc4122(),
                'email' => $player->getUserIdentifier(),
                'role' => $player->getRole()->value,
                'roleChangedAt' => self::time($player->getRoleChangedAt()),
                'createdAt' => self::time($player->getCreatedAt()),
            ],
            'signUps' => array_map(static fn (SignUp $signUp): array => ['createdAt' => self::time($signUp->createdAt)], $about(SignUp::class, 'email')),
            'waitingEmails' => array_map(static fn (WaitingEmail $email): array => [
                'kind' => $email->kind,
                'lang' => $email->lang,
                'createdAt' => self::time($email->createdAt),
            ], $about(WaitingEmail::class, 'recipient')),
            'attempts' => $this->attempts($player, $now),
            ...$this->garage->view($player),
        ];
    }

    /** @return list<array<string, mixed>> the server's own notes about each attempt are left out, because they tell something about the cave */
    private function attempts(Player $player, \DateTimeImmutable $now): array
    {
        $attempts = $this->entities->createQuery('SELECT r.opensAt, a.sentAt, a.drone, a.division, a.brain, a.fingerprint, a.state, a.shownAt, a.outcome, a.hp, a.gates, a.ms, a.reached, a.verdict FROM App\Entity\Attempt a JOIN a.race r WHERE a.player = :player ORDER BY a.sentAt')
            ->setParameter('player', $player->getId(), UuidType::NAME)->toIterable();
        $shown = [];
        foreach ($attempts as $attempt) {
            $result = View::result($attempt, $now);
            $shown[] = [
                'raceOpensAt' => self::time($attempt['opensAt']),
                'sentAt' => self::time($attempt['sentAt']),
                'drone' => $attempt['drone'],
                'division' => $attempt['division']->value,
                // Most brains go when their flight is over. So as long as nobody may notice that, this says nothing about them.
                ...State::Waiting->value === $result['state'] ? [] : ['brain' => null === $attempt['brain'] ? null : base64_encode(stream_get_contents($attempt['brain']))],
                'fingerprint' => $attempt['fingerprint'],
                ...$result,
            ];
        }

        return $shown;
    }

    /**
     * At once and for good. It also ends every session, because each request reads the player again.
     *
     * @return bool false if this is the only admin. Nobody could then look after the players.
     */
    public function delete(Player $player): bool
    {
        return $this->entities->wrapInTransaction(function () use ($player): bool {
            if (Role::Admin === $player->getRole() && $this->lockAdmins() < 2) {
                return false;
            }
            // The player goes first. A new password at the same moment then either waits and finds nobody, or its email
            // is already there to be deleted.
            $this->entities->createQuery('DELETE FROM App\Entity\Player p WHERE p.id = :id')->setParameter('id', $player->getId(), UuidType::NAME)->execute();
            // One by one. The emails have no index for the address, so a DELETE for it would lock those of everyone.
            foreach ([SignUp::class => 'email', WaitingEmail::class => 'recipient'] as $entity => $address) {
                foreach ($this->entities->createQuery("SELECT e.id FROM $entity e WHERE e.$address = :email")->execute(['email' => $player->getUserIdentifier()]) as ['id' => $id]) {
                    $this->entities->createQuery("DELETE FROM $entity e WHERE e.id = :id")->setParameter('id', $id, UuidType::NAME)->execute();
                }
            }

            return true;
        });
    }

    /** How many there are. The last two can't both go at the same moment, because the second one has to wait here. */
    private function lockAdmins(): int
    {
        return \count($this->entities->createQuery('SELECT p FROM App\Entity\Player p WHERE p.role = :admin')
            ->setParameter('admin', Role::Admin)->setLockMode(LockMode::PESSIMISTIC_WRITE)->getResult(Query::HYDRATE_SCALAR));
    }

    private static function time(?\DateTimeImmutable $time): ?string
    {
        return $time?->format('Y-m-d\TH:i:s\Z');
    }
}

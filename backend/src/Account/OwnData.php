<?php

namespace App\Account;

use App\Challenge\Result;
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
    public function __construct(private readonly EntityManagerInterface $entities)
    {
    }

    /** @return array<string, mixed> */
    public function export(Player $player): array
    {
        $about = fn (string $entity, string $address): array => $this->entities->getRepository($entity)->findBy([$address => $player->getUserIdentifier()], ['createdAt' => 'ASC']);

        return [
            'exportedAt' => self::time(new \DateTimeImmutable()),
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
            'attempts' => $this->attempts($player),
        ];
    }

    /** @return list<array<string, mixed>> the server's own notes about each attempt are left out, because they tell something about the cave */
    private function attempts(Player $player): array
    {
        $attempts = $this->entities->createQuery('SELECT r.opensAt, a.sentAt, a.drone, a.brain, a.fingerprint, a.state, a.outcome, a.hp, a.gates, a.ticks, a.reached, a.verdict FROM App\Entity\Attempt a JOIN a.race r WHERE a.player = :player ORDER BY a.sentAt')
            ->setParameter('player', $player->getId(), UuidType::NAME)->toIterable();
        $shown = [];
        foreach ($attempts as $attempt) {
            $shown[] = [
                'raceOpensAt' => self::time($attempt['opensAt']),
                'sentAt' => self::time($attempt['sentAt']),
                'drone' => $attempt['drone'],
                'brain' => null === $attempt['brain'] ? null : base64_encode(stream_get_contents($attempt['brain'])),
                'fingerprint' => $attempt['fingerprint'],
                'state' => $attempt['state']->value,
                // Nothing yet if it hasn't flown.
                ...null === $attempt['outcome'] ? [] : [
                    ...(new Result($attempt['outcome'], $attempt['hp'], $attempt['gates'], $attempt['ticks'], $attempt['reached']))->forPlayer(),
                    'verdict' => $attempt['verdict']->value,
                ],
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

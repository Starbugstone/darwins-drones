<?php

namespace App\Account;

use App\Entity\Player;
use App\Http\ApiProblem;
use App\Http\Problem;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;

/**
 * The server stores private training saves as opaque bytes. No part of a save proves a result or earns a reward.
 * A slot keeps its previous revision until every byte of the new one has been checked.
 */
final class Garage
{
    private const QUOTA = 100_000_000;
    private const PART = 393_216;

    public function __construct(private readonly Connection $db)
    {
    }

    /** @return array{nickname: ?string, bots: list<array<string, string|int>>} */
    public function view(Player $player): array
    {
        $id = $player->getId()->toBinary();
        $nickname = $this->db->fetchOne('SELECT nickname FROM player_profile WHERE id = ?', [$id]);
        $bots = $this->db->fetchAllAssociative('SELECT id, slot, name, size, sha256, updated_at FROM garage_save WHERE player_id = ? AND pending = 0 ORDER BY slot', [$id]);

        return [
            'nickname' => false === $nickname ? null : '@'.$nickname,
            'bots' => array_map(static fn (array $bot): array => [
                'slot' => (int) $bot['slot'],
                'name' => '@'.$bot['name'],
                'revision' => $bot['id'],
                'size' => $bot['size'].' B',
                'sha256' => $bot['sha256'],
                'updatedAt' => str_replace(' ', 'T', $bot['updated_at']).'Z',
            ], $bots),
        ];
    }

    public function profile(Player $player, string $previous, ?string $nickname): void
    {
        $this->change($player, function (string $id) use ($previous, $nickname): void {
            $current = $this->db->fetchOne('SELECT nickname FROM player_profile WHERE id = ?', [$id]);
            if ((string) $current !== $previous) {
                throw new ApiProblem(Problem::SaveConflict);
            }
            if (null === $nickname) {
                $this->db->delete('player_profile', ['id' => $id]);
            } else {
                $this->db->executeStatement('INSERT INTO player_profile (id, nickname) VALUES (?, ?) ON DUPLICATE KEY UPDATE nickname = VALUES(nickname)', [$id, $nickname]);
            }
        });
    }

    public function begin(Player $player, int $slot, string $revision, string $name, int $size, string $sha256): string
    {
        $upload = bin2hex(random_bytes(16));
        $this->change($player, function (string $id) use ($slot, $revision, $name, $size, $sha256, $upload): void {
            $this->expectRevision($id, $slot, $revision);
            $used = $this->db->fetchOne('SELECT SUM(size) FROM garage_save WHERE player_id = ? AND slot <> ? AND pending = 0', [$id, $slot]);
            if ($size + (int) $used > self::QUOTA) {
                throw new ApiProblem(Problem::StorageFull);
            }
            // Only one upload per player. Starting another cancels this one, even from a second device.
            $this->db->delete('garage_save', ['player_id' => $id, 'pending' => 1]);
            $this->db->executeStatement('INSERT INTO garage_save (id, player_id, slot, pending, name, size, sha256, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?, UTC_TIMESTAMP())',
                [$upload, $id, $slot, $name, $size, $sha256]);
        });

        return $upload;
    }

    public function receive(Player $player, string $upload, int $index, string $data): void
    {
        $this->change($player, function (string $id) use ($upload, $index, $data): void {
            $pending = $this->pending($id, $upload);
            $next = (int) $this->db->fetchOne('SELECT COUNT(*) FROM garage_chunk WHERE save_id = ?', [$upload]);
            $expected = min(self::PART, $pending['size'] - $next * self::PART);
            $bytes = base64_decode($data, true);
            if ($index !== $next || false === $bytes || \strlen($bytes) !== $expected || base64_encode($bytes) !== $data) {
                throw new ApiProblem(Problem::InvalidRequest);
            }
            $this->db->insert('garage_chunk', ['save_id' => $upload, 'part' => $index, 'bytes' => $bytes], ['bytes' => ParameterType::BINARY]);
        });
    }

    public function commit(Player $player, string $upload): void
    {
        $this->change($player, function (string $id) use ($upload): void {
            $pending = $this->pending($id, $upload);
            $size = (int) $pending['size'];
            if ((int) $this->db->fetchOne('SELECT COUNT(*) FROM garage_chunk WHERE save_id = ?', [$upload]) !== (int) ceil($size / self::PART)) {
                throw new ApiProblem(Problem::InvalidRequest);
            }
            // PDO buffers a whole result. Read one part at a time even for a 100 MB save.
            $digest = hash_init('sha256');
            for ($i = 0; $i * self::PART < $size; ++$i) {
                hash_update($digest, $this->db->fetchOne('SELECT bytes FROM garage_chunk WHERE save_id = ? AND part = ?', [$upload, $i]));
            }
            if (hash_final($digest) !== $pending['sha256']) {
                throw new ApiProblem(Problem::InvalidRequest);
            }
            // No other revision can have taken its place. Both begin() and release() cancel a pending replacement.
            $this->db->delete('garage_save', ['player_id' => $id, 'slot' => $pending['slot'], 'pending' => 0]);
            $this->db->executeStatement('UPDATE garage_save SET pending = 0, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$upload]);
        });
    }

    public function chunk(Player $player, string $revision, int $index): string
    {
        $bytes = $this->db->fetchOne(
            'SELECT c.bytes FROM garage_chunk c JOIN garage_save s ON c.save_id = s.id WHERE s.player_id = ? AND s.pending = 0 AND s.id = ? AND c.part = ?',
            [$player->getId()->toBinary(), $revision, $index]
        );

        return false === $bytes ? throw new ApiProblem(Problem::NotFound) : 'data:application/octet-stream;base64,'.base64_encode($bytes);
    }

    public function release(Player $player, int $slot, string $revision): void
    {
        $this->change($player, function (string $id) use ($slot, $revision): void {
            $this->expectRevision($id, $slot, $revision);
            $this->db->delete('garage_save', ['player_id' => $id, 'slot' => $slot]);
        });
    }

    public function removeOld(): void
    {
        $this->db->executeStatement('DELETE FROM garage_save WHERE pending = 1 AND updated_at <= UTC_TIMESTAMP() - INTERVAL 1 HOUR');
    }

    /** @return array{slot: int, size: int, sha256: string} */
    private function pending(string $id, string $upload): array
    {
        // Cleanup can run during the request. Hold this row until the transaction finishes.
        return $this->db->fetchAssociative(
            'SELECT slot, size, sha256 FROM garage_save WHERE player_id = ? AND id = ? AND pending = 1 AND updated_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR FOR UPDATE',
            [$id, $upload]
        ) ?: throw new ApiProblem(Problem::SaveConflict);
    }

    private function expectRevision(string $id, int $slot, string $revision): void
    {
        $current = $this->db->fetchOne('SELECT id FROM garage_save WHERE player_id = ? AND slot = ? AND pending = 0', [$id, $slot]);
        if ((string) $current !== $revision) {
            throw new ApiProblem(Problem::SaveConflict);
        }
    }

    /** Serialize every writer for this player, including the first one in an empty garage and account deletion. */
    private function change(Player $player, \Closure $write): void
    {
        $this->db->transactional(function () use ($player, $write): void {
            $id = $player->getId()->toBinary();
            if (false === $this->db->fetchOne('SELECT id FROM player WHERE id = ? FOR UPDATE', [$id])) {
                throw new ApiProblem(Problem::NotSignedIn);
            }
            $write($id);
        });
    }
}

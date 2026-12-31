<?php

namespace App\Challenge;

/** How an official flight went, and the order of two of them. The server flew it. A browser never sends one. */
final readonly class Result
{
    /** The engine's. engine-values.test.mjs compares the two. */
    private const TICKS_PER_SECOND = 120;

    public function __construct(
        public Outcome $outcome,
        public int $hp,
        /** @var list<array{int, int}> the tick and the HP at each gate that she passed in order */
        public array $gates,
        /** The tick of the finish. A failed flight has none, because its end would tell how far away a wall is. */
        public ?int $ticks = null,
        /**
         * For a failed flight, the furthest point that she reached on the way to the next gate, measured along the
         * middle of the cave. In whole ten-thousandths of a unit, because a fraction can come back from the database
         * with another last digit, and the same distance would then look further. It never leaves the server.
         */
        public ?int $reached = null,
    ) {
        if ((Outcome::Finished === $outcome) !== (null !== $ticks) || (null === $ticks) === (null === $reached)) {
            throw new \InvalidArgumentException('A finish has a time, and a failed flight has a distance.');
        }
    }

    /** 1 if this run is better, -1 if it's worse. With 0, the one that was sent first is ahead. */
    public function compareTo(self $other): int
    {
        return $this->rank() <=> $other->rank();
    }

    /**
     * What the player may see. The times are cut, so a gate never seems later than the finish.
     *
     * @return array{outcome: string, time: float|null, hp: int, gates: list<array{time: float, hp: int}>}
     */
    public function forPlayer(): array
    {
        return [
            'outcome' => $this->outcome->value,
            'time' => null === $this->ticks ? null : self::seconds($this->ticks, 100),
            'hp' => $this->hp,
            // Coarser than the finish, because each of these times tells something about the cave.
            'gates' => array_map(static fn (array $gate): array => ['time' => self::seconds($gate[0], 10), 'hp' => $gate[1]], $this->gates),
        ];
    }

    /** @return list<int> compared from the left */
    private function rank(): array
    {
        return null !== $this->ticks
            ? [1, -$this->ticks, 0, $this->hp]
            : [0, \count($this->gates), $this->reached, $this->hp];
    }

    private static function seconds(int $ticks, int $parts): float
    {
        return intdiv($ticks * $parts, self::TICKS_PER_SECOND) / $parts;
    }
}

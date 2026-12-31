<?php

namespace App\Challenge;

/** How an official flight went, and the order of two of them. The server flew it. A browser never sends one. */
final readonly class Result
{
    public function __construct(
        public Outcome $outcome,
        public int $hp,
        /** @var list<array{int, int}> the milliseconds and the HP at each gate that she passed in order */
        public array $gates,
        /** The milliseconds until the finish. A failed flight has none, because its end would tell how far away a wall is. */
        public ?int $ms = null,
        /**
         * For a failed flight, the furthest point that she reached on the way to the next gate, measured along the
         * middle of the cave. In whole ten-thousandths of a unit, because a fraction can come back from the database
         * with another last digit, and the same distance would then look further. It never leaves the server.
         */
        public ?int $reached = null,
    ) {
        if ((Outcome::Finished === $outcome) !== (null !== $ms) || (null === $ms) === (null === $reached)) {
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
            'time' => null === $this->ms ? null : intdiv($this->ms, 10) / 100.0,
            'hp' => $this->hp,
            // Coarser than the finish, because each of these times tells something about the cave.
            'gates' => array_map(static fn (array $gate): array => ['time' => intdiv($gate[0], 100) / 10.0, 'hp' => $gate[1]], $this->gates),
        ];
    }

    /** @return list<int> compared from the left */
    private function rank(): array
    {
        return null !== $this->ms
            ? [1, -$this->ms, 0, $this->hp]
            : [0, \count($this->gates), $this->reached, $this->hp];
    }
}

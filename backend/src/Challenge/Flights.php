<?php

namespace App\Challenge;

use Symfony\Component\Uid\Uuid;

/**
 * Flies the entries that wait, one after the other. The emails have had their turn by then.
 *
 * A player may never learn how long a flight took, because the time until a crash tells how far away a wall is. So
 * every flight takes a fixed number of full seconds, whatever its end is. Its race sets that number. It also means that
 * the order of the entries alone decides who flies in which minute. Otherwise a second account could measure the first.
 */
final class Flights
{
    /** Seconds after the job began. No flight starts later, so the job is over before the next minute. */
    private const UNTIL = 35;
    /** Seconds of flights in one run. The emails before them can only take from it. */
    private const AT_MOST = 30;
    /** Seconds that one turn can take: a flight, a harmless brain, and what each of them lacks to its full seconds. */
    private const LONGEST_TURN = 25;

    /** Seconds of this run that no flight has used. */
    private int $left = 0;

    /** @var array<string, bool> whether a harmless brain got through the cave of this race. It flies once per run. */
    private array $harmless = [];

    public function __construct(private readonly Attempts $attempts, private readonly Engine $engine)
    {
    }

    /**
     * @param int $began when the job did
     *
     * @return iterable<string> what the owner should know. It names no player, and says nothing about a cave.
     */
    public function flyWaiting(int $began): iterable
    {
        $this->harmless = [];
        $this->left = min(self::AT_MOST, $began + self::UNTIL - time());
        $done = [];
        // If the next one doesn't fit anymore, a shorter one from another race doesn't overtake it. The clock only matters if
        // the database is slow. It tells nothing about a flight, because each one takes its full seconds.
        while ($this->left > 0 && time() < $began + self::UNTIL && ($next = $this->attempts->next(...$done)) && $next['seconds'] <= $this->left) {
            $done[] = $next['id']; // One that breaks off tries again in another minute, when the host may have more room.
            try {
                if ($trouble = $this->turn(...$next)) {
                    yield $trouble;
                }
            } catch (CantFly $failure) {
                // Also after three starts without a verdict, when this turn has counted none. If even a harmless brain can't
                // fly there, the host may have been to blame for those too. So the player's bot gets one more flight.
                $this->attempts->putBack($next['id']);
                $done[] = $next['race'];
                yield "No bot can fly in the race {$next['race']}, so its entries wait. {$failure->getMessage()}";
            }
        }
    }

    /**
     * @return ?string what the owner should know
     *
     * @throws CantFly
     */
    private function turn(Uuid $id, Uuid $race, int $seconds, int $starts, int $size): ?string
    {
        $began = time();
        $shownAt = static fn (): \DateTimeImmutable => self::shownAt($began, time());
        // With all its starts used up and no verdict, something has stopped the whole job each time.
        if ($starts < Attempts::STARTS) {
            if (null === $brain = $this->attempts->start($id)) {
                return null; // The player has just deleted the account.
            }
            ++$starts;
            $flight = $this->fly($race, $seconds, $brain);
            if ($flight instanceof Flight) {
                $this->attempts->record($id, $flight->result, $flight->recording, $shownAt());

                return null;
            }
            if (NoFlight::Refused === $flight) {
                $this->attempts->couldNotFly($id, $shownAt());

                return null;
            }
        }
        // Nobody pays for a fault of the host. This brain is all zeros, so it runs every jet at half power.
        $this->harmless[(string) $race] ??= $this->fly($race, $seconds, str_repeat("\0", $size)) instanceof Flight;
        if (!$this->harmless[(string) $race]) {
            throw new CantFly('Even a harmless brain breaks off there.');
        }
        if ($starts < Attempts::STARTS) {
            return "The flight of the entry $id broke off. It gets another turn.";
        }
        $this->attempts->crashed($id, $shownAt());

        return "The flight of the entry $id broke off $starts times, so this try is used up.";
    }

    /**
     * The full minute from which on the player may see how a turn went. It comes from the start of the turn. If two flights
     * begin just before a full minute, the longer one would otherwise show a minute later. Only a turn that took far too
     * long, for example because the owner ran app:check meanwhile, shows in the next minute after its end.
     */
    public static function shownAt(int $began, int $ended): \DateTimeImmutable
    {
        return new \DateTimeImmutable('@'.(intdiv(max($began + self::LONGEST_TURN, $ended), 60) + 1) * 60);
    }

    /**
     * @param int $seconds that it takes at least. A longer flight takes as many again.
     *
     * @throws CantFly
     */
    private function fly(Uuid $race, int $seconds, #[\SensitiveParameter] string $brain): Flight|NoFlight
    {
        $this->attempts->hangUp();
        $began = hrtime(true);
        try {
            return $this->engine->fly($race, $brain);
        } finally {
            $took = intdiv(hrtime(true) - $began, 1000);
            $takes = (intdiv($took, $seconds * 1_000_000) + 1) * $seconds;
            $this->left -= $takes;
            usleep($takes * 1_000_000 - $took);
        }
    }
}

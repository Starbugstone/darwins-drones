<?php

namespace App\Challenge;

use Symfony\Component\Uid\Uuid;

/**
 * Flies the entries that wait, one after the other. The emails have had their turn by then.
 *
 * A player may never learn how long a flight took, because the time until a crash tells how far away a wall is. So
 * every answer comes after a full second, whatever it is.
 */
final class Flights
{
    /** Seconds after the job began. No flight starts later, so the job is over before the next minute. */
    private const UNTIL = 35;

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
        $done = [];
        while (time() < $began + self::UNTIL && $next = $this->attempts->next(...$done)) {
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
    private function turn(Uuid $id, Uuid $race, int $starts, int $size): ?string
    {
        // With all its starts used up and no verdict, something has stopped the whole job each time.
        if ($starts < Attempts::STARTS) {
            if (null === $brain = $this->attempts->start($id)) {
                return null; // The player has just deleted the account.
            }
            ++$starts;
            $flight = $this->fly($race, $brain);
            if ($flight instanceof Flight) {
                $this->attempts->record($id, $flight->result, $flight->recording);

                return null;
            }
            if (NoFlight::Refused === $flight) {
                $this->attempts->couldNotFly($id);

                return null;
            }
        }
        // Nobody pays for a fault of the host. This brain is all zeros, so it runs every jet at half power.
        $this->harmless[(string) $race] ??= $this->fly($race, str_repeat("\0", $size)) instanceof Flight;
        if (!$this->harmless[(string) $race]) {
            throw new CantFly('Even a harmless brain breaks off there.');
        }
        if ($starts < Attempts::STARTS) {
            return "The flight of the entry $id broke off. It gets another turn.";
        }
        $this->attempts->crashed($id);

        return "The flight of the entry $id broke off $starts times, so this try is used up.";
    }

    /** @throws CantFly */
    private function fly(Uuid $race, #[\SensitiveParameter] string $brain): Flight|NoFlight
    {
        $this->attempts->hangUp();
        $began = hrtime(true);
        $flight = $this->engine->fly($race, $brain);
        usleep(1_000_000 - intdiv(hrtime(true) - $began, 1000) % 1_000_000);

        return $flight;
    }
}

<?php

namespace App\Challenge;

/** A player has at most one attempt in each of the first three states in a race. */
enum State: string
{
    /** It hasn't flown yet. */
    case Waiting = 'waiting';
    /** It did better than the saved run, and the player hasn't said yet which one to keep. */
    case Asks = 'asks';
    /** The player's only entry in the ranking. */
    case Saved = 'saved';
    case NotSaved = 'not_saved';
    /** The engine took it for no brain, although the server had let it in. There is no result, and it costs no try. */
    case CouldNotFly = 'could_not_fly';
    /**
     * Its flight broke off each time, and a harmless brain got through the same cave. There is no result, but it costs a
     * try. Otherwise a brain that breaks off only at a certain wall could look for that wall for nothing.
     */
    case Crashed = 'crashed';
}

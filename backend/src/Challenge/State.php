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
}

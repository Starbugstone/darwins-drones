<?php

namespace App\Challenge;

/** A player has at most one attempt in each of the first two states in a race. */
enum State: string
{
    /** It hasn't flown yet. */
    case Waiting = 'waiting';
    /** It did better than the saved run, and the player hasn't said yet which one to keep. */
    case Asks = 'asks';
    /** The player's only entry in this division. */
    case Saved = 'saved';
    case NotSaved = 'not_saved';
    /** The engine took it for no brain, although the server had let it in. There is no result, and it costs no try. */
    case CouldNotFly = 'could_not_fly';
    /**
     * Its flight broke off each time, and a harmless brain got through the same cave. There is no result, but it costs a
     * try. Otherwise a brain that breaks off only at a certain wall could look for that wall for nothing.
     */
    case Crashed = 'crashed';

    /**
     * What the player may know by now. A result shows only from a full minute on, and that minute was chosen before the
     * flight. Otherwise its time would tell how long the bot flew, and so how far away a wall is.
     *
     * Everything that a player can ask has to go through here. If only the page kept quiet, the player could still find
     * out by sending the next bot, answering a question, or reading the export.
     *
     * @param ?\DateTimeImmutable $shownAt null if an earlier release has stored the result
     */
    public function seen(?\DateTimeImmutable $shownAt, \DateTimeImmutable $now): self
    {
        return $shownAt > $now ? self::Waiting : $this;
    }
}

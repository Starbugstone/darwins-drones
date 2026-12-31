<?php

namespace App\Challenge;

/**
 * How an attempt did against the run that was saved when it flew. The player sees this word.
 *
 * It's decided once, and kept. If it were worked out again for each new saved run, a player could compare all attempts
 * with one another, and learn more about the cave from each.
 */
enum Verdict: string
{
    /** Nothing was saved yet. */
    case First = 'first';
    case Better = 'better';
    case Equal = 'equal';
    case Worse = 'worse';
    /** These three are for two failed flights with the same number of gates. Never say by how much. */
    case Further = 'further';
    case JustAsFar = 'just_as_far';
    case NotAsFar = 'not_as_far';

    public static function of(Result $new, ?Result $saved): self
    {
        if (null === $saved) {
            return self::First;
        }
        $sameGate = null !== $new->reached && null !== $saved->reached && \count($new->gates) === \count($saved->gates);

        return match ($sameGate ? $new->reached <=> $saved->reached : $new->compareTo($saved)) {
            1 => $sameGate ? self::Further : self::Better,
            0 => $sameGate ? self::JustAsFar : self::Equal,
            -1 => $sameGate ? self::NotAsFar : self::Worse,
        };
    }
}

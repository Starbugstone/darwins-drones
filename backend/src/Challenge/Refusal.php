<?php

namespace App\Challenge;

use App\Http\Problem;

/** Why the server doesn't take a brain. None of these costs a try. */
enum Refusal
{
    /** No race is open, or the whole challenge is closed. */
    case Closed;
    /** The player has just deleted it, in another window or on another device. */
    case NoAccount;
    /** Admins can see the cave. ADMIN_CAN_COMPETE lets them in all the same. */
    case Admin;
    /** The game got a new kind of brain after this race began. This one can fly in the next. */
    case OtherBrainKind;
    /** It would fly exactly as before. */
    case SameBrain;
    case StillFlying;
    /** The player first has to say which run to keep. */
    case AnswerFirst;
    case NoTriesLeft;

    public function problem(): Problem
    {
        return match ($this) {
            self::Closed => Problem::NoRace,
            self::NoAccount => Problem::NotSignedIn,
            self::Admin => Problem::AdminsCannotEnter,
            self::OtherBrainKind => Problem::OtherBrainKind,
            self::SameBrain => Problem::SameBot,
            self::StillFlying => Problem::StillFlying,
            self::AnswerFirst => Problem::AnswerFirst,
            self::NoTriesLeft => Problem::NoTriesLeft,
        };
    }
}

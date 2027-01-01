<?php

namespace App\Challenge;

/** How the start of a flight can end without a result. If the host is to blame, there is CantFly instead. */
enum NoFlight
{
    /** The engine doesn't take this brain. */
    case Refused;
    /** It broke off, or it needed too much time or memory. */
    case BrokeOff;
}

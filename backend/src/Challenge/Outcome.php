<?php

namespace App\Challenge;

/** How an official flight ended. */
enum Outcome: string
{
    case Finished = 'finished';
    case Timeout = 'timeout';
    case Destroyed = 'destroyed';
}

<?php

namespace App\Challenge;

/** Only a server-verified card history may qualify for Normal. A raw brain has no history. */
enum Division: string
{
    case Normal = 'normal';
    case Advanced = 'advanced';
}

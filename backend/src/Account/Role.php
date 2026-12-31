<?php

namespace App\Account;

enum Role: string
{
    case Player = 'player';
    case Admin = 'admin';
}

<?php

namespace App\Database;

use Doctrine\DBAL\Exception\DeadlockException;

/**
 * If two changes wait for each other, the database takes one of them back completely and lets the other go on. The one
 * that it took back can simply run again.
 */
final class Deadlock
{
    private const TRIES = 5;

    /**
     * @template T
     *
     * @param \Closure(): T $change one statement, outside a transaction. The database takes back a whole transaction,
     *                              and Doctrine can't go on after that. A visitor then gets "unavailable".
     *
     * @return T
     */
    public static function retry(\Closure $change): mixed
    {
        for ($try = 1; ; ++$try) {
            try {
                return $change();
            } catch (DeadlockException $failure) {
                if (self::TRIES === $try) {
                    throw $failure;
                }
                usleep(random_int(1_000, 20_000));
            }
        }
    }
}

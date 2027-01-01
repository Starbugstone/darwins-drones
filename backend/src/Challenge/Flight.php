<?php

namespace App\Challenge;

/** A flight that has a result. */
final readonly class Flight
{
    /** @param string $recording shows the cave, so it must never get into a log or an answer */
    public function __construct(public Result $result, #[\SensitiveParameter] public string $recording)
    {
    }

    /**
     * @param list<string> $lines as bin/fly.mjs says them
     *
     * @return ?self null if they are no whole flight
     */
    public static function read(#[\SensitiveParameter] array $lines): ?self
    {
        $said = json_decode($lines[0] ?? '', true);
        $recording = base64_decode($lines[1] ?? '', true);
        if (!\is_array($said) || !isset($said['outcome'], $said['hp'], $said['gates']) || !$recording) {
            return null;
        }
        try {
            return new self(new Result(Outcome::from($said['outcome']), $said['hp'], $said['gates'], $said['ms'] ?? null, $said['reached'] ?? null), $recording);
        } catch (\TypeError|\ValueError|\InvalidArgumentException) {
            return null;
        }
    }
}

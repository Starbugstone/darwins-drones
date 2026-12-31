<?php

namespace App;

/** When app:work last ran. The host has to start it, and app:check tells whether it does. */
final class Job
{
    private readonly string $note;

    public function __construct(private readonly Site $site)
    {
        $this->note = "$site->shared/job";
    }

    /** @return bool false if nothing new can be written there, as on a full disk. The limits couldn't count either. */
    public function begins(): bool
    {
        is_dir($this->site->shared) || @mkdir($this->site->shared, 0700, true);
        // On a full disk, the note from before must stay. And each job needs its own file for this, because another one
        // can start at the same moment.
        $new = "$this->note.".bin2hex(random_bytes(4));
        if (false !== @file_put_contents($new, time()) && @rename($new, $this->note)) {
            return true;
        }
        @unlink($new);

        return false;
    }

    public function lastRun(): ?int
    {
        return (int) @file_get_contents($this->note) ?: null;
    }
}

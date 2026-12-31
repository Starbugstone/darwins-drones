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

        return false !== @file_put_contents("$this->note.new", time()) && @rename("$this->note.new", $this->note);
    }

    public function lastRun(): ?int
    {
        return (int) @file_get_contents($this->note) ?: null;
    }
}

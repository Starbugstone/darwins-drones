<?php

namespace App\Http;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Session\Storage\Handler\NativeFileSessionHandler;
use Symfony\Component\HttpFoundation\Session\Storage\Handler\StrictSessionHandler;

/**
 * Symfony's session files, except that a name that someone made up leaves none. PHP creates an empty file for each name
 * that it looks for. So the limit in AccountGuard wouldn't keep one visitor from filling the disk.
 */
final class SessionFiles extends StrictSessionHandler
{
    public function __construct(#[Autowire('%session.save_path%')] private readonly string $folder)
    {
        parent::__construct(new NativeFileSessionHandler($folder));
    }

    public function validateId(#[\SensitiveParameter] string $sessionId): bool
    {
        $file = "$this->folder/sess_$sessionId";
        if (!is_file($file) || !parent::validateId($sessionId)) {
            return false;
        }
        // The parent waits while another request uses the file. If that one has signed out, the file is usually gone by
        // now. But PHP lets go of it just before it deletes it. A request in between can still read the old session. It
        // leaves no file.
        clearstatcache(true, $file);

        return is_file($file);
    }
}

<?php

namespace App\Http;

use Symfony\Component\HttpFoundation\JsonResponse;

/**
 * What the gate lets out. Everything else that PHP would send is thrown away: a forgotten var_dump(), a header, or
 * what is left when a script stops halfway. The visitor then gets this answer, or an empty error 500.
 */
final class Answer extends JsonResponse
{
    private static int $level = 0;
    /** The one answer that may leave. It stays null until the gate sends it. */
    private static ?self $answer = null;

    /** Call this once, before any other code of the server runs. */
    public static function blockAllElse(): void
    {
        self::block();
        // PHP drops every buffer when memory runs out. This runs before any other code that is called at the end.
        register_shutdown_function(static fn () => ob_get_level() < self::$level && self::block());
        // PHP calls this once, right before the first byte leaves. By then, any code may have set a header or a status.
        header_register_callback(static function (): void {
            header_remove();
            self::$answer?->sendHeaders() ?? header('HTTP/1.1 500 Internal Server Error', true, 500);
        });
    }

    public function send(bool $flush = true): static
    {
        // Other code has already sent something, so the visitor has got the empty error.
        if (headers_sent()) {
            return $this;
        }
        self::closeOutputBuffers(self::$level, false);
        ob_clean();
        self::$answer = $this;
        $this->sendContent();
        ob_flush();

        return $this;
    }

    private static function block(): void
    {
        // Without the REMOVABLE flag, no other code can end this buffer and print past it.
        ob_start(
            static fn (string $printed): string => $printed === self::$answer?->getContent() ? $printed : '',
            flags: \PHP_OUTPUT_HANDLER_CLEANABLE | \PHP_OUTPUT_HANDLER_FLUSHABLE,
        );
        self::$level = ob_get_level();
    }
}

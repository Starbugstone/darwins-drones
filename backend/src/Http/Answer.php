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
    /** The text that may leave. It stays null until the gate's answer is sent. */
    private static ?string $text = null;

    /** Call this once, before any other code of the server runs. */
    public static function blockAllElse(): void
    {
        // Without the REMOVABLE flag, no other code can end this buffer and print past it.
        ob_start(
            static fn (string $printed): string => $printed === self::$text ? $printed : '',
            flags: \PHP_OUTPUT_HANDLER_CLEANABLE | \PHP_OUTPUT_HANDLER_FLUSHABLE,
        );
        self::$level = ob_get_level();
        header_register_callback(static function (): void {
            if (null === self::$text) {
                header_remove();
                http_response_code(500);
            }
        });
    }

    public function send(bool $flush = true): static
    {
        self::closeOutputBuffers(self::$level, false);
        ob_clean();
        header_remove();
        self::$text = $this->getContent();
        parent::send(false);
        ob_flush();

        return $this;
    }
}

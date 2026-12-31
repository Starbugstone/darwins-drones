<?php

namespace App\Tests;

use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;

/** Checks that nothing gets past the gate. leaks.php has the forgotten debug lines. */
final class AnswerTest extends TestCase
{
    /** Printing, or leaving, without Response. Only Answer may do that. */
    private const FORBIDDEN = '/\b(?:echo|print|exit|die)\b|->send\(|php:\/\/(?:output|stdout)|(?<!->|::)\b(?:header|headers_send|header_register_callback'
        .'|setcookie|setrawcookie|http_response_code|register_shutdown_function|flush|ob_\w+|fastcgi_finish_request|litespeed_finish_request'
        .'|printf|vprintf|print_r|var_dump|var_export|debug_zval_refcount|debug_print_backtrace|dump|dd|readfile|fpassthru|passthru|system|phpinfo)\(/';

    #[TestWith(['nothing', 200])]
    #[TestWith(['print', 200])]
    #[TestWith(['print into new buffers', 200])]
    #[TestWith(['print at the end', 200])]
    #[TestWith(['print past the buffers', 500])]
    #[TestWith(['print and stop', 500])]
    #[TestWith(['send', 500])]
    #[TestWith(['fail', 500])]
    public function testAForgottenDebugLineNeverReachesTheVisitor(string $leak, int $status): void
    {
        $reply = Reply::to('GET', '/leaks.php?leak='.rawurlencode($leak));
        self::assertSame($status, $reply->status);
        self::assertContains($reply->body, 200 === $status ? ['{"status":"ok"}'] : ['', '{"status":"ok"}']);
        self::assertStringNotContainsString('a1b2', json_encode($reply->headers));
        self::assertArrayNotHasKey('x-cave', $reply->headers);
        self::assertArrayNotHasKey('set-cookie', $reply->headers);
        self::assertArrayNotHasKey('x-powered-by', $reply->headers);
    }

    public function testNoCodePrintsOrLeavesByItself(): void
    {
        $files = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(\dirname(__DIR__).'/src', \FilesystemIterator::SKIP_DOTS));
        $checked = 0;
        foreach ($files as $file) {
            if ('Answer.php' === $file->getFilename()) {
                continue;
            }
            $code = '';
            foreach (\PhpToken::tokenize(file_get_contents($file->getPathname())) as $token) {
                $code .= $token->is([\T_COMMENT, \T_DOC_COMMENT]) ? '' : $token->text;
            }
            self::assertDoesNotMatchRegularExpression(self::FORBIDDEN, $code, $file->getPathname());
            if (!str_contains($file->getPathname(), '/src/Http/')) {
                self::assertDoesNotMatchRegularExpression('/->(?:headers|cookies|server)->(?:get|all|has)|\$_(?:SERVER|COOKIE|GET|POST|REQUEST|FILES)\b/', $code,
                    $file->getPathname().' reads something that the gate has not checked. Only src/Http may.');
            }
            ++$checked;
        }
        self::assertGreaterThan(5, $checked);
    }
}

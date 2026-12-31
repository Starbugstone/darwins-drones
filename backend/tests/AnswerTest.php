<?php

namespace App\Tests;

use App\Http\Problem;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Checks that nothing gets past the gate. leaks.php has the forgotten debug lines. */
final class AnswerTest extends TestCase
{
    /**
     * Printing, or leaving, past the gate. Only Answer may do that.
     * A mailer has a send() too. Narrow that part when the first mail comes, and don't drop it.
     */
    private const FORBIDDEN = '/<\?=|\b(?:echo|print|exit|die)\b|->send\(|php:\/\/(?:output|stdout)|(?<!->|::)\b(?:header|header_register_callback'
        .'|setcookie|setrawcookie|http_response_code|register_shutdown_function|flush|ob_\w+|fastcgi_finish_request|litespeed_finish_request'
        .'|printf|vprintf|print_r|var_dump|var_export|debug_zval_refcount|debug_print_backtrace|dump|dd|readfile|fpassthru|passthru|system|virtual|phpinfo)\(/';
    /** Reading something that the gate has not checked. Only src/Http may do that. */
    private const UNCHECKED = '/->(?:headers|cookies|server)\b|php:\/\/input|\$_(?:SERVER|COOKIE|GET|POST|REQUEST|FILES)\b|\b(?:getallheaders|apache_request_headers|filter_input|filter_input_array)\(/';

    /** @return iterable<string, array{string, string, string, int}> */
    public static function leaks(): iterable
    {
        // PHP inside Apache, and PHP as its own process.
        foreach (['Apache' => 'http://localhost', 'FPM' => 'http://fpm-web'] as $name => $server) {
            $leaks = array_fill_keys(['nothing', 'print', 'print into new buffers', 'print at the end', 'add a header at the end'], 200)
                + array_fill_keys(['print and stop', 'send', 'send and stop', 'redirect and stop', 'fail', 'run out of memory'], 500)
                // Inside Apache, flush() sends the headers at once, so the gate's answer comes too late.
                + ['print past the buffers' => 'FPM' === $name ? 200 : 500];
            foreach ($leaks as $leak => $status) {
                yield "$leak, GET, $name" => [$server, 'GET', $leak, $status];
                yield "$leak, HEAD, $name" => [$server, 'HEAD', $leak, $status];
            }
        }
    }

    #[DataProvider('leaks')]
    public function testAForgottenDebugLineNeverReachesTheVisitor(string $server, string $method, string $leak, int $status): void
    {
        $reply = Reply::to($method, '/leaks.php?leak='.rawurlencode($leak), $server);
        self::assertSame($status, $reply->status);
        // When memory runs out, Symfony may still manage to hand over the gate's plain error.
        self::assertContains($reply->body, match (true) {
            'HEAD' === $method => [''],
            200 === $status => ['{"status":"ok"}'],
            default => ['', json_encode(Problem::ServerError->body())],
        });
        $known = ['cache-control', 'connection', 'content-length', 'content-type', 'date', 'keep-alive', 'referrer-policy', 'server',
            'transfer-encoding', 'x-content-type-options', 'x-frame-options', 'x-release-id', 'x-robots-tag'];
        self::assertSame([], array_diff(array_keys($reply->headers), $known));
    }

    /** Everything else in this folder would be open to visitors, and a second PHP file would go past the gate. */
    public function testThePublicFolderHoldsNothingElse(): void
    {
        $files = [];
        foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(__DIR__.'/../public', \FilesystemIterator::SKIP_DOTS)) as $file) {
            $files[] = $file->getFilename();
        }
        // The image adds a page and a release ID. compose.test.yaml adds the last three.
        self::assertEqualsCanonicalizing(['.htaccess', 'index.php', 'index.html', 'release.txt', 'leaks.php', 'admin-route.php', 'visitor.php'], $files);
    }

    public function testNoCodePrintsOrLeavesByItself(): void
    {
        $source = realpath(__DIR__.'/../src');
        $checked = 0;
        foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($source, \FilesystemIterator::SKIP_DOTS)) as $file) {
            $name = substr($file->getPathname(), \strlen($source));
            $code = '';
            foreach (\PhpToken::tokenize(file_get_contents($file->getPathname())) as $token) {
                self::assertFalse($token->is(\T_INLINE_HTML), "$name prints what is outside its PHP tags.");
                $code .= $token->is([\T_COMMENT, \T_DOC_COMMENT]) ? '' : $token->text;
            }
            // This one goes to the mail server, not to a visitor.
            $code = '/Email/Outbox.php' === $name ? str_replace('$connection->send(', '', $code) : $code;
            if ('/Http/Answer.php' !== $name) {
                self::assertDoesNotMatchRegularExpression(self::FORBIDDEN, $code, $name);
            }
            if (!str_starts_with($name, '/Http/')) {
                self::assertDoesNotMatchRegularExpression(self::UNCHECKED, $code, $name);
            }
            ++$checked;
        }
        self::assertGreaterThan(5, $checked);
    }
}

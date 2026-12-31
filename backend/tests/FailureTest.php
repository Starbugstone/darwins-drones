<?php

namespace App\Tests;

use App\Http\FailureListener;
use App\Http\Problem;
use App\Kernel;
use Doctrine\DBAL\Driver\PDO\Exception as DriverFailure;
use Doctrine\DBAL\Exception\ConnectionException;
use Doctrine\DBAL\Exception\ConnectionLost;
use Doctrine\DBAL\Exception\DeadlockException;
use Doctrine\DBAL\Exception\DriverException;
use Doctrine\DBAL\Exception\LockWaitTimeoutException;
use Doctrine\DBAL\Exception\SyntaxErrorException;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;
use Symfony\Component\HttpKernel\HttpKernelInterface;

final class FailureTest extends TestCase
{
    /** "Unavailable" tells the player to try again later, so only a failure that can pass may say it. */
    #[TestWith([ConnectionException::class, Problem::Unavailable])]
    #[TestWith([ConnectionLost::class, Problem::Unavailable])]
    #[TestWith([DeadlockException::class, Problem::Unavailable])]
    #[TestWith([LockWaitTimeoutException::class, Problem::Unavailable])]
    #[TestWith([DriverException::class, Problem::Unavailable, 1040])]
    #[TestWith([DriverException::class, Problem::Unavailable, 1203])]
    #[TestWith([DriverException::class, Problem::Unavailable, 1226])]
    #[TestWith([DriverException::class, Problem::ServerError, 1030])]
    #[TestWith([SyntaxErrorException::class, Problem::ServerError])]
    public function testADatabaseFailureThatCanPassSaysSo(string $failure, Problem $problem, int $code = 0): void
    {
        $event = new ExceptionEvent(new Kernel('prod', false), new Request(), HttpKernelInterface::MAIN_REQUEST, new $failure(new DriverFailure('a1b2', code: $code), null));
        (new FailureListener())->answer($event);
        self::assertSame($problem->status(), $event->getResponse()->getStatusCode());
        self::assertSame(json_encode($problem->body()), $event->getResponse()->getContent());
    }

    /** Anyone can send these as often as they like, so they must not fill the log. */
    #[TestWith(['GET', '/api/missing', 404])]
    #[TestWith(['GET', '/api/health/', 404])]
    #[TestWith(['POST', '/api/health', 405])]
    #[TestWith(['GET', '/api/health?time=26.1', 400])]
    #[TestWith(['GET', '/api/health', 400, 'no;host'])]
    public function testWhatAVisitorCausesStaysOutOfTheLog(string $method, string $address, int $status, string $host = 'localhost'): void
    {
        $log = tempnam(sys_get_temp_dir(), 'log');
        $before = ini_set('error_log', $log);
        try {
            $answer = (new Kernel('prod', false))->handle(Request::create($address, $method, server: ['HTTP_HOST' => $host]));
        } finally {
            ini_set('error_log', $before);
        }
        self::assertSame([$status, ''], [$answer->getStatusCode(), file_get_contents($log)]);
        unlink($log);
    }
}

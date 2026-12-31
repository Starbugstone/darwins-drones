<?php

namespace App\Http;

use App\Database\WrongDatabase;
use Doctrine\DBAL\Exception\ConnectionException;
use Doctrine\DBAL\Exception\DriverException;
use Doctrine\DBAL\Exception\RetryableException;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

/** Turns every failure into one of the known errors. Details stay in the server's own log. */
final class FailureListener
{
    /** Of the whole database, or of this user. Doctrine has no name of its own for these. */
    private const TOO_MANY_CONNECTIONS = [1040, 1203, 1226];

    /** Runs after Symfony has logged the failure (0) and before it would describe it (-128). */
    #[AsEventListener(priority: -10)]
    public function answer(ExceptionEvent $event): void
    {
        $failure = $event->getThrowable();
        $problem = match (true) {
            $failure instanceof ApiProblem => $failure->problem,
            $failure instanceof WrongDatabase,
            $failure instanceof ConnectionException,
            $failure instanceof DriverException && \in_array($failure->getCode(), self::TOO_MANY_CONNECTIONS, true),
            $failure instanceof RetryableException => Problem::Unavailable,
            $failure instanceof HttpExceptionInterface => match ($failure->getStatusCode()) {
                404 => Problem::NotFound,
                405 => Problem::MethodNotAllowed,
                default => $failure->getStatusCode() < 500 ? Problem::InvalidRequest : Problem::ServerError,
            },
            default => Problem::ServerError,
        };
        $request = $event->getRequest()->attributes;
        if (Problem::Unavailable === $problem && 'api_sign_out' !== $request->get('_route')) {
            // Without this mark, Symfony's ContextListener leaves the session as it is. Otherwise it takes out the player
            // whom it couldn't read, and so everyone who came at that moment would be signed out. Only whoever signs out
            // wants that, perhaps because someone else uses the computer next.
            $request->remove('_security_firewall_run');
        }
        $wait = $failure instanceof ApiProblem ? $failure->retryAfter : null;
        $event->setResponse(new JsonResponse($problem->body(), $problem->status(), null === $wait ? [] : ['Retry-After' => $wait]));
    }
}

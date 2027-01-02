<?php

namespace App\Http;

use App\Entity\Player;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\PasswordHasher\Hasher\PasswordHasherFactoryInterface;
use Symfony\Component\Security\Core\Exception\AccessDeniedException;
use Symfony\Component\Security\Core\Exception\AuthenticationException;
use Symfony\Component\Security\Core\Exception\TooManyLoginAttemptsAuthenticationException;
use Symfony\Component\Security\Core\Exception\UserNotFoundException;
use Symfony\Component\Security\Http\Authentication\AuthenticationFailureHandlerInterface;
use Symfony\Component\Security\Http\Authorization\AccessDeniedHandlerInterface;
use Symfony\Component\Security\Http\EntryPoint\AuthenticationEntryPointInterface;
use Symfony\Component\Security\Http\Event\LoginSuccessEvent;
use Symfony\Component\Security\Http\Event\LogoutEvent;

final class JsonAuthentication implements AccessDeniedHandlerInterface, AuthenticationEntryPointInterface, AuthenticationFailureHandlerInterface
{
    public function __construct(
        private readonly SessionView $session,
        private readonly PasswordHasherFactoryInterface $hashers,
    ) {
    }

    public function onAuthenticationFailure(Request $request, AuthenticationException $exception): Response
    {
        if ($exception->getPrevious() instanceof UserNotFoundException) {
            // Checking a password takes a while. Take as long for an address that has none.
            $this->hashers->getPasswordHasher(Player::class)->hash($request->toArray()['password']);
        }
        if ($exception instanceof TooManyLoginAttemptsAuthenticationException) {
            throw new ApiProblem(Problem::TooManyAttempts, max(1, 60 * $exception->getMessageData()['%count%']));
        }

        return new JsonResponse(Problem::InvalidCredentials->body(), Problem::InvalidCredentials->status());
    }

    /** Nobody is signed in. */
    public function start(Request $request, ?AuthenticationException $authException = null): Response
    {
        return self::notFound();
    }

    /** The player who is signed in lacks the role. */
    public function handle(Request $request, AccessDeniedException $accessDeniedException): Response
    {
        return self::notFound();
    }

    /** Symfony replaces the session and its tokens at priority 0. Read the new token after that. */
    #[AsEventListener(priority: -10)]
    public function onSignIn(LoginSuccessEvent $event): void
    {
        $player = $event->getUser();
        \assert($player instanceof Player);
        $request = $event->getRequest();
        $session = $request->getSession();
        $session->remove('rememberUntil');
        $until = $request->attributes->get('_remember_until');
        if (\in_array($request->attributes->get('_route'), ['api_sign_in', 'api_confirm'], true)
            && true === ($request->toArray()['remember'] ?? false)) {
            $until = time() + 30 * 86400;
        }
        if (null !== $until) {
            $session->set('rememberUntil', $until);
            $request->attributes->set('_remember_until', $until);
        }
        $event->setResponse($this->session->response($player));
    }

    #[AsEventListener(priority: -10)]
    public function onSignOut(LogoutEvent $event): void
    {
        $event->setResponse($this->session->response(null));
    }

    /** Only admin routes need a role. Everybody else gets the answer of an address that doesn't exist. */
    private static function notFound(): Response
    {
        return new JsonResponse(Problem::NotFound->body(), Problem::NotFound->status());
    }
}

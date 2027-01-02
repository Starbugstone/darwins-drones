<?php

namespace App\Http;

use App\Settings;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\DependencyInjection\Attribute\Target;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\KernelEvents;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;

/** Decides whether the server may answer at all, and who may use accounts. */
final class AccountGuard
{
    public function __construct(
        private readonly Settings $settings,
        private readonly SessionView $session,
        private readonly LoggerInterface $logger,
        private readonly Limits $limits,
        #[Target('new_session_visitor')] private readonly RateLimiterFactoryInterface $newSessions,
        #[Autowire('%app.session_lifetime%')] private readonly int $sessionLifetime,
    ) {
    }

    /** Runs before routing (32), so a server with accounts turned off doesn't even say which addresses exist. */
    #[AsEventListener(KernelEvents::REQUEST, priority: 40)]
    public function requireReadyServer(RequestEvent $event): void
    {
        // The health check fails as well, so the deploy controller never keeps a release without a secret.
        if ($faults = $this->settings->faults()) {
            $this->logger->critical('The server stays closed. Fix these settings in .env.local: {faults}', ['faults' => implode(' ', $faults)]);
            throw new ApiProblem(Problem::Unavailable);
        }
        if (!$this->settings->accountsEnabled && '/api/health' !== $event->getRequest()->getPathInfo()) {
            throw new ApiProblem(Problem::AccountsDisabled);
        }
    }

    /**
     * Runs after the gate (30) and before the firewall (8), so it covers signing in and out too.
     * Reads need the token as well: it changes with the player, so an old tab can't mix two accounts.
     *
     * The owner's other sites share the main domain, so browsers count them as the same site. The
     * strict cookie doesn't stop them. This does. It also refuses a link on another site: the browser
     * would send no cookie with it, and then replace the player's session with the new, empty one.
     */
    #[AsEventListener(KernelEvents::REQUEST, priority: 20)]
    public function requireOwnPage(RequestEvent $event): void
    {
        $request = $event->getRequest();
        // A host may hand over HTTPS requests as HTTP. The other way round, somebody has changed the page.
        $own = ['https://'.$request->getHttpHost(), $request->getSchemeAndHttpHost()];
        if (!\in_array($request->headers->get('Origin', $own[0]), $own, true)
            || !\in_array($request->headers->get('Sec-Fetch-Site', 'none'), ['none', 'same-origin'], true)) {
            throw new ApiProblem(Problem::InvalidCsrf);
        }
        $route = $request->attributes->get('_route');
        if ('api_health' === $route) {
            return; // It must not store a session, even for someone who sends a made-up cookie.
        }
        if ($request->hasPreviousSession()) {
            $session = $request->getSession();
            $session->start();
            $expires = $session->get('rememberUntil') ?? $session->getMetadataBag()->getLastUsed() + $this->sessionLifetime;
            if (time() >= $expires) {
                $session->invalidate();
            }
        }
        if ('api_session' === $route) {
            // Only this route starts a session, and each one is a file. A cookie that we don't know starts one too.
            if (!$request->hasPreviousSession() || [] === $request->getSession()->all()) {
                $this->limits->refuseTooMany($this->newSessions, Visitor::of($request));
            }
        } elseif (!$this->session->accepts($request->headers->get('X-CSRF-Token'))) {
            throw new ApiProblem(Problem::InvalidCsrf);
        }
    }
}

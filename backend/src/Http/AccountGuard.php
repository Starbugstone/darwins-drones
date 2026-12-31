<?php

namespace App\Http;

use App\Settings;
use Psr\Log\LoggerInterface;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\KernelEvents;

/** Decides whether the server may answer at all, and who may use accounts. */
final class AccountGuard
{
    public function __construct(
        private readonly Settings $settings,
        private readonly SessionView $session,
        private readonly LoggerInterface $logger,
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
     * strict cookie doesn't stop them. This does.
     */
    #[AsEventListener(KernelEvents::REQUEST, priority: 20)]
    public function requireOwnPage(RequestEvent $event): void
    {
        $request = $event->getRequest();
        $origin = $request->headers->get('Origin');
        if (null !== $origin && preg_replace('~^https?://~', '', $origin) !== $request->getHttpHost()) {
            throw new ApiProblem(Problem::InvalidCsrf);
        }
        if (!\in_array($request->attributes->get('_route'), ['api_health', 'api_session'], true)
            && !$this->session->accepts($request->headers->get('X-CSRF-Token'))) {
            throw new ApiProblem(Problem::InvalidCsrf);
        }
    }
}

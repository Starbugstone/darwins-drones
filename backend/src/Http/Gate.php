<?php

namespace App\Http;

use Psr\Log\LoggerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\RedirectController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\KernelEvents;

/** The only way in and out of the server. It passes the fields that PlayerFields lists, and nothing else. */
final class Gate
{
    private const MAX_BODY = 16_384;
    /** A race brain has 36 KB as text. A training save travels in parts of 512 KiB as text. */
    private const LARGER_BODY = ['api_send_bot' => 40_960, 'api_upload_chunk' => 525_312];
    private const UNCHECKED = '_unchecked_answer';
    /** The one cookie that may leave. config/packages/framework.yaml names it. */
    private const SESSION_COOKIE = '__Host-dd_session';

    public function __construct(
        private readonly LoggerInterface $logger,
        #[Autowire('%kernel.project_dir%/public/release.txt')] private readonly string $releaseFile,
    ) {
    }

    /** Runs right after routing (32), before any other code reads the request. */
    #[AsEventListener(KernelEvents::REQUEST, priority: 30)]
    public function accept(RequestEvent $event): void
    {
        $request = $event->getRequest();
        // For an address with a slash too many, Symfony answers with a redirect, and none may leave.
        if (str_starts_with($request->attributes->getString('_controller'), RedirectController::class)) {
            throw new ApiProblem(Problem::NotFound);
        }

        // An address holds plain text only. A set of fields in it, such as ?user[id]=1, never fits.
        $query = $request->query->all();
        $most = self::LARGER_BODY[$request->attributes->get('_route')] ?? self::MAX_BODY;
        $text = stream_get_contents($request->getContent(true), $most + 1);
        [$fields, $unread] = $request->isMethodSafe() ? [(object) $query, '' !== $text] : [self::json($request, $text, $most), [] !== $query];
        $allowed = PlayerFields::ACCEPTED[$request->attributes->get('_route')] ?? [];
        $path = (object) $request->attributes->get('_route_params', []);
        if ($unread || null !== Fields::misfit($path, $allowed) || null !== Fields::misfit($fields, $allowed)) {
            throw new ApiProblem(Problem::UnexpectedInput);
        }

        if (!$request->isMethodSafe()) {
            // Another JSON reader could see something else in the original, for example in a field that is there twice.
            $request->initialize([], [], $request->attributes->all(), $request->cookies->all(), [], $request->server->all(), json_encode($fields, \JSON_THROW_ON_ERROR));
        }
    }

    /** Symfony empties the answer to a HEAD request (0). This keeps it, so that it's checked like any other. */
    #[AsEventListener(KernelEvents::RESPONSE, priority: 1)]
    public function keep(ResponseEvent $event): void
    {
        $event->getRequest()->attributes->set(self::UNCHECKED, $event->getResponse()->getContent());
    }

    /**
     * Runs after every other listener, so none can add to the answer. It builds a new answer from
     * the parts that may leave, instead of taking parts out of the old one.
     */
    #[AsEventListener(KernelEvents::RESPONSE, priority: -2048)]
    public function send(ResponseEvent $event): void
    {
        $request = $event->getRequest();
        $response = $event->getResponse();
        $status = $response->getStatusCode();
        $route = $request->attributes->get('_route');
        $body = json_decode((string) ($request->isMethod('HEAD') ? $request->attributes->get(self::UNCHECKED) : $response->getContent()));
        $fault = match (true) {
            !$body instanceof \stdClass => 'it is not a JSON object',
            $status >= 400 => Problem::describes($status, $body) ? null : 'it is not a known error',
            !$response->isSuccessful() || !isset(PlayerFields::SENT[$route]) => 'nothing is listed for it',
            default => Fields::misfit($body, PlayerFields::SENT[$route]),
        };
        if (null !== $fault) {
            // Name the field, never its value.
            $this->logger->critical('Kept back the answer of {route}: {fault}.', ['route' => $route ?? 'no route', 'fault' => $fault]);
            $status = Problem::ServerError->status();
            $body = Problem::ServerError->body();
        }

        $answer = new Answer($body, $status, ['Cache-Control' => 'no-store, private']);
        $answer->prepare($request); // Sets the protocol version, and removes the body for HEAD.
        $release = is_file($this->releaseFile) ? trim(file_get_contents($this->releaseFile)) : '';
        if (preg_match('/^[a-f0-9]{40}-[0-9]{14}-[a-f0-9]{8}$/D', $release)) {
            $answer->headers->set('X-Release-Id', $release);
        }
        $wait = $response->headers->get('Retry-After', '');
        if (Problem::TooManyAttempts->status() === $status && preg_match('/^[0-9]{1,5}$/D', $wait)) {
            $answer->headers->set('Retry-After', $wait);
        }
        foreach ($response->headers->getCookies() as $cookie) {
            if (self::SESSION_COOKIE === $cookie->getName()) {
                // Only a successful login can extend the newly rotated session cookie.
                $until = $request->attributes->get('_remember_until');
                $answer->headers->setCookie($until && 200 === $status ? $cookie->withExpires($until) : $cookie);
            }
        }
        $event->setResponse($answer);
    }

    private static function json(Request $request, string $text, int $most): \stdClass
    {
        // A form in another site's page can't send this type, not even without a body.
        $readable = 'json' === $request->getContentTypeFormat() && \strlen($text) <= $most;
        $fields = $readable ? json_decode('' === $text ? '{}' : $text) : null;

        return $fields instanceof \stdClass ? $fields : throw new ApiProblem(Problem::InvalidRequest);
    }
}

<?php

namespace App\Http;

use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\RequestEvent;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\KernelEvents;

/** The only way in and out of the server. It passes the fields that Fields lists, and nothing else. */
final class Gate
{
    private const MAX_BODY = 16_384;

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
        $query = $request->query->all();
        $body = self::body($request);
        [$sent, $empty] = $request->isMethodSafe() ? [$query, $body] : [$body, $query];
        if ($empty || null !== self::misfit($sent, Fields::ACCEPTED[$request->attributes->get('_route')] ?? [])) {
            throw new ApiProblem(Problem::UnexpectedInput);
        }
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
        $body = json_decode((string) $response->getContent(), true);
        $fault = match (true) {
            $request->isMethod('HEAD') => null, // Symfony has already removed the body.
            !\is_array($body) => 'it is not a JSON object',
            $status >= 400 => Problem::describes($status, $body) ? null : 'it is not a known error',
            !$response->isSuccessful() || !isset(Fields::SENT[$route]) => 'nothing is listed for it',
            default => self::misfit($body, Fields::SENT[$route]),
        };
        if (null !== $fault) {
            // Name the field, never its value.
            $this->logger->critical('Kept back the answer of {route}: {fault}.', ['route' => $route ?? 'no route', 'fault' => $fault]);
            $status = Problem::ServerError->status();
            $body = Problem::ServerError->body();
        }

        $answer = new JsonResponse($body, $status, ['Cache-Control' => 'no-store, private']);
        $answer->prepare($request); // Sets the protocol version, and removes the body for HEAD.
        $release = is_file($this->releaseFile) ? trim(file_get_contents($this->releaseFile)) : '';
        if (preg_match('/^[a-f0-9]{40}-\d{14}-[a-f0-9]{8}$/D', $release)) {
            $answer->headers->set('X-Release-Id', $release);
        }
        $event->setResponse($answer);
    }

    /** @return array<mixed> */
    private static function body(Request $request): array
    {
        // A form in another site's page can send these two, but not JSON.
        if ($request->request->count() || $request->files->count()) {
            throw new ApiProblem(Problem::InvalidRequest);
        }
        $text = stream_get_contents($request->getContent(true), self::MAX_BODY + 1);
        if ('' === $text) {
            return [];
        }
        $body = 'json' === $request->getContentTypeFormat() && \strlen($text) <= self::MAX_BODY ? json_decode($text, true) : null;

        return \is_array($body) ? $body : throw new ApiProblem(Problem::InvalidRequest);
    }

    /**
     * What doesn't fit the list, or null. A missing field gives nothing away, so it fits.
     *
     * @param string|array<string, mixed> $allowed
     */
    private static function misfit(mixed $value, string|array $allowed, string $name = 'the body'): ?string
    {
        if (\is_string($allowed)) {
            return \is_string($value) && preg_match('~^(?:'.$allowed.')$~D', $value) ? null : "$name has an unlisted value";
        }
        if (!\is_array($value)) {
            return "$name is not a list of fields";
        }
        foreach ($value as $key => $part) {
            // A name can carry a value too, so an unknown one isn't repeated.
            $fault = isset($allowed[$key]) ? self::misfit($part, $allowed[$key], $key) : "$name has an unlisted field";
            if (null !== $fault) {
                return $fault;
            }
        }

        return null;
    }
}

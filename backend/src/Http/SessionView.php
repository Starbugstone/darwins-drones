<?php

namespace App\Http;

use App\Entity\Player;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Security\Csrf\CsrfToken;
use Symfony\Component\Security\Csrf\CsrfTokenManagerInterface;

/** Who is signed in, and the token that every further request must send. */
final class SessionView
{
    private const TOKEN_ID = 'api';

    public function __construct(private readonly CsrfTokenManagerInterface $tokens)
    {
    }

    public function accepts(?string $token): bool
    {
        return null !== $token && $this->tokens->isTokenValid(new CsrfToken(self::TOKEN_ID, $token));
    }

    public function response(?Player $player): JsonResponse
    {
        return new JsonResponse([
            'user' => $player ? ['id' => $player->getId()->toRfc4122(), 'email' => $player->getUserIdentifier()] : null,
            'csrfToken' => $this->tokens->getToken(self::TOKEN_ID)->getValue(),
        ]);
    }
}

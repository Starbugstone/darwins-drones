<?php

namespace App\Controller;

use App\Challenge\View;
use App\Entity\Player;
use App\Http\ApiProblem;
use App\Http\Problem;
use App\Settings;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/** The monthly challenge, for players who are signed in. No request can say how a bot flew. */
final class ChallengeController
{
    public function __construct(private readonly Settings $settings, private readonly View $view)
    {
    }

    #[Route('/api/challenge', 'api_challenge', methods: 'GET')]
    public function look(#[CurrentUser] ?Player $player): Response
    {
        return new JsonResponse($this->view->of($this->entrant($player)));
    }

    private function entrant(?Player $player): Player
    {
        $player ?? throw new ApiProblem(Problem::NotSignedIn);

        return $this->settings->challengeEnabled ? $player : throw new ApiProblem(Problem::ChallengeClosed);
    }
}

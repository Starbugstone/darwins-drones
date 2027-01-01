<?php

namespace App\Controller;

use App\Challenge\Attempts;
use App\Challenge\Refusal;
use App\Challenge\View;
use App\Entity\Player;
use App\Http\ApiProblem;
use App\Http\Limits;
use App\Http\Problem;
use App\Settings;
use Symfony\Component\DependencyInjection\Attribute\Target;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;
use Symfony\Component\Uid\Uuid;

/** The monthly challenge, for players who are signed in. No request can say how a bot flew. Each answer is the whole view. */
final class ChallengeController
{
    public function __construct(
        private readonly Settings $settings,
        private readonly View $view,
        private readonly Attempts $attempts,
        private readonly Limits $limits,
        #[Target('challenge_player')] private readonly RateLimiterFactoryInterface $changes,
        #[Target('challenge_look')] private readonly RateLimiterFactoryInterface $looks,
    ) {
    }

    #[Route('/api/challenge', 'api_challenge', methods: 'GET')]
    public function look(#[CurrentUser] ?Player $player): Response
    {
        $player = $this->entrant($player);
        $this->limits->refuseTooMany($this->looks, $player->getId()->toRfc4122());

        return $this->view($player);
    }

    #[Route('/api/challenge/attempts', 'api_send_bot', methods: 'POST')]
    public function send(Request $request, #[CurrentUser] ?Player $player): Response
    {
        [$player, $input] = $this->change($request, $player, 'brain', 'brainKind', 'drone');
        // Only the engine knows what a brain looks like inside. So the rule about that exists once.
        $brain = base64_decode($input['brain'], true) ?: throw new ApiProblem(Problem::InvalidRequest);
        $sent = $this->attempts->enter($player, $input['brainKind'], $brain, $input['drone']);

        return $sent instanceof Refusal ? throw new ApiProblem($sent->problem()) : $this->view($player);
    }

    /** One error for everything, so nobody learns anything about the attempt of someone else. */
    #[Route('/api/challenge/choice', 'api_choose_run', methods: 'POST')]
    public function choose(Request $request, #[CurrentUser] ?Player $player): Response
    {
        [$player, $input] = $this->change($request, $player, 'attempt', 'keep');
        if (!$this->attempts->answer($player, Uuid::fromString($input['attempt']), 'new' === $input['keep'])) {
            throw new ApiProblem(Problem::NothingToChoose);
        }

        return $this->view($player);
    }

    /** @return array{Player, array<string, string>} */
    private function change(Request $request, ?Player $player, string ...$fields): array
    {
        $player = $this->entrant($player);
        $this->limits->refuseTooMany($this->changes, $player->getId()->toRfc4122());
        $input = $request->toArray();

        // The gate lets a missing field through, or one that is null.
        return [$player, array_diff($fields, array_keys(array_filter($input, is_string(...)))) ? throw new ApiProblem(Problem::InvalidRequest) : $input];
    }

    private function view(Player $player): Response
    {
        return new JsonResponse($this->view->of($player));
    }

    private function entrant(?Player $player): Player
    {
        $player ?? throw new ApiProblem(Problem::NotSignedIn);

        return $this->settings->challengeEnabled ? $player : throw new ApiProblem(Problem::ChallengeClosed);
    }
}

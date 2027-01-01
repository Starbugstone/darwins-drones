<?php

namespace App\Controller;

use App\Account\Garage;
use App\Entity\Player;
use App\Http\ApiProblem;
use App\Http\Limits;
use App\Http\PlayerFields;
use App\Http\Problem;
use Symfony\Component\DependencyInjection\Attribute\Target;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/** The player always comes from the session. A revision or an upload ID alone grants no access. */
final class GarageController
{
    public function __construct(
        private readonly Garage $garage,
        private readonly Limits $limits,
        #[Target('garage_player')] private readonly RateLimiterFactoryInterface $requests,
    ) {
    }

    #[Route('/api/garage', 'api_garage', methods: 'GET')]
    public function look(#[CurrentUser] ?Player $player): JsonResponse
    {
        return new JsonResponse($this->garage->view($this->owner($player)));
    }

    #[Route('/api/profile', 'api_profile', methods: 'PUT')]
    #[Route('/api/profile', 'api_clear_profile', methods: 'DELETE')]
    public function profile(Request $request, #[CurrentUser] ?Player $player): JsonResponse
    {
        [$player, $input] = $this->input($request, $player);
        $this->garage->profile($player, $input['previous'], $input['nickname'] ?? null);

        return new JsonResponse($this->garage->view($player));
    }

    #[Route('/api/garage/upload', 'api_begin_upload', methods: 'POST')]
    public function begin(Request $request, #[CurrentUser] ?Player $player): JsonResponse
    {
        [$player, $input] = $this->input($request, $player);
        $upload = $this->garage->begin($player, $input['slot'], $input['revision'], $input['name'], $input['size'], $input['sha256']);

        return new JsonResponse(['upload' => $upload]);
    }

    #[Route('/api/garage/upload', 'api_upload_chunk', methods: 'PUT')]
    public function receive(Request $request, #[CurrentUser] ?Player $player): JsonResponse
    {
        [$player, $input] = $this->input($request, $player);
        $this->garage->receive($player, $input['upload'], $input['index'], $input['data']);

        return new JsonResponse(['status' => 'received']);
    }

    #[Route('/api/garage/commit', 'api_commit_upload', methods: 'POST')]
    public function commit(Request $request, #[CurrentUser] ?Player $player): JsonResponse
    {
        [$player, $input] = $this->input($request, $player);
        $this->garage->commit($player, $input['upload']);

        return new JsonResponse($this->garage->view($player));
    }

    #[Route('/api/garage/chunk', 'api_download_chunk', methods: 'GET')]
    public function download(Request $request, #[CurrentUser] ?Player $player): JsonResponse
    {
        [$player, $input] = $this->input($request, $player);

        return new JsonResponse(['data' => $this->garage->chunk($player, $input['revision'], (int) $input['index'])]);
    }

    #[Route('/api/garage', 'api_release_bot', methods: 'DELETE')]
    public function release(Request $request, #[CurrentUser] ?Player $player): JsonResponse
    {
        [$player, $input] = $this->input($request, $player);
        $this->garage->release($player, $input['slot'], $input['revision']);

        return new JsonResponse($this->garage->view($player));
    }

    private function owner(?Player $player): Player
    {
        $player ?? throw new ApiProblem(Problem::NotSignedIn);
        $this->limits->refuseTooMany($this->requests, $player->getId()->toRfc4122());

        return $player;
    }

    /** The gate checks types and patterns. Here every field is required, including the previous revision on a deletion. */
    private function input(Request $request, ?Player $player): array
    {
        $player = $this->owner($player);
        $input = $request->isMethodSafe() ? $request->query->all() : $request->toArray();
        foreach (PlayerFields::ACCEPTED[$request->attributes->get('_route')] as $field => $_) {
            if (!isset($input[$field])) {
                throw new ApiProblem(Problem::InvalidRequest);
            }
        }

        return [$player, $input];
    }
}

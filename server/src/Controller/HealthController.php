<?php

namespace App\Controller;

use App\Http\ProxyFinder;
use Doctrine\DBAL\Connection;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final class HealthController
{
    /** The deploy controller keeps a server release only if this answers ok with that release's ID. */
    #[Route('/api/health', 'api_health', methods: 'GET')]
    public function __invoke(Request $request, Connection $database, ProxyFinder $finder): Response
    {
        $database->executeQuery('SELECT 1');
        $finder->note($request);

        return new JsonResponse(['status' => 'ok']);
    }
}

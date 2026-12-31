<?php

namespace App\Controller;

use Doctrine\DBAL\Connection;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final class HealthController
{
    /** The deploy controller keeps a server release only if this answers ok with that release's ID. */
    #[Route('/api/health', 'api_health', methods: 'GET')]
    public function __invoke(Connection $database): Response
    {
        $database->executeQuery('SELECT 1');

        return new JsonResponse(['status' => 'ok']);
    }
}

<?php

/*
 * The server with an admin route, which it doesn't have yet. bin/local test serves this file beside index.php, and
 * only there. The route itself is the health check, so whoever reaches it gets no answer that the gate lets out.
 */

use App\Controller\HealthController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\HttpKernelInterface;
use Symfony\Component\Routing\Loader\ClosureLoader;
use Symfony\Component\Routing\Route;
use Symfony\Component\Routing\RouteCollection;
use Symfony\Component\Routing\Router;

$start = require __DIR__.'/index.php';

return static fn (array $context) => new class($start($context)) implements HttpKernelInterface {
    public function __construct(private readonly HttpKernelInterface $server)
    {
    }

    public function handle(Request $request, int $type = self::MAIN_REQUEST, bool $catch = true): Response
    {
        $routes = new RouteCollection();
        $routes->add('api_admin_test', new Route('/api/admin/test', ['_controller' => HealthController::class]));
        $this->server->boot();
        $this->server->getContainer()->set('router', new Router(new ClosureLoader(), static fn () => $routes));
        $visit = Request::create('/api/admin/test', cookies: $request->cookies->all());
        $visit->headers->set('X-CSRF-Token', $request->headers->get('X-CSRF-Token'));

        return $this->server->handle($visit, $type, $catch);
    }
};

<?php

declare(strict_types=1);

use App\Controllers\HealthController;
use App\Controllers\HomeController;
use App\Core\Request;
use App\Core\Router;

return static function (Router $router): void {
    $home = new HomeController();
    $health = new HealthController();

    $router->get('/', static function (Request $request, array $params) use ($home) {
        return $home->index();
    });

    $router->get('/health', static function (Request $request, array $params) use ($health) {
        return $health->status();
    });
};

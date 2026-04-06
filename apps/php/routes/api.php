<?php

declare(strict_types=1);

use App\Controllers\InventoryController;
use App\Controllers\ReportController;
use App\Controllers\UserController;
use App\Core\Request;
use App\Core\Router;

return static function (Router $router): void {
    $users = new UserController();
    $items = new InventoryController();
    $reports = new ReportController();

    $router->get('/api/v1/users', static function (Request $request, array $params) use ($users) {
        return $users->index();
    });

    $router->get('/api/v1/users/{id}', static function (Request $request, array $params) use ($users) {
        return $users->show($params);
    });

    $router->get('/api/v1/items', static function (Request $request, array $params) use ($items) {
        return $items->index();
    });

    $router->get('/api/v1/items/{id}', static function (Request $request, array $params) use ($items) {
        return $items->show($params);
    });

    $router->get('/api/v1/reports/summary', static function (Request $request, array $params) use ($reports) {
        return $reports->summary();
    });
};

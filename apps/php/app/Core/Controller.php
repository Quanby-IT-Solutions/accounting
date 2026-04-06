<?php

declare(strict_types=1);

namespace App\Core;

abstract class Controller
{
    protected function json(array $data, int $status = 200): Response
    {
        return Response::json($data, $status);
    }

    protected function view(string $view, array $data = []): Response
    {
        $viewPath = BASE_PATH . '/app/Views/' . $view . '.php';

        if (!file_exists($viewPath)) {
            return Response::html('<h1>View not found</h1>', 500);
        }

        extract($data, EXTR_SKIP);

        ob_start();
        require $viewPath;
        $content = ob_get_clean() ?: '';

        return Response::html($content);
    }
}

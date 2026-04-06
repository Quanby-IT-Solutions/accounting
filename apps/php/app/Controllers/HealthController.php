<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;

final class HealthController extends Controller
{
    public function status(): \App\Core\Response
    {
        return $this->json([
            'ok' => true,
            'service' => 'php-mvc-demo',
            'timestamp' => gmdate('c'),
        ]);
    }
}

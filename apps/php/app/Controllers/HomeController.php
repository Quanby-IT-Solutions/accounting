<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;

final class HomeController extends Controller
{
    public function index(): \App\Core\Response
    {
        return $this->view('home', [
            'title' => 'PHP MVC Demo API',
        ]);
    }
}

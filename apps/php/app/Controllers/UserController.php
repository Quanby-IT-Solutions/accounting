<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Models\User;

final class UserController extends Controller
{
    public function index(): \App\Core\Response
    {
        return $this->json([
            'ok' => true,
            'data' => User::all(),
        ]);
    }

    /** @param array<string,string> $params */
    public function show(array $params): \App\Core\Response
    {
        $id = (int) ($params['id'] ?? 0);
        $user = User::find($id);

        if ($user === null) {
            return $this->json([
                'ok' => false,
                'message' => 'User not found',
            ], 404);
        }

        return $this->json([
            'ok' => true,
            'data' => $user,
        ]);
    }
}

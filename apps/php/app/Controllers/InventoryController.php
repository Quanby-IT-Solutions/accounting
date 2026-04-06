<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Models\InventoryItem;

final class InventoryController extends Controller
{
    public function index(): \App\Core\Response
    {
        return $this->json([
            'ok' => true,
            'data' => InventoryItem::all(),
        ]);
    }

    /** @param array<string,string> $params */
    public function show(array $params): \App\Core\Response
    {
        $id = (int) ($params['id'] ?? 0);
        $item = InventoryItem::find($id);

        if ($item === null) {
            return $this->json([
                'ok' => false,
                'message' => 'Item not found',
            ], 404);
        }

        return $this->json([
            'ok' => true,
            'data' => $item,
        ]);
    }
}

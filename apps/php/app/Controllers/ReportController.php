<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Controller;
use App\Models\InventoryItem;
use App\Models\User;

final class ReportController extends Controller
{
    public function summary(): \App\Core\Response
    {
        $items = InventoryItem::all();
        $users = User::all();

        $totalStockValue = 0.0;
        foreach ($items as $item) {
            $totalStockValue += ((float) $item['unit_cost']) * ((int) $item['available_qty']);
        }

        return $this->json([
            'ok' => true,
            'data' => [
                'users_total' => count($users),
                'inventory_items_total' => count($items),
                'total_stock_value' => round($totalStockValue, 2),
                'generated_at' => date('c'),
            ],
        ]);
    }
}

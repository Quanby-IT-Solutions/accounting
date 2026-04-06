<?php

declare(strict_types=1);

namespace App\Models;

final class InventoryItem
{
    /** @return array<int, array{id:int,stock_no:string,description:string,category:string,available_qty:int,unit_cost:float}> */
    public static function all(): array
    {
        return [
            ['id' => 1, 'stock_no' => 'GAM-STK-0001', 'description' => 'Bond Paper, A4, 80gsm', 'category' => 'Supplies', 'available_qty' => 150, 'unit_cost' => 280.00],
            ['id' => 2, 'stock_no' => 'GAM-STK-0002', 'description' => 'Printer Ink Cartridge, HP 680 Black', 'category' => 'Supplies', 'available_qty' => 30, 'unit_cost' => 850.00],
            ['id' => 3, 'stock_no' => 'GAM-STK-0004', 'description' => 'Laptop Computer, HP ProBook 450 G9', 'category' => 'Semi-Expendable', 'available_qty' => 3, 'unit_cost' => 58000.00],
            ['id' => 4, 'stock_no' => 'GAM-STK-0005', 'description' => 'Office Chair, Ergonomic Mesh, Black', 'category' => 'PPE', 'available_qty' => 3, 'unit_cost' => 8500.00],
        ];
    }

    public static function find(int $id): ?array
    {
        foreach (self::all() as $item) {
            if ($item['id'] === $id) {
                return $item;
            }
        }

        return null;
    }
}

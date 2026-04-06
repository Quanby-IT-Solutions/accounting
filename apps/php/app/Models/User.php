<?php

declare(strict_types=1);

namespace App\Models;

final class User
{
    /** @return array<int, array{id:int,name:string,email:string,role:string,office:string}> */
    public static function all(): array
    {
        return [
            ['id' => 1, 'name' => 'Michael Rivera', 'email' => 'michael.rivera@pcic.gov.ph', 'role' => 'superadmin', 'office' => 'System Administration'],
            ['id' => 2, 'name' => 'Angela Santos', 'email' => 'angela.santos@pcic.gov.ph', 'role' => 'supply', 'office' => 'Supply and Property Office'],
            ['id' => 3, 'name' => 'Roberto Dela Cruz', 'email' => 'roberto.delacruz@pcic.gov.ph', 'role' => 'inspection', 'office' => 'Inspection Unit'],
            ['id' => 4, 'name' => 'Maria Lopez', 'email' => 'maria.lopez@pcic.gov.ph', 'role' => 'enduser', 'office' => 'End-User Service Desk'],
            ['id' => 5, 'name' => 'Carlos Mendoza', 'email' => 'carlos.mendoza@pcic.gov.ph', 'role' => 'accounting', 'office' => 'Accounting and Budget Office'],
        ];
    }

    public static function find(int $id): ?array
    {
        foreach (self::all() as $user) {
            if ($user['id'] === $id) {
                return $user;
            }
        }

        return null;
    }
}

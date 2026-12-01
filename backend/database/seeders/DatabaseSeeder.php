<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // Não criar usuários padrão. O administrador é criado explicitamente
        // por meio de: php artisan tf-pipas:create-admin
    }
}

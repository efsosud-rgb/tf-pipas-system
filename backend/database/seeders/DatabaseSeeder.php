<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed do banco de dados.
     *
     * Segurança: NENHUM usuário com senha conhecida é criado aqui.
     * O administrador é criado explicitamente com:
     *
     *   php artisan tf-pipas:create-admin
     *
     * Dados de demonstração (insumos/produtos/financeiro) são opcionais e
     * idempotência não é garantida — rode apenas uma vez, se desejar:
     *
     *   php artisan db:seed --class=FactorySeeder
     *   php artisan db:seed --class=FinancialSeeder
     */
    public function run(): void
    {
        //
    }
}

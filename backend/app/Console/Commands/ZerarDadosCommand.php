<?php

namespace App\Console\Commands;

use App\Models\BomItem;
use App\Models\FinancialTransaction;
use App\Models\Material;
use App\Models\Product;
use App\Models\ProductionOrder;
use App\Models\Sale;
use App\Models\SaleItem;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Schema;

class ZerarDadosCommand extends Command
{
    /**
     * Apaga TODOS os dados operacionais/falsos do sistema (vendas, estoque,
     * produtos, ordens, lançamentos financeiros). Mantém usuários/admin.
     *
     * Uso:  php artisan tf-pipas:zerar-dados --confirm=ZERAR
     */
    protected $signature = 'tf-pipas:zerar-dados {--confirm= : Digite ZERAR para confirmar a exclusão irreversível}';

    protected $description = 'Zera todos os dados de teste/operacionais (mantém usuários)';

    public function handle(): int
    {
        if ($this->option('confirm') !== 'ZERAR') {
            $this->error('Confirmação obrigatória: rode com --confirm=ZERAR');
            $this->line('Isso APAGA vendas, itens de venda, ordens de produção, BOM, matérias-primas, produtos e lançamentos financeiros.');
            $this->line('Usuários/administradores NÃO são apagados. Faça backup antes (mysqldump ou cópia do database/database.sqlite).');
            return self::FAILURE;
        }

        Schema::disableForeignKeyConstraints();
        SaleItem::truncate();
        Sale::truncate();
        ProductionOrder::truncate();
        BomItem::truncate();
        Material::truncate();
        Product::truncate();
        FinancialTransaction::truncate();
        Schema::enableForeignKeyConstraints();

        $this->info('Dados operacionais zerados com sucesso (vendas, fábrica, estoque, produtos e financeiro).');
        $this->info('Usuários/administradores mantidos. Cadastre o catálogo real na aba Produtos & Pricing.');

        return self::SUCCESS;
    }
}

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Permite que UMA venda seja paga com VÁRIAS formas de pagamento
        // (ex.: R$ 30,00 em dinheiro + R$ 55,00 no débito).
        Schema::create('sale_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('sale_id')->constrained()->cascadeOnDelete();
            $table->string('method', 30); // pix, credit_card, debit_card, cash
            $table->decimal('amount', 10, 2); // valor APLICADO do total por esta forma
            $table->timestamps();
            $table->index('sale_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sale_payments');
    }
};

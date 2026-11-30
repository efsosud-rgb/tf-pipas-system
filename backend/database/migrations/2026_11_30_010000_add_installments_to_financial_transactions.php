<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('financial_transactions', function (Blueprint $table) {
            $table->string('installment_group')->nullable()->index()->after('notes');
            $table->unsignedSmallInteger('installment_number')->nullable()->after('installment_group');
            $table->unsignedSmallInteger('installment_total')->nullable()->after('installment_number');
        });
    }

    public function down(): void
    {
        Schema::table('financial_transactions', function (Blueprint $table) {
            $table->dropColumn(['installment_group', 'installment_number', 'installment_total']);
        });
    }
};

<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\MaterialController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\ProductionOrderController;
use App\Http\Controllers\Api\PosController;
use App\Http\Controllers\Api\FinancialController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\SetupController;

// Rota de Health Check (pública — usada por monitoramento/Nginx)
Route::get('/health', function () {
    return response()->json([
        'status' => 'healthy',
        'system' => 'TF Pipas System - ERP & Fábrica',
        'version' => '1.0.0',
        'environment' => config('app.env')
    ]);
});

// Autenticação (throttle: 5 tentativas de login por minuto por IP)
Route::get('auth/bootstrap', [SetupController::class, 'bootstrap']);
Route::post('auth/setup', [SetupController::class, 'store'])->middleware('throttle:5,1');
Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:5,1');
Route::post('auth/logout', [AuthController::class, 'logout'])->middleware('auth:sanctum');
Route::get('auth/me', [AuthController::class, 'user'])->middleware('auth:sanctum');

// Todas as rotas operacionais exigem token Sanctum
Route::middleware('auth:sanctum')->group(function () {

    // Materiais / Insumos
    Route::apiResource('materials', MaterialController::class);

    // Produtos Acabados
    Route::get('products/barcode/{barcode}', [ProductController::class, 'findByBarcode']);
    Route::apiResource('products', ProductController::class);

    // Fábrica / Ordens de Produção
    Route::apiResource('production-orders', ProductionOrderController::class)->only(['index', 'store']);

    // PDV / Vendas e Emissão NFC-e
    Route::get('pos/sales', [PosController::class, 'index']);
    Route::get('pos/sales/{sale}', [PosController::class, 'show']);
    Route::post('pos/checkout', [PosController::class, 'checkout']);

    // Financeiro
    Route::get('financial/transactions', [FinancialController::class, 'index']);
    Route::post('financial/transactions', [FinancialController::class, 'store']);
    Route::get('financial/expenses', [FinancialController::class, 'expenses']);
    Route::post('financial/expenses', [FinancialController::class, 'storeExpense']);
    Route::patch('financial/transactions/{transaction}/pay', [FinancialController::class, 'payTransaction']);
    Route::get('financial/dre', [FinancialController::class, 'dre']);
    Route::get('financial/cashflow', [FinancialController::class, 'cashFlow']);

});

<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\FinancialController;
use App\Http\Controllers\Api\MaterialController;
use App\Http\Controllers\Api\PosController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\ProductionOrderController;
use Illuminate\Support\Facades\Route;

Route::get('/health', function () {
    return response()->json([
        'status' => 'healthy',
        'system' => 'TF Pipas System - ERP & Fábrica',
        'version' => '1.0.0',
        'environment' => config('app.env'),
    ]);
});

Route::post('/auth/login', [AuthController::class, 'login'])->middleware('throttle:5,1');

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/auth/me', [AuthController::class, 'me']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);

    Route::apiResource('materials', MaterialController::class);
    Route::apiResource('products', ProductController::class);

    Route::get('products/barcode/{barcode}', [ProductController::class, 'findByBarcode']);
    Route::apiResource('production-orders', ProductionOrderController::class)->only(['index', 'store']);

    Route::get('pos/sales', [PosController::class, 'index']);
    Route::get('pos/sales/{sale}', [PosController::class, 'show']);
    Route::post('pos/checkout', [PosController::class, 'checkout']);

    Route::get('financial/transactions', [FinancialController::class, 'index']);
    Route::post('financial/transactions', [FinancialController::class, 'store']);
    Route::get('financial/dre', [FinancialController::class, 'dre']);
    Route::get('financial/cashflow', [FinancialController::class, 'cashFlow']);
});

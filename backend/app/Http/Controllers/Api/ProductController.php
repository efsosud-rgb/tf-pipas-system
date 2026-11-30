<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use Illuminate\Http\Request;

class ProductController extends Controller
{
    public function index()
    {
        return response()->json(Product::with('bomItems')->get());
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'code' => 'required|unique:products,code',
            'barcode' => 'required|unique:products,barcode',
            'name' => 'required',
            'category' => 'required',
            'price' => 'required|numeric',
            'cost_price' => 'nullable|numeric',
            'stock_qty' => 'required|integer',
            'min_stock' => 'nullable|integer',
        ]);

        $product = Product::create($validated);
        return response()->json($product, 201);
    }

    public function update(Request $request, Product $product)
    {
        $validated = $request->validate([
            'code' => 'sometimes|required|unique:products,code,' . $product->id,
            'barcode' => 'sometimes|required|unique:products,barcode,' . $product->id,
            'name' => 'sometimes|required|string|max:255',
            'category' => 'sometimes|required|string|max:100',
            'description' => 'nullable|string',
            'price' => 'sometimes|required|numeric|min:0',
            'cost_price' => 'nullable|numeric|min:0',
            'stock_qty' => 'sometimes|required|integer|min:0',
            'min_stock' => 'nullable|integer|min:0',
        ]);

        $product->update($validated);

        return response()->json($product);
    }

    public function destroy(Product $product)
    {
        // Nunca apagar produto com vendas vinculadas (preserva o histórico do PDV/NFC-e).
        if ($product->productionOrders()->exists() || \App\Models\SaleItem::where('product_id', $product->id)->exists()) {
            return response()->json([
                'message' => 'Este produto tem vendas/ordens vinculadas e não pode ser excluído. Ajuste o estoque para 0.',
            ], 422);
        }

        $product->delete();

        return response()->json(['success' => true]);
    }

    public function show(Product $product)
    {
        return response()->json($product->load('bomItems'));
    }

    public function findByBarcode($barcode)
    {
        $product = Product::where('barcode', $barcode)->first();
        if (!$product) {
            return response()->json(['error' => 'Produto não encontrado para o código de barras ' . $barcode], 404);
        }
        return response()->json($product);
    }
}

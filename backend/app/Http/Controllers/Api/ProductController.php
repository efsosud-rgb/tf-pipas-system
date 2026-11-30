<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ProductController extends Controller
{
    private function rules(?Product $product = null): array
    {
        $id = $product?->id;

        return [
            'code' => ['required', 'string', 'max:100', 'unique:products,code' . ($id ? ',' . $id : '')],
            'barcode' => ['required', 'string', 'max:100', 'unique:products,barcode' . ($id ? ',' . $id : '')],
            'name' => ['required', 'string', 'max:255'],
            'category' => ['required', 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:5000'],
            'price' => ['required', 'numeric', 'min:0'],
            'cost_price' => ['nullable', 'numeric', 'min:0'],
            'stock_qty' => ['required', 'integer', 'min:0'],
            'min_stock' => ['nullable', 'integer', 'min:0'],
            'image_url' => ['nullable', 'url', 'max:2048'],
        ];
    }

    public function index()
    {
        return response()->json(Product::with('bomItems')->orderBy('name')->get());
    }

    public function store(Request $request)
    {
        $product = Product::create($request->validate($this->rules()));
        return response()->json($product, 201);
    }

    public function show(Product $product)
    {
        return response()->json($product->load('bomItems'));
    }

    public function update(Request $request, Product $product)
    {
        $product->update($request->validate($this->rules($product)));
        return response()->json($product->fresh('bomItems'));
    }

    public function destroy(Product $product)
    {
        $hasHistory = DB::table('sale_items')->where('product_id', $product->id)->exists()
            || $product->bomItems()->exists()
            || $product->productionOrders()->exists();

        if ($hasHistory) {
            return response()->json([
                'message' => 'Este produto possui histórico de vendas, composição BOM ou produção e não pode ser removido.',
            ], 409);
        }

        $product->delete();

        return response()->json(['message' => 'Produto removido.']);
    }

    public function findByBarcode(string $barcode)
    {
        $product = Product::where('barcode', $barcode)->first();

        if (!$product) {
            return response()->json(['error' => 'Produto não encontrado para o código de barras informado.'], 404);
        }

        return response()->json($product);
    }
}

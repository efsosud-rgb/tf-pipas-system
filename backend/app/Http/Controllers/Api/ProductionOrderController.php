<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BomItem;
use App\Models\Material;
use App\Models\ProductionOrder;
use App\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ProductionOrderController extends Controller
{
    public function index()
    {
        return response()->json(ProductionOrder::with('product')->orderByDesc('id')->get());
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'product_id' => ['required', 'integer', 'exists:products,id'],
            'quantity' => ['required', 'integer', 'min:1', 'max:100000'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $result = DB::transaction(function () use ($validated) {
            $product = Product::query()
                ->whereKey($validated['product_id'])
                ->lockForUpdate()
                ->firstOrFail();

            $bomItems = BomItem::query()
                ->where('product_id', $product->id)
                ->orderBy('material_id')
                ->orderBy('id')
                ->get();

            if ($bomItems->isEmpty()) {
                throw ValidationException::withMessages([
                    'product_id' => ['Não é possível produzir este produto: nenhuma composição BOM está cadastrada.'],
                ]);
            }

            $quantity = (int) $validated['quantity'];
            $requiredByMaterial = [];
            foreach ($bomItems as $bom) {
                $materialId = (int) $bom->material_id;
                $perUnit = (float) $bom->quantity_required;
                if (!is_finite($perUnit) || $perUnit <= 0) {
                    throw ValidationException::withMessages([
                        'product_id' => ['A composição BOM contém consumo inválido.'],
                    ]);
                }
                $requiredByMaterial[$materialId] = ($requiredByMaterial[$materialId] ?? 0)
                    + ($perUnit * $quantity);
            }
            ksort($requiredByMaterial);

            $materials = Material::query()
                ->whereIn('id', array_keys($requiredByMaterial))
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            if ($materials->count() !== count($requiredByMaterial)) {
                throw ValidationException::withMessages([
                    'materials' => ['A composição BOM referencia um insumo inexistente.'],
                ]);
            }

            $missing = [];
            $totalCost = 0.0;
            foreach ($requiredByMaterial as $materialId => $needed) {
                $material = $materials->get($materialId);
                $available = (float) $material->stock_qty;

                if ($available + 0.000001 < $needed) {
                    $missing[] = [
                        'material' => $material->name,
                        'needed' => round($needed, 4),
                        'available' => $available,
                        'unit' => $material->unit,
                    ];
                }

                $totalCost += $needed * (float) $material->cost_unit;
            }

            if ($missing !== []) {
                throw ValidationException::withMessages([
                    'materials' => ['Estoque insuficiente para esta ordem de produção: ' . collect($missing)->map(
                        fn ($item) => $item['material'] . ' (necessário ' . $item['needed'] . ', disponível ' . $item['available'] . ')'
                    )->implode('; ')],
                ]);
            }

            foreach ($requiredByMaterial as $materialId => $needed) {
                $materials->get($materialId)->decrement('stock_qty', $needed);
            }

            // Custo médio ponderado: o novo lote não deve reprecificar o estoque antigo
            // pelo custo isolado da última ordem de produção.
            $existingStock = (int) $product->stock_qty;
            $existingUnitCost = (float) $product->cost_price;

            if ($existingStock > 0 && $existingUnitCost <= 0) {
                throw ValidationException::withMessages([
                    'product_id' => ['O produto possui estoque anterior sem custo unitário cadastrado. Informe o custo médio atual antes de iniciar outro lote para preservar a precisão do CPV.'],
                ]);
            }

            $producedUnitCost = $totalCost / $quantity;
            $stockAfterProduction = $existingStock + $quantity;

            $product->stock_qty = $stockAfterProduction;
            $product->cost_price = $stockAfterProduction > 0
                ? round((($existingStock * $existingUnitCost) + ($quantity * $producedUnitCost)) / $stockAfterProduction, 2)
                : round($producedUnitCost, 2);
            $product->save();

            $order = ProductionOrder::create([
                'order_number' => 'OP-' . now()->format('Ymd') . '-' . strtoupper(bin2hex(random_bytes(3))),
                'product_id' => $product->id,
                'target_quantity' => $quantity,
                'produced_quantity' => $quantity,
                'status' => 'completed',
                'total_cost' => round($totalCost, 2),
                'notes' => $validated['notes'] ?? 'Produção concluída.',
                'completed_at' => now(),
            ]);

            return [
                'order' => $order->load('product'),
                'product' => $product->fresh(),
            ];
        }, 3);

        return response()->json([
            'success' => true,
            'message' => "Ordem {$result['order']->order_number} concluída; insumos baixados e estoque de produto atualizado.",
            'order' => $result['order'],
            'updated_product' => $result['product'],
        ], 201);
    }
}

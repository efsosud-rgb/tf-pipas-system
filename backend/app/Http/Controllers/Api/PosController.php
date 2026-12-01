<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\Sale;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PosController extends Controller
{
    public function index()
    {
        return response()->json(Sale::with('items.product')->orderByDesc('id')->take(20)->get());
    }

    public function show(Sale $sale)
    {
        return response()->json($sale->load('items.product'));
    }

    public function checkout(Request $request)
    {
        $validated = $request->validate([
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:products,id'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:100000'],
            'payment_method' => ['required', 'in:pix,credit_card,debit_card,cash'],
            'amount_paid' => ['required', 'numeric', 'min:0'],
            'manual_payment_confirmed' => ['required_if:payment_method,pix,credit_card,debit_card', 'boolean'],
            'discount' => ['nullable', 'numeric', 'min:0'],
            'customer_name' => ['nullable', 'string', 'max:255'],
            'customer_cpf' => ['nullable', 'string', 'max:20'],
        ]);

        $quantities = [];
        foreach ($validated['items'] as $item) {
            $productId = (int) $item['product_id'];
            $quantities[$productId] = ($quantities[$productId] ?? 0) + (int) $item['quantity'];
        }
        ksort($quantities);

        $discount = round((float) ($validated['discount'] ?? 0), 2);
        $paymentMethod = $validated['payment_method'];
        $amountPaid = round((float) $validated['amount_paid'], 2);

        if ($paymentMethod !== 'cash' && !filter_var($validated['manual_payment_confirmed'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
            throw ValidationException::withMessages([
                'manual_payment_confirmed' => ['Confirme a aprovação do pagamento no banco ou terminal externo antes de registrar a venda.'],
            ]);
        }

        $sale = DB::transaction(function () use ($quantities, $discount, $paymentMethod, $amountPaid, $validated) {
            $products = Product::query()
                ->whereIn('id', array_keys($quantities))
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            if ($products->count() !== count($quantities)) {
                throw ValidationException::withMessages(['items' => ['Um ou mais produtos não existem mais.']]);
            }

            $subtotal = 0.0;
            foreach ($quantities as $productId => $quantity) {
                $product = $products->get($productId);
                if ((int) $product->stock_qty < $quantity) {
                    throw ValidationException::withMessages([
                        'items' => ["Estoque insuficiente para {$product->name}. Disponível: {$product->stock_qty}; solicitado: {$quantity}."],
                    ]);
                }
                $subtotal += (float) $product->price * $quantity;
            }

            $subtotal = round($subtotal, 2);
            if ($discount > $subtotal) {
                throw ValidationException::withMessages(['discount' => ['O desconto não pode superar o subtotal.']]);
            }

            $total = round($subtotal - $discount, 2);
            if ($amountPaid < $total) {
                throw ValidationException::withMessages(['amount_paid' => ['O valor recebido é inferior ao total da venda.']]);
            }

            $itemsData = [];
            foreach ($quantities as $productId => $quantity) {
                $product = $products->get($productId);
                $unitPrice = round((float) $product->price, 2);
                $unitCostValue = (float) $product->cost_price;
                $unitCost = $unitCostValue > 0 ? round($unitCostValue, 2) : null;

                $product->decrement('stock_qty', $quantity);

                $itemsData[] = [
                    'product_id' => $product->id,
                    'quantity' => $quantity,
                    'unit_price' => $unitPrice,
                    'unit_cost' => $unitCost,
                    'subtotal' => round($unitPrice * $quantity, 2),
                ];
            }

            $changeAmount = $paymentMethod === 'cash' ? round($amountPaid - $total, 2) : 0;

            // Registro comercial da venda; nenhum documento fiscal é gerado neste fluxo.
            $invoiceNumber = 'SALE-' . now()->format('YmdHis') . '-' . strtoupper(bin2hex(random_bytes(3)));

            $newSale = Sale::create([
                'invoice_number' => $invoiceNumber,
                'subtotal' => $subtotal,
                'discount' => $discount,
                'total' => $total,
                'payment_method' => $paymentMethod,
                'amount_paid' => $amountPaid,
                'change_amount' => $changeAmount,
                'customer_name' => $validated['customer_name'] ?? 'Consumidor Final',
                'customer_cpf' => $validated['customer_cpf'] ?? null,
                'nfce_key' => null,
                'nfce_protocol' => null,
                'nfce_number' => null,
                'nfce_status' => 'NAO_EMITIDA',
                'nfce_qrcode_url' => null,
            ]);

            foreach ($itemsData as $item) {
                $newSale->items()->create($item);
            }

            return $newSale;
        }, 3);

        return response()->json([
            'success' => true,
            'message' => 'Venda finalizada com sucesso.',
            'sale' => $sale->load('items.product'),
        ], 201);
    }
}

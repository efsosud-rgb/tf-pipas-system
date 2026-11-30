<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\PaymentMismatchException;
use App\Http\Controllers\Controller;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\SalePayment;
use App\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class PosController extends Controller
{
    public function index()
    {
        return response()->json(Sale::with(['items.product', 'payments'])->orderBy('id', 'desc')->take(20)->get());
    }

    public function show(Sale $sale)
    {
        return response()->json($sale->load(['items.product', 'payments']));
    }

    public function checkout(Request $request)
    {
        $validated = $request->validate([
            'items' => 'required|array|min:1',
            'items.*.product_id' => 'required|exists:products,id',
            'items.*.quantity' => 'required|integer|min:1',
            'items.*.unit_price' => 'nullable|numeric|min:0',
            // Pagamento: forma única (legado) OU lista de formas parciais (misto).
            // Se 'payments' vier preenchido, ele tem precedência sobre 'payment_method'.
            'payment_method' => 'required|in:pix,credit_card,debit_card,cash,mixed',
            'payments' => 'nullable|array|min:1|max:4',
            'payments.*.method' => 'required_with:payments|in:pix,credit_card,debit_card,cash',
            'payments.*.amount' => 'required_with:payments|numeric|min:0.01',
            'cash_received' => 'nullable|numeric|min:0', // dinheiro em espécie entregue (para troco)
            'amount_paid' => 'required|numeric|min:0',
            'discount' => 'nullable|numeric|min:0',
            'customer_name' => 'nullable|string',
            'customer_cpf' => 'nullable|string',
        ]);

        $itemsInput = $validated['items'];
        $discount = $validated['discount'] ?? 0;
        $paymentMethodInput = $validated['payment_method'];
        $amountPaidInput = (float)$validated['amount_paid']; // legado: carrega o dinheiro entregue
        $paymentsInput = $validated['payments'] ?? null;
        $cashReceivedInput = isset($validated['cash_received']) ? (float)$validated['cash_received'] : null;

        // Verificar estoque dos itens
        foreach ($itemsInput as $item) {
            $prod = Product::findOrFail($item['product_id']);
            if ($prod->stock_qty < $item['quantity']) {
                return response()->json([
                    'error' => "Estoque insuficiente para o produto '{$prod->name}'. Disponível: {$prod->stock_qty}"
                ], 422);
            }
        }

        try {
        $sale = DB::transaction(function () use ($itemsInput, $discount, $paymentMethodInput, $paymentsInput, $cashReceivedInput, $amountPaidInput, $validated) {
            $subtotal = 0;
            $itemsData = [];

            foreach ($itemsInput as $item) {
                $product = Product::lockForUpdate()->findOrFail($item['product_id']);
                // Preço praticado na venda: permite alteração no momento do checkout (PDV),
                // mantendo o preço de tabela do produto como padrão quando não informado.
                $unitPrice = isset($item['unit_price']) && $item['unit_price'] !== null && $item['unit_price'] !== ''
                    ? round((float) $item['unit_price'], 2)
                    : (float) $product->price;
                $itemSubtotal = round($unitPrice * $item['quantity'], 2);
                $subtotal += $itemSubtotal;

                // Baixa automática no estoque do produto acabado
                $product->decrement('stock_qty', $item['quantity']);

                $itemsData[] = [
                    'product_id' => $product->id,
                    'quantity' => $item['quantity'],
                    'unit_price' => $unitPrice,
                    'subtotal' => $itemSubtotal,
                ];
            }

            $subtotal = round($subtotal, 2);

            $total = max(0, round($subtotal - $discount, 2));

            // Normaliza pagamentos: aceita lista parcial (misto) ou, no legado,
            // uma única forma cobrindo o total.
            if ($paymentsInput !== null && count($paymentsInput) > 0) {
                $normalizedPayments = array_map(fn ($p) => [
                    'method' => $p['method'],
                    'amount' => round((float) $p['amount'], 2),
                ], $paymentsInput);
            } else {
                $fallbackMethod = $paymentMethodInput === 'mixed' ? 'cash' : $paymentMethodInput;
                $normalizedPayments = [['method' => $fallbackMethod, 'amount' => $total]];
            }

            $paymentsSum = round(array_sum(array_column($normalizedPayments, 'amount')), 2);
            if (abs($paymentsSum - $total) > 0.01) {
                throw new PaymentMismatchException(
                    'A soma das formas de pagamento (R$ ' . number_format($paymentsSum, 2, ',', '.') .
                    ') deve ser igual ao total da venda (R$ ' . number_format($total, 2, ',', '.') . ').'
                );
            }

            // Troco só se aplica à parte paga em dinheiro, considerando o que o
            // cliente entregou em espécie (cash_received; padrão = valor aplicado).
            $cashApplied = round(array_sum(array_map(fn ($p) => $p['method'] === 'cash' ? $p['amount'] : 0, $normalizedPayments)), 2);
            // cash_received tem precedência; em clientes legados, amount_paid carregava
            // o valor entregue em dinheiro (ex.: 100 para compra de 80).
            $cashReceived = $cashReceivedInput !== null
                ? $cashReceivedInput
                : ($amountPaidInput > 0 ? max($amountPaidInput, $cashApplied) : $cashApplied);
            $changeAmount = ($cashApplied > 0 && $cashReceived > $cashApplied) ? round($cashReceived - $cashApplied, 2) : 0;
            $amountPaid = round($total + $changeAmount, 2);
            $paymentMethod = count($normalizedPayments) === 1 ? $normalizedPayments[0]['method'] : 'mixed';

            // Simulação de Emissão de NFC-e autorizada pela SEFAZ-RJ
            // Formato padrão da chave de 44 dígitos da NFC-e RJ: 33 (RJ) + AA MM + CNPJ (14) + mod (65) + serie (001) + nNF (9) + tipo (1) + codAleatorio (8) + DV (1)
            $ufRJ = '33';
            $aamm = date('ym');
            $cnpjTF = '42189032000185';
            $modelo = '65'; // 65 = NFC-e
            $serie = '001';
            $numNfce = rand(100000, 999999);
            $numNfcePadded = str_pad($numNfce, 9, '0', STR_PAD_LEFT);
            $tipoEmissao = '1'; // Normal
            $codigoAleatorio = rand(10000000, 99999999);
            $rawKey = "{$ufRJ}{$aamm}{$cnpjTF}{$modelo}{$serie}{$numNfcePadded}{$tipoEmissao}{$codigoAleatorio}";
            $dv = rand(0, 9);
            $nfceKey = $rawKey . $dv;
            $protocolo = '333' . date('ymd') . rand(10000000, 99999999);
            $qrCodeUrl = "https://www.fazenda.rj.gov.br/nfce/qrcode?p={$nfceKey}|2|1|1|" . sha1($nfceKey . '1');

            $invoiceNumber = 'NFCe-RJ-' . $serie . '-' . $numNfce;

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
                'nfce_key' => $nfceKey,
                'nfce_protocol' => $protocolo,
                'nfce_series' => $serie,
                'nfce_number' => $numNfce,
                'nfce_status' => 'AUTORIZADA - SEFAZ-RJ',
                'nfce_qrcode_url' => $qrCodeUrl,
            ]);

            foreach ($itemsData as $item) {
                $item['sale_id'] = $newSale->id;
                SaleItem::create($item);
            }

            foreach ($normalizedPayments as $payment) {
                $payment['sale_id'] = $newSale->id;
                SalePayment::create($payment);
            }

            return $newSale;
        });
        } catch (PaymentMismatchException $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        }

        return response()->json([
            'success' => true,
            'message' => 'Venda finalizada com sucesso e NFC-e SEFAZ-RJ autorizada!',
            'sale' => $sale->load(['items.product', 'payments'])
        ], 201);
    }
}

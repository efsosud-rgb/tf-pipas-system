<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FinancialTransaction;
use App\Models\Sale;
use App\Models\SaleItem;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class FinancialController extends Controller
{
    public function index()
    {
        return response()->json(FinancialTransaction::orderByDesc('due_date')->get());
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'description' => ['required', 'string', 'max:255'],
            'type' => ['required', 'in:revenue,expense'],
            'category' => ['required', 'string', 'max:100'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'due_date' => ['required', 'date'],
            'payment_date' => ['nullable', 'date'],
            'status' => ['required', 'in:pending,paid,cancelled'],
            'payment_method' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $validated['payment_date'] = $validated['payment_date']
            ?? ($validated['status'] === 'paid' ? now()->toDateString() : null);

        $transaction = FinancialTransaction::create($validated);

        return response()->json($transaction, 201);
    }

    public function dre()
    {
        [$start, $end] = $this->currentMonthRange();

        $posSalesTotal = (float) Sale::query()
            ->whereBetween('created_at', [$start, $end])
            ->sum('total');

        $paidTransactions = $this->paidTransactionsForPeriod($start, $end);
        $otherRevenues = (float) (clone $paidTransactions)
            ->where('type', 'revenue')
            ->sum('amount');

        $taxDeductions = (float) (clone $paidTransactions)
            ->where('type', 'expense')
            ->whereIn(DB::raw('LOWER(category)'), ['tributos', 'impostos'])
            ->sum('amount');

        $saleIds = Sale::query()->whereBetween('created_at', [$start, $end])->select('id');
        $saleItems = SaleItem::query()->whereIn('sale_id', $saleIds);
        $costDataIncomplete = (clone $saleItems)->whereNull('unit_cost')->exists();
        $cpv = (float) (clone $saleItems)
            ->whereNotNull('unit_cost')
            ->sum(DB::raw('quantity * unit_cost'));

        $grossRevenue = $posSalesTotal + $otherRevenues;
        $netRevenue = $grossRevenue - $taxDeductions;
        $grossProfit = $netRevenue - $cpv;

        $operationalExpenses = (float) (clone $paidTransactions)
            ->where('type', 'expense')
            ->whereNotIn(DB::raw('LOWER(category)'), ['tributos', 'impostos', 'depreciacao', 'depreciação', 'materia-prima'])
            ->sum('amount');

        $depreciation = (float) (clone $paidTransactions)
            ->where('type', 'expense')
            ->whereIn(DB::raw('LOWER(category)'), ['depreciacao', 'depreciação'])
            ->sum('amount');

        $ebitda = $grossProfit - $operationalExpenses;
        $netProfit = $ebitda - $depreciation;
        $grossMarginPercent = $netRevenue > 0 ? round(($grossProfit / $netRevenue) * 100, 2) : 0;

        return response()->json([
            'period' => 'Mês vigente (' . $start->format('m/Y') . ')',
            'gross_revenue' => round($grossRevenue, 2),
            'pos_sales' => round($posSalesTotal, 2),
            'other_revenue' => round($otherRevenues, 2),
            'deductions_taxes' => round($taxDeductions, 2),
            'net_revenue' => round($netRevenue, 2),
            'cpv_materials' => round($cpv, 2),
            'cpv_data_complete' => !$costDataIncomplete,
            'cpv_note' => $costDataIncomplete
                ? 'Há vendas anteriores sem custo unitário histórico registrado; o CPV exibido está incompleto.'
                : 'CPV calculado a partir do custo unitário gravado em cada item vendido.',
            'gross_profit' => round($grossProfit, 2),
            'gross_margin_percent' => $grossMarginPercent,
            'operational_expenses' => round($operationalExpenses, 2),
            'ebitda' => round($ebitda, 2),
            'depreciation' => round($depreciation, 2),
            'net_profit' => round($netProfit, 2),
        ]);
    }

    public function cashFlow()
    {
        [$start, $end] = $this->currentMonthRange();

        $paidTransactions = $this->paidTransactionsForPeriod($start, $end);
        $inflowPaid = (float) Sale::query()
            ->whereBetween('created_at', [$start, $end])
            ->sum('total')
            + (float) (clone $paidTransactions)->where('type', 'revenue')->sum('amount');

        $outflowPaid = (float) (clone $paidTransactions)
            ->where('type', 'expense')
            ->sum('amount');

        $pendingTransactions = FinancialTransaction::query()
            ->where('status', 'pending')
            ->whereBetween('due_date', [$start->toDateString(), $end->toDateString()]);

        $inflowPending = (float) (clone $pendingTransactions)->where('type', 'revenue')->sum('amount');
        $outflowPending = (float) (clone $pendingTransactions)->where('type', 'expense')->sum('amount');

        $transactions = FinancialTransaction::query()
            ->whereBetween('due_date', [$start->toDateString(), $end->toDateString()])
            ->orderBy('due_date')
            ->get();

        $currentBalance = $inflowPaid - $outflowPaid;
        $projectedBalance = $currentBalance + $inflowPending - $outflowPending;

        return response()->json([
            'current_balance' => round($currentBalance, 2),
            'projected_balance' => round($projectedBalance, 2),
            'total_inflow_paid' => round($inflowPaid, 2),
            'total_outflow_paid' => round($outflowPaid, 2),
            'pending_receivables' => round($inflowPending, 2),
            'pending_payables' => round($outflowPending, 2),
            'balance_basis' => 'Movimentação líquida do mês; não inclui saldo inicial de caixa/bancos.',
            'transactions' => $transactions,
        ]);
    }

    private function currentMonthRange(): array
    {
        return [Carbon::now()->startOfMonth(), Carbon::now()->endOfMonth()];
    }

    private function paidTransactionsForPeriod(Carbon $start, Carbon $end)
    {
        return FinancialTransaction::query()
            ->where('status', 'paid')
            ->where(function ($query) use ($start, $end) {
                $query->whereBetween('payment_date', [$start->toDateString(), $end->toDateString()])
                    ->orWhere(function ($legacy) use ($start, $end) {
                        $legacy->whereNull('payment_date')
                            ->whereBetween('created_at', [$start, $end]);
                    });
            });
    }
}

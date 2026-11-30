import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';
import { SaleReceipt } from '../types';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import {
  LineChart,
  RefreshCw,
  Banknote,
  ReceiptText,
  ShoppingBag,
  Ticket,
  CreditCard,
  QrCode,
  Download,
  Info,
  Wallet
} from 'lucide-react';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

const brl = (v: number) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

type Period = 'today' | '7d' | '30d' | 'all';

const PERIOD_LABEL: Record<Period, string> = {
  today: 'Hoje',
  '7d': 'Últimos 7 dias',
  '30d': 'Últimos 30 dias',
  all: 'Tudo',
};

const PAYMENT_LABEL: Record<string, string> = {
  pix: 'PIX',
  credit_card: 'Cartão de Crédito',
  debit_card: 'Cartão de Débito',
  cash: 'Dinheiro',
  mixed: 'Misto (2+ formas)',
};

const PAYMENT_ICON: Record<string, React.ReactNode> = {
  pix: <QrCode className="w-4 h-4" />,
  credit_card: <CreditCard className="w-4 h-4" />,
  debit_card: <CreditCard className="w-4 h-4" />,
  cash: <Banknote className="w-4 h-4" />,
  mixed: <Wallet className="w-4 h-4" />,
};

const saleDate = (s: SaleReceipt) => new Date(s.created_at);

const inPeriod = (s: SaleReceipt, period: Period) => {
  if (period === 'all') return true;
  const d = saleDate(s);
  const now = new Date();
  if (period === 'today') {
    return d.toDateString() === now.toDateString();
  }
  const days = period === '7d' ? 7 : 30;
  return now.getTime() - d.getTime() <= days * 864e5;
};

export const SalesReportView: React.FC = () => {
  const [sales, setSales] = useState<SaleReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<Period>('7d');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/pos/sales');
      const data = await res.json().catch(() => []);
      setSales(Array.isArray(data) ? data : []);
    } catch {
      setSales([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => sales.filter(s => inPeriod(s, period)), [sales, period]);

  const metrics = useMemo(() => {
    const revenue = filtered.reduce((acc, s) => acc + Number(s.total || 0), 0);
    const count = filtered.length;
    const units = filtered.reduce((acc, s) => acc + (s.items || []).reduce((a, i) => a + Number(i.quantity || 0), 0), 0);
    const avgTicket = count > 0 ? revenue / count : 0;
    return { revenue, count, units, avgTicket };
  }, [filtered]);

  const salesByDay = useMemo(() => {
    const map = new Map<string, number>();
    filtered.forEach(s => {
      const key = saleDate(s).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      map.set(key, (map.get(key) || 0) + Number(s.total || 0));
    });
    const entries = Array.from(map.entries());
    // ordena por data (pt-BR dd/MM) dentro do período
    entries.sort((a, b) => {
      const [da, ma] = a[0].split('/').map(Number);
      const [db, mb] = b[0].split('/').map(Number);
      return ma === mb ? da - db : ma - mb;
    });
    return entries;
  }, [filtered]);

  const dayChart = {
    labels: salesByDay.map(([d]) => d),
    datasets: [
      {
        label: 'Receita (R$)',
        data: salesByDay.map(([, v]) => Math.round(v * 100) / 100),
        backgroundColor: 'rgba(248, 250, 252, 0.85)',
        borderColor: '#F8FAFC',
        borderWidth: 1,
        borderRadius: 6,
      },
    ],
  };

  const topProducts = useMemo(() => {
    const map = new Map<string, { revenue: number; qty: number }>();
    filtered.forEach(s => (s.items || []).forEach(item => {
      const name = item.product?.name || `Produto #${item.product_id}`;
      const cur = map.get(name) || { revenue: 0, qty: 0 };
      cur.revenue += Number(item.subtotal ?? Number(item.unit_price) * Number(item.quantity));
      cur.qty += Number(item.quantity || 0);
      map.set(name, cur);
    }));
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [filtered]);

  const byPayment = useMemo(() => {
    const map = new Map<string, { count: number; revenue: number }>();
    filtered.forEach(s => {
      const cur = map.get(s.payment_method) || { count: 0, revenue: 0 };
      cur.count += 1;
      cur.revenue += Number(s.total || 0);
      map.set(s.payment_method, cur);
    });
    return Array.from(map.entries()).sort((a, b) => b[1].revenue - a[1].revenue);
  }, [filtered]);

  const curveABC = useMemo(() => {
    const map = new Map<string, number>();
    filtered.forEach(s => (s.items || []).forEach(item => {
      const name = item.product?.name || `Produto #${item.product_id}`;
      const rev = Number(item.subtotal ?? Number(item.unit_price) * Number(item.quantity));
      map.set(name, (map.get(name) || 0) + rev);
    }));
    const rows = Array.from(map.entries()).map(([name, revenue]) => ({ name, revenue }));
    rows.sort((a, b) => b.revenue - a.revenue);
    const total = rows.reduce((acc, r) => acc + r.revenue, 0);
    let acc = 0;
    let prevCum = 0;
    return rows.map(r => {
      const cls = prevCum < 80 ? 'A' : prevCum < 95 ? 'B' : 'C';
      acc += r.revenue;
      const cum = total > 0 ? (acc / total) * 100 : 0;
      prevCum = cum;
      return { ...r, cumulative: cum, share: total > 0 ? (r.revenue / total) * 100 : 0, cls };
    });
  }, [filtered]);

  const maxPaymentRevenue = Math.max(...byPayment.map(([, v]) => v.revenue), 1);
  const maxTopRevenue = Math.max(...topProducts.map(p => p.revenue), 1);

  const exportCsv = () => {
    const header = 'Data;Cupom;Forma de pagamento;Itens;Total (R$)\n';
    const lines = filtered.map(s =>
      [saleDate(s).toLocaleString('pt-BR'), s.invoice_number || `#${s.id}`, PAYMENT_LABEL[s.payment_method] || s.payment_method,
       (s.items || []).reduce((a, i) => a + Number(i.quantity || 0), 0), Number(s.total || 0).toFixed(2).replace('.', ',')].join(';')
    );
    const blob = new Blob(['\ufeff' + header + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tf-pipas-vendas-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-5 w-full">
      {/* Cabeçalho + filtros */}
      <div className="glass-panel p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center gap-3 border-t-4 border-t-white/70">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-white/5 rounded-xl text-slate-100"><LineChart className="w-5 h-5" /></div>
          <div>
            <h2 className="text-lg font-extrabold text-white leading-tight">Vendas & Curva ABC</h2>
            <p className="text-[11px] text-slate-400">Relatório das vendas reais do PDV ({PERIOD_LABEL[period].toLowerCase()})</p>
          </div>
        </div>
        <div className="flex items-center gap-2 sm:ml-auto overflow-x-auto no-scrollbar">
          {(Object.keys(PERIOD_LABEL) as Period[]).map(p => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap border transition-all ${
                period === p ? 'bg-white text-[#0B1120] border-white' : 'bg-slate-800/60 text-slate-300 border-slate-700 hover:border-white/40'
              }`}
            >
              {PERIOD_LABEL[p]}
            </button>
          ))}
          <button
            type="button"
            onClick={load}
            title="Atualizar vendas"
            className="p-2 rounded-xl bg-slate-800/60 border border-slate-700 text-slate-300 hover:text-white transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={exportCsv}
            title="Exportar CSV"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/60 border border-slate-700 text-slate-200 hover:text-white text-[11px] font-bold transition-colors"
          >
            <Download className="w-4 h-4" /> CSV
          </button>
        </div>
      </div>

      {/* Cards de métricas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { icon: <Banknote className="w-4 h-4" />, label: 'Faturamento', value: brl(metrics.revenue) },
          { icon: <ReceiptText className="w-4 h-4" />, label: 'Nº de vendas', value: String(metrics.count) },
          { icon: <Ticket className="w-4 h-4" />, label: 'Ticket médio', value: brl(metrics.avgTicket) },
          { icon: <ShoppingBag className="w-4 h-4" />, label: 'Unidades vendidas', value: String(metrics.units) },
        ].map((m, i) => (
          <div key={i} className="glass-panel rounded-2xl p-4">
            <div className="flex items-center gap-1.5 text-slate-400 text-[10px] font-bold uppercase tracking-wide">{m.icon}{m.label}</div>
            <div className="text-xl sm:text-2xl font-black font-mono text-white mt-1.5 truncate">{m.value}</div>
          </div>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="glass-panel rounded-2xl py-16 text-center text-slate-500">
          <LineChart className="w-14 h-14 text-slate-700 mx-auto mb-3" strokeWidth={1.5} />
          <p className="text-base font-semibold text-slate-300">Nenhuma venda registrada</p>
          <p className="text-xs mt-1 max-w-md mx-auto">
            Assim que as vendas acontecerem no PDV, o relatório nasce aqui: receita por dia, produtos campeões,
            forma de pagamento preferida e a curva ABC.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
          {/* Gráfico: receita por dia */}
          <div className="xl:col-span-3 glass-panel rounded-2xl p-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Receita por dia</h3>
            <div className="h-56">
              <Bar
                data={dayChart}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { display: false } },
                  scales: {
                    x: { ticks: { color: '#94a3b8', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.05)' } },
                    y: { ticks: { color: '#94a3b8', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.06)' } },
                  },
                }}
              />
            </div>

            {/* Formas de pagamento */}
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mt-4 mb-2">Forma de pagamento</h3>
            <div className="flex flex-col gap-1.5">
              {byPayment.map(([method, v]) => (
                <div key={method} className="flex items-center gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] text-slate-300 w-44 shrink-0">
                    {PAYMENT_ICON[method]}{PAYMENT_LABEL[method] || method}
                    <span className="text-slate-600">({v.count})</span>
                  </span>
                  <div className="flex-1 h-4 rounded bg-slate-800/70 overflow-hidden">
                    <div className="h-full bg-white/80 rounded" style={{ width: `${(v.revenue / maxPaymentRevenue) * 100}%` }} />
                  </div>
                  <span className="text-[11px] font-mono text-slate-200 w-24 text-right">{brl(v.revenue)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Top produtos */}
          <div className="xl:col-span-2 glass-panel rounded-2xl p-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Mais vendidos</h3>
            <div className="flex flex-col gap-2">
              {topProducts.map((p, i) => (
                <div key={p.name} className="flex items-center gap-2">
                  <span className="text-[10px] font-black font-mono w-4 text-slate-500">{i + 1}º</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-[11px] font-semibold text-white truncate">{p.name}</p>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">{p.qty} un</span>
                    </div>
                    <div className="h-3.5 rounded bg-slate-800/70 overflow-hidden mt-0.5">
                      <div className="h-full bg-white/80" style={{ width: `${(p.revenue / maxTopRevenue) * 100}%` }} />
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-slate-200 w-20 text-right shrink-0">{brl(p.revenue)}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-start gap-1.5 text-[10px] text-slate-500 border-t border-slate-800 pt-3">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              O relatório considera as últimas 100 vendas carregadas do servidor. Para histórico maior, exporte o CSV.
            </div>
          </div>
        </div>
      )}

      {/* Curva ABC */}
      {curveABC.length > 0 && (
        <div className="glass-panel rounded-2xl border border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">Curva ABC de produtos</h3>
            <div className="flex items-center gap-2 text-[10px] font-bold">
              <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800">A ≤ 80% acum.</span>
              <span className="px-2 py-0.5 rounded bg-white/5 text-slate-200 border border-white/15">B ≤ 95%</span>
              <span className="px-2 py-0.5 rounded bg-red-950/60 text-red-300 border border-red-900">C &gt; 95%</span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="text-left px-5 py-2">Produto</th>
                  <th className="text-right px-3 py-2">Receita</th>
                  <th className="text-right px-3 py-2">% do total</th>
                  <th className="text-right px-3 py-2">% acumulada</th>
                  <th className="text-center px-5 py-2">Classe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {curveABC.map(r => (
                  <tr key={r.name} className="hover:bg-white/[0.03]">
                    <td className="px-5 py-2 font-semibold text-slate-100 max-w-[260px] truncate">{r.name}</td>
                    <td className="px-3 py-2 text-right font-mono text-slate-200">{brl(r.revenue)}</td>
                    <td className="px-3 py-2 text-right font-mono text-slate-400">{r.share.toFixed(1)}%</td>
                    <td className="px-3 py-2 text-right font-mono text-slate-400">{r.cumulative.toFixed(1)}%</td>
                    <td className="px-5 py-2 text-center">
                      <span className={`inline-block w-7 text-center text-[11px] font-black rounded px-1.5 py-0.5 border ${
                        r.cls === 'A'
                          ? 'text-emerald-300 border-emerald-800 bg-emerald-950/60'
                          : r.cls === 'B'
                            ? 'text-slate-200 border-white/20 bg-white/5'
                            : 'text-red-300 border-red-900 bg-red-950/60'
                      }`}>
                        {r.cls}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

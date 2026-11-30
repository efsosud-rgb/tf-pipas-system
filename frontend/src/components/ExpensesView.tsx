import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';
import { FinancialTransaction } from '../types';
import {
  Wallet,
  CalendarClock,
  CheckCircle2,
  Loader2,
  AlertCircle,
  ReceiptText,
  Plus,
  Landmark
} from 'lucide-react';

const EXPENSE_CATEGORIES = [
  'Aluguel',
  'Energia',
  'Água',
  'Internet / Telefone',
  'Pessoal / Salários',
  'Matéria-prima',
  'Mercadoria para Revenda',
  'Transporte / Frete',
  'Marketing / Publicidade',
  'Impostos / Taxas',
  'Manutenção',
  'Embalagens',
  'Outros',
];

const PAYMENT_METHODS = ['PIX', 'Boleto', 'Cartão de Crédito', 'Cartão de Débito', 'Dinheiro', 'Transferência (TED/DOC)', 'Débito Automático', 'Folha Bancária'];

const brl = (v: number) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const formatDate = (iso: string) => {
  const d = new Date(iso + 'T00:00:00');
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString('pt-BR');
};

const todayISO = () => new Date().toISOString().slice(0, 10);

export const ExpensesView: React.FC = () => {
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState('');
  const [installments, setInstallments] = useState(1);
  const [firstDueDate, setFirstDueDate] = useState(todayISO());
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0]);
  const [notes, setNotes] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/financial/expenses');
      const data = await res.json().catch(() => []);
      setTransactions(Array.isArray(data) ? data : []);
    } catch {
      setTransactions([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const pendingTotal = transactions
    .filter(t => t.status === 'pending')
    .reduce((acc, t) => acc + Number(t.amount || 0), 0);
  const pendingCount = transactions.filter(t => t.status === 'pending').length;
  const paidCount = transactions.filter(t => t.status === 'paid').length;

  const installmentValue = useMemo(() => {
    const total = parseFloat(amount) || 0;
    return installments > 1 && total > 0 ? total / installments : 0;
  }, [amount, installments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const total = parseFloat(amount);
    if (!description.trim()) {
      setFeedback({ kind: 'error', text: 'Descreva a despesa (ex.: aluguel do galpão, conta de luz).' });
      return;
    }
    if (!total || total <= 0) {
      setFeedback({ kind: 'error', text: 'Informe um valor maior que zero.' });
      return;
    }
    setIsSaving(true);
    try {
      const res = await apiFetch('/api/financial/expenses', {
        method: 'POST',
        body: JSON.stringify({
          description: description.trim(),
          category,
          amount: total,
          installments,
          first_due_date: firstDueDate,
          payment_method: paymentMethod,
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const validation = data?.errors ? Object.values(data.errors).flat()[0] : null;
        throw new Error((validation as string) || data?.message || 'Não foi possível lançar a despesa.');
      }
      setFeedback({ kind: 'ok', text: data?.message || 'Despesa lançada com sucesso.' });
      setDescription('');
      setAmount('');
      setInstallments(1);
      setNotes('');
      setFirstDueDate(todayISO());
      await load();
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Erro de comunicação com o servidor.' });
    } finally {
      setIsSaving(false);
    }
  };

  const markPaid = async (id: number) => {
    try {
      const res = await apiFetch(`/api/financial/transactions/${id}/pay`, { method: 'PATCH' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.message || 'Não foi possível baixar a despesa.');
      }
      await load();
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Erro ao marcar como paga.' });
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 items-start">
      {/* Formulário de lançamento */}
      <form
        onSubmit={handleSubmit}
        className="xl:col-span-2 glass-panel rounded-2xl p-5 border-t-4 border-t-white/70 flex flex-col gap-4"
      >
        <div className="flex items-center gap-2">
          <div className="p-2 bg-white/5 rounded-xl text-slate-100">
            <Plus className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-white leading-tight">Lançar despesa</h2>
            <p className="text-xs text-slate-400">À vista ou em parcelas — cada parcela entra no financeiro como "a pagar".</p>
          </div>
        </div>

        {feedback && (
          <div className={`text-xs px-3 py-2.5 rounded-xl flex items-start gap-2 border ${
            feedback.kind === 'ok'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-red-950/60 border-red-500/40 text-red-200'
          }`}>
            {feedback.kind === 'ok'
              ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
            <span>{feedback.text}</span>
          </div>
        )}

        <div>
          <label htmlFor="exp-desc" className="text-xs text-slate-300 font-medium block mb-1.5">Descrição</label>
          <input
            id="exp-desc"
            type="text"
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Ex.: Aluguel do galpão, Conta Light, Compra de vareta…"
            className="w-full px-4 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-600 outline-none focus:border-white/40"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="exp-cat" className="text-xs text-slate-300 font-medium block mb-1.5">Categoria</label>
            <select
              id="exp-cat"
              value={category}
              onChange={e => setCategory(e.target.value)}
              className="w-full px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white outline-none focus:border-white/40"
            >
              {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="exp-pay" className="text-xs text-slate-300 font-medium block mb-1.5">Forma de pagamento</label>
            <select
              id="exp-pay"
              value={paymentMethod}
              onChange={e => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white outline-none focus:border-white/40"
            >
              {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="exp-amount" className="text-xs text-slate-300 font-medium block mb-1.5">Valor total (R$)</label>
            <input
              id="exp-amount"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              placeholder="0,00"
              className="w-full px-4 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-lg font-mono font-bold text-white placeholder-slate-600 outline-none focus:border-white/40"
            />
          </div>
          <div>
            <label htmlFor="exp-first-due" className="text-xs text-slate-300 font-medium block mb-1.5">
              {installments > 1 ? 'Vencimento da 1ª parcela' : 'Vencimento'}
            </label>
            <input
              id="exp-first-due"
              type="date"
              value={firstDueDate}
              onChange={e => setFirstDueDate(e.target.value)}
              className="w-full px-4 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white outline-none focus:border-white/40"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="exp-installments" className="text-xs text-slate-300 font-medium">Parcelas</label>
            <span className="text-[11px] font-mono text-slate-400">
              {installments > 1 && parseFloat(amount) > 0
                ? `${installments}x de ${brl(installmentValue)}`
                : 'À vista'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="exp-installments"
              type="range"
              min={1}
              max={48}
              step={1}
              value={installments}
              onChange={e => setInstallments(parseInt(e.target.value, 10))}
              className="flex-1 accent-white"
              aria-label="Quantidade de parcelas"
            />
            <input
              type="number"
              min={1}
              max={48}
              value={installments}
              onChange={e => setInstallments(Math.min(48, Math.max(1, parseInt(e.target.value, 10) || 1)))}
              className="w-16 px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-center font-mono font-bold text-white outline-none focus:border-white/40"
              aria-label="Número de parcelas"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {[1, 2, 3, 6, 10, 12, 24].map(n => (
              <button
                key={n}
                type="button"
                onClick={() => setInstallments(n)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                  installments === n
                    ? 'bg-white text-[#0B1120] border-white'
                    : 'bg-slate-800/60 text-slate-300 border-slate-700 hover:border-white/40 hover:text-white'
                }`}
              >
                {n === 1 ? 'À vista' : `${n}x`}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="exp-notes" className="text-xs text-slate-300 font-medium block mb-1.5">Observações <span className="text-slate-600">(opcional)</span></label>
          <textarea
            id="exp-notes"
            rows={2}
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Ex.: boleto vence dia 10, NF nº 1234…"
            className="w-full px-4 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-600 outline-none focus:border-white/40 resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="w-full bg-white hover:bg-slate-200 text-[#0B1120] rounded-xl py-3 font-extrabold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
        >
          {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <ReceiptText className="w-5 h-5" />}
          {isSaving ? 'Lançando…' : installments > 1 ? `Lançar ${installments} parcelas` : 'Lançar despesa'}
        </button>
      </form>

      {/* Resumo + lista de despesas */}
      <div className="xl:col-span-3 flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-3">
          <div className="glass-panel rounded-2xl p-4 border-t-4 border-t-white/70">
            <div className="flex items-center gap-1.5 text-slate-400 text-[11px] font-semibold uppercase tracking-wide">
              <Wallet className="w-4 h-4" /> A pagar
            </div>
            <div className="text-2xl font-black font-mono text-white mt-1.5">{brl(pendingTotal)}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">{pendingCount} parcela(s) pendente(s)</div>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center gap-1.5 text-slate-400 text-[11px] font-semibold uppercase tracking-wide">
              <CalendarClock className="w-4 h-4" /> Lançadas
            </div>
            <div className="text-2xl font-black font-mono text-white mt-1.5">{transactions.length}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">despesas registradas</div>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center gap-1.5 text-slate-400 text-[11px] font-semibold uppercase tracking-wide">
              <CheckCircle2 className="w-4 h-4" /> Pagas
            </div>
            <div className="text-2xl font-black font-mono text-emerald-400 mt-1.5">{paidCount}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">liquidação(ões) baixada(s)</div>
          </div>
        </div>

        <div className="glass-panel rounded-2xl border border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wide flex items-center gap-2">
              <Landmark className="w-4 h-4" /> Despesas & Parcelas
            </h3>
            <span className="text-[10px] text-slate-500 font-mono">clique em "Marcar paga" para baixar</span>
          </div>

          {loading ? (
            <div className="py-14 flex items-center justify-center text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          ) : transactions.length === 0 ? (
            <div className="py-14 text-center text-slate-500">
              <Wallet className="w-12 h-12 text-slate-700 mx-auto mb-2" strokeWidth={1.5} />
              <p className="text-sm font-semibold text-slate-300">Nenhuma despesa lançada</p>
              <p className="text-xs mt-1">Use o formulário ao lado. Despesas parceladas viram várias parcelas mensais automaticamente.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-800/80 max-h-[520px] overflow-y-auto">
              {transactions.map(tx => (
                <li key={tx.id} className="px-5 py-3 flex items-center gap-3 hover:bg-white/[0.03] transition-colors">
                  <div className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center shrink-0 border ${
                    tx.status === 'paid' ? 'border-emerald-800 bg-emerald-950/40' : 'border-slate-700 bg-slate-900'
                  }`}>
                    <span className="text-[9px] uppercase text-slate-500 leading-none">{new Date(tx.due_date + 'T00:00:00').toLocaleDateString('pt-BR', { month: 'short' })}</span>
                    <span className="text-base font-black text-white leading-tight">{new Date(tx.due_date + 'T00:00:00').getDate()}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-white truncate">{tx.description}</p>
                      {tx.installment_total ? (
                        <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-white/10 border border-white/15 text-slate-200 shrink-0">
                          {tx.installment_number}/{tx.installment_total}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      {tx.category}{tx.payment_method ? ` · ${tx.payment_method}` : ''} · vence {formatDate(tx.due_date)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-bold text-sm text-white">{brl(Number(tx.amount))}</p>
                    {tx.status === 'paid' ? (
                      <span className="text-[10px] font-bold uppercase text-emerald-400">Paga</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => markPaid(tx.id)}
                        className="text-[10px] font-bold uppercase text-[#0B1120] bg-white hover:bg-slate-200 transition-colors rounded-full px-2.5 py-1 mt-0.5"
                      >
                        Marcar paga
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

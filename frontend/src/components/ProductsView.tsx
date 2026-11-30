import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';
import { Product } from '../types';
import {
  Tags,
  Plus,
  Search,
  Loader2,
  Pencil,
  Trash2,
  Check,
  X,
  AlertCircle,
  PackageOpen,
  Calculator,
  Save
} from 'lucide-react';

interface ProductsViewProps {
  onProductsChanged?: () => void;
}

const COMMON_CATEGORIES = ['Pipa Raia', 'Pipa Biquinho', 'Pipa Combate', 'Pipa Cobra', 'Carretilha', 'Linha', 'Acessórios', 'Kit', 'Outros'];

const brl = (v: number) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const parseNum = (v: string) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return isNaN(n) ? null : n;
};

const blankForm = {
  id: null as number | null,
  code: '',
  barcode: '',
  name: '',
  category: COMMON_CATEGORIES[0],
  description: '',
  cost: '',
  price: '',
  margin: '',
  stock_qty: '',
  min_stock: '0',
};

export const ProductsView: React.FC<ProductsViewProps> = ({ onProductsChanged }) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('Todos');
  const [form, setForm] = useState({ ...blankForm });
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/products');
      const data = await res.json().catch(() => []);
      setProducts(Array.isArray(data) ? data : []);
    } catch {
      setProducts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const categories = useMemo(
    () => Array.from(new Set(products.map(p => p.category))).sort((a, b) => a.localeCompare(b)),
    [products]
  );

  const filtered = products.filter(p =>
    (categoryFilter === 'Todos' || p.category === categoryFilter) &&
    (!searchTerm.trim() ||
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.barcode || '').includes(searchTerm) ||
      (p.code || '').toLowerCase().includes(searchTerm.toLowerCase()))
  );

  // ---------- Pricing: custo / preço / margem (triangle calc) ----------
  const setCost = (v: string) => {
    const cost = parseNum(v);
    const price = parseNum(form.price);
    let margin = form.margin;
    if (cost !== null && price !== null && price > 0) {
      margin = Math.max(0, Math.min(99, ((price - cost) / price) * 100)).toFixed(1);
    }
    setForm(f => ({ ...f, cost: v, margin }));
  };

  const setPrice = (v: string) => {
    const price = parseNum(v);
    const cost = parseNum(form.cost);
    let margin = form.margin;
    if (price !== null && cost !== null && price > 0) {
      margin = Math.max(0, Math.min(99, ((price - cost) / price) * 100)).toFixed(1);
    }
    setForm(f => ({ ...f, price: v, margin }));
  };

  const setMargin = (v: string) => {
    const margin = parseNum(v);
    const cost = parseNum(form.cost);
    let price = form.price;
    if (margin !== null && cost !== null && margin >= 0 && margin < 100) {
      price = (cost / (1 - margin / 100)).toFixed(2);
    }
    setForm(f => ({ ...f, margin: v, price }));
  };

  const resetForm = () => {
    setForm({ ...blankForm });
    setFeedback(null);
  };

  const startEdit = (p: Product) => {
    const cost = Number(p.cost_price || 0);
    const price = Number(p.price || 0);
    const margin = price > 0 ? (((price - cost) / price) * 100).toFixed(1) : '';
    setForm({
      id: p.id,
      code: p.code || '',
      barcode: p.barcode || '',
      name: p.name || '',
      category: p.category || COMMON_CATEGORIES[0],
      description: p.description || '',
      cost: cost ? String(cost) : '',
      price: price ? String(price) : '',
      margin,
      stock_qty: String(p.stock_qty ?? 0),
      min_stock: String(p.min_stock ?? 0),
    });
    setFeedback(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const price = parseNum(form.price);
    if (!form.name.trim() || !form.category.trim()) {
      setFeedback({ kind: 'error', text: 'Nome e categoria são obrigatórios.' });
      return;
    }
    if (price === null || price < 0) {
      setFeedback({ kind: 'error', text: 'Informe um preço de venda válido (0,00 ou mais).' });
      return;
    }
    setIsSaving(true);
    const payload = {
      code: form.code.trim() || undefined,
      barcode: form.barcode.trim() || undefined,
      name: form.name.trim(),
      category: form.category.trim(),
      description: form.description.trim() || null,
      price,
      cost_price: parseNum(form.cost) ?? 0,
      stock_qty: Math.max(0, parseInt(form.stock_qty || '0', 10) || 0),
      min_stock: Math.max(0, parseInt(form.min_stock || '0', 10) || 0),
    };
    try {
      const isEdit = form.id !== null;
      const res = await apiFetch(isEdit ? `/api/products/${form.id}` : '/api/products', {
        method: isEdit ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const validation = data?.errors ? Object.values(data.errors).flat()[0] : null;
        throw new Error((validation as string) || data?.message || 'Não foi possível salvar o produto.');
      }
      setFeedback({ kind: 'ok', text: isEdit ? 'Produto atualizado.' : 'Produto cadastrado no catálogo.' });
      resetForm();
      await load();
      onProductsChanged?.();
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Erro de comunicação com o servidor.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (p: Product) => {
    const ok = window.confirm(`Excluir “${p.name}” do catálogo?\nSe houver vendas vinculadas, a exclusão é bloqueada e você pode zerar o estoque em vez disso.`);
    if (!ok) return;
    try {
      const res = await apiFetch(`/api/products/${p.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Não foi possível excluir.');
      await load();
      onProductsChanged?.();
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Erro ao excluir.' });
    }
  };

  const costNum = parseNum(form.cost);
  const priceNum = parseNum(form.price);
  const profitPerUnit = costNum !== null && priceNum !== null ? Math.max(0, priceNum - costNum) : null;
  const markup = costNum && priceNum && costNum > 0 ? priceNum / costNum : null;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 items-start">
      {/* Listagem */}
      <div className="xl:col-span-3 flex flex-col gap-4">
        <div className="glass-panel p-4 rounded-2xl flex flex-col sm:flex-row gap-3 sm:items-center border-t-4 border-t-white/70">
          <div className="flex items-center gap-2 shrink-0">
            <div className="p-2 bg-white/5 rounded-xl text-slate-100"><Tags className="w-5 h-5" /></div>
            <div>
              <h2 className="text-lg font-extrabold text-white leading-tight">Produtos & Pricing</h2>
              <p className="text-[11px] text-slate-400">{products.length} produto(s) no catálogo</p>
            </div>
          </div>
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Buscar por nome, código ou código de barras…"
              className="w-full pl-9 pr-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-600 outline-none focus:border-white/40"
            />
          </div>
          <button
            type="button"
            onClick={resetForm}
            className="bg-white hover:bg-slate-200 text-[#0B1120] px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" /> Novo produto
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {['Todos', ...categories].map(cat => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap border transition-all ${
                categoryFilter === cat
                  ? 'bg-white text-[#0B1120] border-white'
                  : 'bg-slate-800/60 text-slate-300 border-slate-700 hover:border-white/40 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-16 flex items-center justify-center text-slate-500"><Loader2 className="w-6 h-6 animate-spin" /></div>
        ) : filtered.length === 0 ? (
          <div className="glass-panel rounded-2xl py-16 flex flex-col items-center text-center text-slate-500">
            <PackageOpen className="w-14 h-14 text-slate-700 mb-3" strokeWidth={1.5} />
            <p className="text-base font-semibold text-slate-300">
              {products.length === 0 ? 'Catálogo vazio — vamos cadastrar o real da loja?' : 'Nada encontrado com esse filtro.'}
            </p>
            <p className="text-xs mt-1 max-w-sm">Use o formulário ao lado: custo, preço e margem se ajustam automaticamente.</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-2 max-h-[560px] overflow-y-auto pr-1">
            {filtered.map(p => {
              const cost = Number(p.cost_price || 0);
              const price = Number(p.price || 0);
              const margin = price > 0 ? ((price - cost) / price) * 100 : 0;
              const lowStock = (p.stock_qty ?? 0) <= (p.min_stock ?? 0);
              return (
                <li
                  key={p.id}
                  className="glass-panel rounded-2xl px-4 py-3 flex items-center gap-3 border border-slate-800 hover:border-white/25 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-sm text-white truncate">{p.name}</p>
                      {lowStock && (
                        <span className="text-[9px] font-bold uppercase text-red-300 bg-red-950/60 border border-red-800 rounded px-1.5 py-0.5 shrink-0">
                          Estoque baixo
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 font-mono truncate">
                      {p.code} · {p.barcode} · {p.category} · {p.stock_qty} un (mín. {p.min_stock})
                    </p>
                    <p className="text-[10px] text-slate-500 font-mono mt-0.5">custo {brl(cost)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-black text-lg text-white leading-none">{brl(price)}</p>
                    <span className={`inline-block mt-1 text-[10px] font-bold font-mono px-2 py-0.5 rounded-full border ${
                      margin >= 40 ? 'text-emerald-300 border-emerald-800 bg-emerald-950/50'
                      : margin >= 15 ? 'text-slate-200 border-white/15 bg-white/5'
                      : 'text-red-300 border-red-800 bg-red-950/50'
                    }`}>
                      margem {margin.toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(p)}
                      title="Editar produto"
                      className="p-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-300 hover:text-white hover:border-white/40 transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p)}
                      title="Excluir produto"
                      className="p-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-500 hover:text-red-300 hover:border-red-800 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Editor + calculadora de preço */}
      <form onSubmit={handleSubmit} className="xl:col-span-2 glass-panel rounded-2xl p-5 flex flex-col gap-4 xl:sticky xl:top-24">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-white flex items-center gap-2">
            <Calculator className="w-5 h-5 text-slate-200" />
            {form.id !== null ? 'Editar produto' : 'Cadastrar produto'}
          </h3>
          {form.id !== null && (
            <button type="button" onClick={resetForm} className="text-slate-500 hover:text-white transition-colors p-1" title="Descartar alterações">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {feedback && (
          <div className={`text-xs px-3 py-2.5 rounded-xl flex items-start gap-2 border ${
            feedback.kind === 'ok' ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200' : 'bg-red-950/60 border-red-500/40 text-red-200'
          }`}>
            {feedback.kind === 'ok' ? <Check className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="pv-code" className="text-[11px] text-slate-400 block mb-1">Código interno</label>
            <input id="pv-code" type="text" value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value }))} placeholder="auto: PROD-0001" className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono outline-none focus:border-white/40" />
          </div>
          <div>
            <label htmlFor="pv-barcode" className="text-[11px] text-slate-400 block mb-1">Código de barras</label>
            <input id="pv-barcode" type="text" value={form.barcode} onChange={e => setForm(f => ({ ...f, barcode: e.target.value }))} placeholder="auto" className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono outline-none focus:border-white/40" />
          </div>
        </div>

        <div>
          <label htmlFor="pv-name" className="text-[11px] text-slate-400 block mb-1">Nome do produto *</label>
          <input id="pv-name" type="text" autoFocus value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Ex.: Pipa Raia 40cm Preta TF" className="w-full px-4 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm font-semibold text-white placeholder-slate-600 outline-none focus:border-white/40" />
        </div>

        <div>
          <label htmlFor="pv-category" className="text-[11px] text-slate-400 block mb-1">Categoria *</label>
          <input id="pv-category" type="text" list="tf-categories" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} className="w-full px-4 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white outline-none focus:border-white/40" />
          <datalist id="tf-categories">
            {[...new Set([...COMMON_CATEGORIES, ...categories])].map(c => <option key={c} value={c} />)}
          </datalist>
        </div>

        <div>
          <label htmlFor="pv-desc" className="text-[11px] text-slate-400 block mb-1">Descrição</label>
          <input id="pv-desc" type="text" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Resumo para a etiqueta/cupom" className="w-full px-4 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-600 outline-none focus:border-white/40" />
        </div>

        {/* Pricing triangle */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">Precificação — edite custo, preço ou margem</p>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label htmlFor="pv-cost" className="text-[10px] text-slate-500 block mb-1">Custo (R$)</label>
              <input id="pv-cost" type="number" min="0" step="0.01" inputMode="decimal" value={form.cost} onChange={e => setCost(e.target.value)} placeholder="0,00" className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm font-mono font-bold text-white outline-none focus:border-white/40" />
            </div>
            <div>
              <label htmlFor="pv-price" className="text-[10px] text-slate-500 block mb-1">Preço de venda (R$)</label>
              <input id="pv-price" type="number" min="0" step="0.01" inputMode="decimal" required value={form.price} onChange={e => setPrice(e.target.value)} placeholder="0,00" className="w-full px-2.5 py-2 bg-slate-900 border border-white/25 rounded-lg text-base font-mono font-black text-white outline-none focus:border-white/50" />
            </div>
            <div>
              <label htmlFor="pv-margin" className="text-[10px] text-slate-500 block mb-1">Margem (%)</label>
              <input id="pv-margin" type="number" min="0" max="99" step="0.5" inputMode="decimal" value={form.margin} onChange={e => setMargin(e.target.value)} placeholder="0" className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm font-mono font-bold text-emerald-300 outline-none focus:border-white/40" />
            </div>
          </div>
          <p className="text-[10px] text-slate-500 font-mono mt-2">
            {profitPerUnit !== null ? <>Lucro/unidade: <span className="text-slate-200 font-bold">{brl(profitPerUnit)}</span></> : 'Preencha custo e preço para ver o lucro.'}
            {markup !== null && <> · Markup: <span className="text-slate-200 font-bold">{markup.toFixed(2)}x</span></>}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="pv-stock" className="text-[11px] text-slate-400 block mb-1">Estoque atual (un)</label>
            <input id="pv-stock" type="number" min="0" step="1" value={form.stock_qty} onChange={e => setForm(f => ({ ...f, stock_qty: e.target.value }))} className="w-full px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm font-mono font-bold text-white outline-none focus:border-white/40" />
          </div>
          <div>
            <label htmlFor="pv-minstock" className="text-[11px] text-slate-400 block mb-1">Estoque mínimo (alerta)</label>
            <input id="pv-minstock" type="number" min="0" step="1" value={form.min_stock} onChange={e => setForm(f => ({ ...f, min_stock: e.target.value }))} className="w-full px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm font-mono text-white outline-none focus:border-white/40" />
          </div>
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="w-full bg-white hover:bg-slate-200 text-[#0B1120] rounded-xl py-3 font-extrabold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
        >
          {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
          {isSaving ? 'Salvando…' : form.id !== null ? 'Salvar alterações' : 'Adicionar ao catálogo'}
        </button>
      </form>
    </div>
  );
};

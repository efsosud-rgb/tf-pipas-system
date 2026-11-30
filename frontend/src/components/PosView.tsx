import React, { useState, useEffect, useRef } from 'react';
import { Product, CartItem, SaleReceipt } from '../types';
import { apiFetch } from '../lib/api';
import { NfceThermalReceipt } from './NfceThermalReceipt';
import {
  Barcode,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  QrCode,
  CreditCard,
  Banknote,
  Search,
  Check,
  ReceiptText,
  AlertCircle,
  Keyboard,
  RotateCcw,
  Tag,
  PackageOpen,
  Pause,
  ArchiveRestore,
  X
} from 'lucide-react';

type PaymentMethodKey = 'pix' | 'credit_card' | 'debit_card' | 'cash';
interface PaymentRow { id: string; method: PaymentMethodKey; amount: string }

const PAYMENT_METHOD_OPTIONS: Array<{ value: PaymentMethodKey; label: string; icon: React.ReactNode }> = [
  { value: 'pix', label: 'PIX', icon: <QrCode className="w-5 h-5 text-emerald-400" /> },
  { value: 'credit_card', label: 'Cartão de Crédito', icon: <CreditCard className="w-5 h-5 text-blue-400" /> },
  { value: 'debit_card', label: 'Cartão de Débito', icon: <CreditCard className="w-5 h-5 text-slate-200" /> },
  { value: 'cash', label: 'Dinheiro', icon: <Banknote className="w-5 h-5 text-emerald-400" /> },
];

const round2 = (n: number) => Math.round(n * 100) / 100;
let paymentRowSeq = 0;
const newPaymentRow = (method: PaymentMethodKey = 'pix'): PaymentRow => ({
  id: `pay-${++paymentRowSeq}-${Date.now()}`,
  method,
  amount: '',
});

interface PosViewProps {
  products: Product[];
  onSaleComplete: () => void;
}

export const PosView: React.FC<PosViewProps> = ({ products, onSaleComplete }) => {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('Todos');
  const [discount, setDiscount] = useState<number>(0);
  // Pagamento misto: uma lista de formas parciais (ex.: dinheiro + débito).
  const [payments, setPayments] = useState<PaymentRow[]>([newPaymentRow('pix')]);
  const [cashReceived, setCashReceived] = useState<string>('');
  const [customerName, setCustomerName] = useState('Consumidor Balcão RJ');
  const [customerCpf, setCustomerCpf] = useState('');
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [receipt, setReceipt] = useState<SaleReceipt | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [parked, setParked] = useState<Array<{ id: string; items: CartItem[]; discount: number; at: Date }>>([]);
  const [showParked, setShowParked] = useState(false);

  const barcodeInputRef = useRef<HTMLInputElement>(null);

  // Focus barcode input on mount and F9
  useEffect(() => {
    barcodeInputRef.current?.focus();
  }, []);

  // Hotkeys de Balcão (F2, F4, F8, F9, F12)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        if (cart.length > 0) openCheckout();
      } else if (e.key === 'F4') {
        e.preventDefault();
        if (cart.length > 0) {
          // Remove o último item do carrinho
          setCart(prev => prev.slice(0, prev.length - 1));
        }
      } else if (e.key === 'F8') {
        e.preventDefault();
        setShowDiscountModal(prev => !prev);
      } else if (e.key === 'F6') {
        e.preventDefault();
        parkSale();
      } else if (e.key === 'F9') {
        e.preventDefault();
        barcodeInputRef.current?.focus();
      } else if (e.key === 'F12') {
        e.preventDefault();
        if (showCheckoutModal && !isProcessing) {
          handleConfirmCheckout();
        } else if (cart.length > 0) {
          openCheckout();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cart, showCheckoutModal, isProcessing]);

  const subtotal = cart.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0);
  const hasCustomPrice = cart.some(item => Number(item.unitPrice.toFixed(2)) !== Number(Number(item.product.price).toFixed(2)));
  const total = Math.max(0, subtotal - discount);

  const rowValues = payments.map(r => round2(parseFloat(r.amount) || 0));
  const allocated = round2(rowValues.reduce((a, b) => a + b, 0));
  const remaining = round2(total - allocated);
  const cashApplied = round2(payments.reduce((acc, r, i) => acc + (r.method === 'cash' ? rowValues[i] : 0), 0));
  const pixAmount = round2(payments.reduce((acc, r, i) => acc + (r.method === 'pix' ? rowValues[i] : 0), 0));
  const cashReceivedEff = cashReceived.trim() === '' ? cashApplied : round2(parseFloat(cashReceived) || 0);
  const changeDue = cashApplied > 0 ? Math.max(0, round2(cashReceivedEff - cashApplied)) : 0;

  const parkSale = () => {
    if (cart.length === 0) return;
    setParked(prev => [...prev, { id: Math.random().toString(36).slice(2), items: cart, discount, at: new Date() }].slice(-6));
    setCart([]);
    setDiscount(0);
    setErrorMessage('');
  };

  const recallSale = (id: string) => {
    const target = parked.find(p => p.id === id);
    if (!target) return;
    if (cart.length > 0 && !window.confirm('O carrinho atual será substituído pela venda segurada. Continuar?')) return;
    setCart(target.items);
    setDiscount(target.discount);
    setParked(prev => prev.filter(p => p.id !== id));
    setShowParked(false);
    setErrorMessage('');
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;

    const found = products.find(
      p => p.barcode === barcodeInput.trim() || p.code.toLowerCase() === barcodeInput.trim().toLowerCase()
    );

    if (found) {
      addToCart(found);
      setBarcodeInput('');
      setErrorMessage('');
    } else {
      setErrorMessage(`Item não encontrado para o código: ${barcodeInput}`);
    }
  };

  const addToCart = (product: Product) => {
    if (product.stock_qty <= 0) {
      setErrorMessage(`Atenção: Produto ${product.name} está esgotado no estoque!`);
      return;
    }

    setCart(prev => {
      const existing = prev.find(i => i.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock_qty) {
          setErrorMessage(`Estoque máximo atingido (${product.stock_qty} un) para este item!`);
          return prev;
        }
        return prev.map(i =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { product, quantity: 1, unitPrice: Number(product.price) }];
    });
  };

  const updateQuantity = (productId: number, qty: number) => {
    if (qty <= 0) {
      removeFromCart(productId);
      return;
    }
    const product = products.find(p => p.id === productId);
    if (product && qty > product.stock_qty) {
      setErrorMessage(`Limite de estoque: apenas ${product.stock_qty} disponíveis.`);
      return;
    }
    setCart(prev =>
      prev.map(item =>
        item.product.id === productId ? { ...item, quantity: qty } : item
      )
    );
  };

  const removeFromCart = (productId: number) => {
    setCart(prev => prev.filter(item => item.product.id !== productId));
  };

  // Altera o preço unitário do item apenas nesta venda (não altera o preço de tabela do produto)
  const updateUnitPrice = (productId: number, price: number) => {
    const safe = isNaN(price) ? 0 : Math.max(0, Math.round(price * 100) / 100);
    setCart(prev =>
      prev.map(item =>
        item.product.id === productId ? { ...item, unitPrice: safe } : item
      )
    );
  };

  const resetUnitPrice = (productId: number) => {
    setCart(prev =>
      prev.map(item =>
        item.product.id === productId ? { ...item, unitPrice: Number(item.product.price) } : item
      )
    );
  };

  const setRowAmount = (id: string, value: string) =>
    setPayments(prev => prev.map(r => (r.id === id ? { ...r, amount: value } : r)));
  const setRowMethod = (id: string, method: PaymentMethodKey) =>
    setPayments(prev => prev.map(r => (r.id === id ? { ...r, method } : r)));
  const addRow = () =>
    setPayments(prev => (prev.length >= 4 ? prev : [...prev, newPaymentRow('cash')]));
  const removeRow = (id: string) =>
    setPayments(prev => prev.filter(r => r.id !== id));
  const applyRemainder = () =>
    setPayments(prev => {
      if (prev.length === 0) return prev;
      const values = prev.map(r => round2(parseFloat(r.amount) || 0));
      const sum = round2(values.reduce((a, b) => a + b, 0));
      const rem = round2(total - sum);
      if (Math.abs(rem) <= 0.009) return prev;
      const idx = prev.length - 1;
      const next = [...prev];
      const cur = round2(parseFloat(next[idx].amount) || 0);
      next[idx] = { ...next[idx], amount: Math.max(0, round2(cur + rem)).toFixed(2) };
      return next;
    });

  const openCheckout = () => {
    // Pré-preenche a forma única (geralmente PIX) com o total; continua editável.
    setPayments(prev =>
      prev.length === 1 && prev[0].amount.trim() === ''
        ? [{ ...prev[0], amount: total.toFixed(2) }]
        : prev
    );
    setShowCheckoutModal(true);
  };

  const handleConfirmCheckout = async () => {
    setIsProcessing(true);
    setErrorMessage('');

    const cleaned = payments
      .map(r => ({ method: r.method, amount: round2(parseFloat(r.amount) || 0) }))
      .filter(r => r.amount > 0);

    if (cleaned.length === 0) {
      setErrorMessage('Informe ao menos uma forma de pagamento com valor.');
      setIsProcessing(false);
      return;
    }
    const sum = round2(cleaned.reduce((a, r) => a + r.amount, 0));
    if (Math.abs(sum - total) > 0.01) {
      setErrorMessage(
        `A soma das formas de pagamento (R$ ${sum.toFixed(2)}) deve ser igual ao total (R$ ${total.toFixed(2)}). ` +
        (sum < total ? `Falta R$ ${(total - sum).toFixed(2)}.` : `Excede R$ ${(sum - total).toFixed(2)}.`)
      );
      setIsProcessing(false);
      return;
    }

    try {
      const response = await apiFetch('/api/pos/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map(i => ({ product_id: i.product.id, quantity: i.quantity, unit_price: i.unitPrice })),
          payment_method: cleaned.length === 1 ? cleaned[0].method : 'mixed',
          payments: cleaned,
          ...(cashApplied > 0 ? { cash_received: cashReceivedEff } : {}),
          amount_paid: round2(total + changeDue),
          discount: discount,
          customer_name: customerName || 'Consumidor Final',
          customer_cpf: customerCpf || null
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || data.message || 'Falha ao processar checkout');
      }

      setReceipt(data.sale);
      setCart([]);
      setDiscount(0);
      setPayments([newPaymentRow('pix')]);
      setCashReceived('');
      setShowCheckoutModal(false);
      onSaleComplete();
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro de comunicação com o servidor de PDV');
    } finally {
      setIsProcessing(false);
    }
  };

  const categories = Array.from(new Set(products.map(p => p.category))).sort((a, b) => a.localeCompare(b));
  const filteredProducts = products.filter(p =>
    (activeCategory === 'Todos' || p.category === activeCategory) && (
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.barcode.includes(searchTerm)
    )
  );

  return (
    <div className="flex flex-col lg:flex-row gap-6 w-full">
      {/* Coluna Esquerda: Catálogo Rápido e Scanner de Código de Barras */}
      <div className="flex-1 flex flex-col gap-4">
        {/* Barra de Atalhos e Scanner USB */}
        <div className="glass-panel p-4 rounded-2xl flex flex-col sm:flex-row gap-4 items-center justify-between border-l-4 border-l-white/70">
          <form onSubmit={handleBarcodeSubmit} className="flex-1 flex items-center gap-2 w-full">
            <div className="relative flex-1">
              <Barcode className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-100" />
              <input
                ref={barcodeInputRef}
                type="text"
                placeholder="Escaneie ou digite o código de barras (F9)..."
                value={barcodeInput}
                onChange={e => setBarcodeInput(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-slate-900/90 border border-slate-700 rounded-xl text-white placeholder-slate-400 focus:outline-none focus:border-white/40 font-mono text-sm"
              />
            </div>
            <button
              type="submit"
              className="bg-white hover:bg-slate-200 text-[#0B1120] px-5 py-2.5 rounded-xl font-bold text-sm transition-all shadow-md shrink-0"
            >
              Adicionar
            </button>
          </form>

          {/* Hotkeys Badges */}
          <div className="hidden xl:flex items-center gap-2 text-[11px] text-slate-400">
            <span className="flex items-center gap-1 bg-slate-800/80 px-2 py-1 rounded border border-slate-700">
              <Keyboard className="w-3 h-3 text-red-400" /> F2 Checkout
            </span>
            <span className="bg-slate-800/80 px-2 py-1 rounded border border-slate-700">F4 Cancelar</span>
            <span className="bg-slate-800/80 px-2 py-1 rounded border border-slate-700">F6 Segurar</span>
            <span className="bg-slate-800/80 px-2 py-1 rounded border border-slate-700">F8 Desconto</span>
            <span className="bg-slate-800/80 px-2 py-1 rounded border border-slate-700">F9 Scanner</span>
            <span className="bg-slate-800/80 px-2 py-1 rounded border border-slate-700 text-slate-200 font-semibold">F12 Emitir NFC-e</span>
          </div>
        </div>

        {errorMessage && (
          <div className="bg-red-950/80 border border-red-500/50 text-red-200 p-3 rounded-xl flex items-center gap-2 text-sm">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Busca por texto e Catálogo de Produtos em Cards */}
        <div className="glass-panel p-4 rounded-2xl flex-1 flex flex-col">
          <div className="flex items-center justify-between mb-4 gap-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Pesquisar raia, biquinho, combate, carretilha..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-white/40"
              />
            </div>
            <span className="text-xs text-slate-400">{filteredProducts.length} itens no catálogo</span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-3 no-scrollbar">
            {['Todos', ...categories].map(cat => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap border transition-all ${
                  activeCategory === cat
                    ? 'bg-white text-[#0B1120] border-white'
                    : 'bg-slate-800/60 text-slate-300 border-slate-700/70 hover:text-white hover:border-white/40'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                {cat}
              </button>
            ))}
          </div>

          {filteredProducts.length === 0 && (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12 text-slate-500">
              <PackageOpen className="w-14 h-14 text-slate-700 mb-3" strokeWidth={1.5} />
              <p className="text-base font-semibold text-slate-300">Catálogo vazio</p>
              <p className="text-xs mt-1 max-w-sm">
                {products.length === 0
                  ? 'Nenhum produto cadastrado ainda. Use a aba “Produtos & Pricing” para cadastrar o catálogo real da loja.'
                  : 'Nenhum item encontrado para este filtro. Troque a categoria ou limpe a busca.'}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 overflow-y-auto max-h-[520px] pr-1">
            {filteredProducts.map(product => {
              const inStock = product.stock_qty > 0;
              return (
                <div
                  key={product.id}
                  onClick={() => inStock && addToCart(product)}
                  className={`p-4 rounded-2xl border-2 transition-all flex flex-col justify-between min-h-[140px] ${
                    inStock
                      ? 'bg-slate-800/40 border-slate-700/80 hover:border-white/25 hover:bg-slate-800/80 cursor-pointer'
                      : 'bg-red-950/20 border-red-900/40 opacity-60 cursor-not-allowed'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-1 mb-1">
                      <span className="text-[11px] font-extrabold uppercase tracking-widest text-slate-100">
                        {product.category}
                      </span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-medium ${
                        inStock ? 'bg-emerald-950 text-emerald-300 border border-emerald-800' : 'bg-red-950 text-red-400'
                      }`}>
                        {product.stock_qty} un
                      </span>
                    </div>
                    <h3 className="font-extrabold text-base text-white line-clamp-1 leading-snug mt-0.5">{product.name}</h3>
                    <p className="text-xs text-slate-400 line-clamp-2 mt-0.5">{product.description}</p>
                  </div>

                  <div className="mt-3 flex items-center justify-between pt-2 border-t border-slate-700/40">
                    <span className="font-mono text-xs text-slate-400">{product.barcode}</span>
                    <span className="text-2xl font-black text-white font-mono tracking-tight">
                      R$ {Number(product.price).toFixed(2)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Coluna Direita: Carrinho Transacional e Fechamento */}
      <div className="w-full lg:w-[420px] flex flex-col gap-4">
        <div className="glass-panel p-5 rounded-2xl flex flex-col flex-1 border-t-4 border-t-white/25 shadow-xl">
          <div className="flex items-center justify-between pb-3 border-b border-slate-700">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-slate-100" />
              <h2 className="font-bold text-lg text-white">Carrinho PDV</h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={parkSale}
                disabled={cart.length === 0}
                title="Segurar venda (F6): guarda o carrinho e libera o caixa"
                className="p-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-300 hover:text-white hover:border-white/40 transition-colors disabled:opacity-30"
              >
                <Pause className="w-4 h-4" />
              </button>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowParked(v => !v)}
                  title="Recuperar venda segurada"
                  className="p-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-300 hover:text-white hover:border-white/40 transition-colors relative"
                >
                  <ArchiveRestore className="w-4 h-4" />
                  {parked.length > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-white text-[#0B1120] text-[10px] font-black flex items-center justify-center border border-[#0B1120]">
                      {parked.length}
                    </span>
                  )}
                </button>
                {showParked && (
                  <div className="absolute right-0 top-11 z-30 w-80 glass-panel rounded-2xl border border-slate-700 shadow-2xl overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-slate-300">Vendas seguradas</span>
                      <button type="button" onClick={() => setShowParked(false)} className="text-slate-500 hover:text-white"><X className="w-4 h-4" /></button>
                    </div>
                    {parked.length === 0 ? (
                      <p className="px-4 py-5 text-xs text-slate-500 text-center">Nenhuma venda segurada. Clique em ⏸ ou pressione F6 para segurar o carrinho atual.</p>
                    ) : (
                      <ul className="divide-y divide-slate-800 max-h-64 overflow-y-auto">
                        {parked.map(p => {
                          const total = p.items.reduce((a, i) => a + i.unitPrice * i.quantity, 0) - p.discount;
                          const units = p.items.reduce((a, i) => a + i.quantity, 0);
                          return (
                            <li key={p.id}>
                              <button type="button" onClick={() => recallSale(p.id)} className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-white/5 transition-colors text-left">
                                <span className="text-[11px] font-mono text-slate-500 w-12 shrink-0">{p.at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                                <span className="flex-1 min-w-0">
                                  <span className="block text-xs font-semibold text-white truncate">{p.items[0]?.product.name}{p.items.length > 1 ? ` +${p.items.length - 1}` : ''}</span>
                                  <span className="block text-[10px] text-slate-500">{units} un · R$ {Math.max(0, total).toFixed(2)}</span>
                                </span>
                                <span className="text-[10px] font-bold text-slate-200 uppercase">Recuperar</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>
              <span className="bg-slate-800/80 text-slate-200 text-xs px-2.5 py-1 rounded-full font-semibold border border-white/10">
                {cart.reduce((a, b) => a + b.quantity, 0)} itens
              </span>
            </div>
          </div>

          {/* Lista de Itens do Carrinho */}
          <div className="flex-1 overflow-y-auto py-3 space-y-2.5 min-h-[250px] max-h-[380px]">
            {cart.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-500 text-center py-10">
                <Barcode className="w-12 h-12 text-slate-600 mb-2 stroke-[1.5]" />
                <p className="text-sm">Carrinho vazio</p>
                <p className="text-xs text-slate-600">Escaneie um código ou clique nos produtos</p>
              </div>
            ) : (
              cart.map(item => (
                <div
                  key={item.product.id}
                  className="bg-slate-900/80 border border-slate-800 p-2.5 rounded-xl flex items-center justify-between gap-2"
                >
                  <div className="flex-1 min-w-0">
                    <h4 className="font-medium text-xs text-white truncate">{item.product.name}</h4>
                    <div className="flex items-center gap-1 mt-0.5">
                      <span className="text-[10px] text-slate-500 font-mono">R$</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={item.unitPrice}
                        onClick={e => e.stopPropagation()}
                        onFocus={e => e.target.select()}
                        onChange={e => updateUnitPrice(item.product.id, e.target.valueAsNumber)}
                        title="Alterar preço apenas nesta venda"
                        className={`w-20 px-1.5 py-0.5 bg-slate-950 border rounded-md text-[11px] font-mono text-right focus:outline-none transition-colors ${
                          Number(item.unitPrice.toFixed(2)) !== Number(Number(item.product.price).toFixed(2))
                            ? 'border-white/25 text-slate-200'
                            : 'border-slate-700 text-slate-100/90 focus:border-white/25'
                        }`}
                      />
                      <span className="text-[10px] text-slate-500 font-mono">un</span>
                      {Number(item.unitPrice.toFixed(2)) !== Number(Number(item.product.price).toFixed(2)) && (
                        <button
                          type="button"
                          onClick={() => resetUnitPrice(item.product.id)}
                          title={`Restaurar preço de tabela (R$ ${Number(item.product.price).toFixed(2)})`}
                          className="p-0.5 text-slate-100 hover:text-slate-200 transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    {Number(item.unitPrice.toFixed(2)) !== Number(Number(item.product.price).toFixed(2)) && (
                      <span className="text-[9px] text-slate-400 font-mono line-through">
                        tabela R$ {Number(item.product.price).toFixed(2)}
                      </span>
                    )}
                  </div>

                  {/* Quantidade */}
                  <div className="flex items-center gap-1.5 bg-slate-800 px-2 py-1 rounded-lg border border-slate-700">
                    <button
                      onClick={() => updateQuantity(item.product.id, item.quantity - 1)}
                      className="text-slate-400 hover:text-white"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono text-xs w-5 text-center font-bold text-white">
                      {item.quantity}
                    </span>
                    <button
                      onClick={() => updateQuantity(item.product.id, item.quantity + 1)}
                      className="text-slate-400 hover:text-white"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <span className="font-bold text-xs text-white font-mono min-w-[65px] text-right">
                    R$ {(item.unitPrice * item.quantity).toFixed(2)}
                  </span>

                  <button
                    onClick={() => removeFromCart(item.product.id)}
                    className="text-slate-500 hover:text-red-400 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Resumo Financeiro */}
          <div className="pt-4 border-t border-slate-700/80 space-y-2">
            <div className="flex justify-between text-xs text-slate-300">
              <span>Subtotal:</span>
              <span className="font-mono font-semibold">R$ {subtotal.toFixed(2)}</span>
            </div>

            {discount > 0 && (
              <div className="flex justify-between text-xs text-emerald-400">
                <span>Desconto Aplicado (F8):</span>
                <span className="font-mono">- R$ {discount.toFixed(2)}</span>
              </div>
            )}

            {hasCustomPrice && (
              <div className="flex justify-between text-[10px] text-slate-300">
                <span className="flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> Itens com preço alterado nesta venda
                </span>
              </div>
            )}

            <div className="flex justify-between text-lg font-bold text-white pt-2 border-t border-slate-800">
              <span>Total a Pagar:</span>
              <span className="font-mono text-slate-100 text-xl">R$ {total.toFixed(2)}</span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                onClick={() => setShowDiscountModal(true)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 py-2 rounded-xl text-xs font-medium border border-slate-700 flex items-center justify-center gap-1.5"
              >
                Desconto (F8)
              </button>
              <button
                onClick={() => setCart([])}
                disabled={cart.length === 0}
                className="bg-red-950/40 hover:bg-red-900/60 text-red-300 py-2 rounded-xl text-xs font-medium border border-red-800/50 disabled:opacity-40"
              >
                Limpar (F4)
              </button>
            </div>

            <button
              onClick={openCheckout}
              disabled={cart.length === 0}
              className="w-full bg-white hover:bg-slate-200 text-[#0B1120] font-extrabold py-3.5 rounded-xl shadow-lg disabled:opacity-40 transition-all flex items-center justify-center gap-2 mt-2 text-sm"
            >
              <ReceiptText className="w-5 h-5" />
              Finalizar Venda & NFC-e (F2 / F12)
            </button>
          </div>
        </div>
      </div>

      {/* Modal de Desconto (F8) */}
      {showDiscountModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 w-full max-w-sm rounded-2xl p-5 shadow-2xl">
            <h3 className="font-bold text-base text-white mb-3">Aplicar Desconto Promocional</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Valor do Desconto (R$):</label>
                <input
                  type="number"
                  step="0.50"
                  min="0"
                  max={subtotal}
                  value={discount}
                  onChange={e => setDiscount(Math.min(subtotal, Math.max(0, parseFloat(e.target.value) || 0)))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setDiscount(subtotal * 0.05)}
                  className="flex-1 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-xs text-slate-200"
                >
                  5% Off
                </button>
                <button
                  onClick={() => setDiscount(subtotal * 0.10)}
                  className="flex-1 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-xs text-slate-200"
                >
                  10% Off
                </button>
                <button
                  onClick={() => setDiscount(0)}
                  className="flex-1 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-xs text-slate-300"
                >
                  Zerar
                </button>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button
                onClick={() => setShowDiscountModal(false)}
                className="bg-slate-800 hover:bg-slate-700 text-white border border-white/15 px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Checkout / Formas de Pagamento / Emissão NFC-e */}
      {showCheckoutModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden flex flex-col">
            <div className="p-5 border-b border-slate-700 bg-slate-800/80 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-lg text-white">Fechamento de Caixa - TF Pipas</h3>
                <p className="text-xs text-slate-400">SEFAZ-RJ NFC-e Modelo 65 - Emissão Homologada</p>
              </div>
              <span className="text-2xl font-mono font-bold text-slate-100">
                R$ {total.toFixed(2)}
              </span>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto max-h-[70vh]">
              {/* Formas de Pagamento — aceita uma ou mais (pagamento misto) */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                    Formas de Pagamento
                  </label>
                  <span className="text-[10px] text-slate-500 uppercase">até 4 por venda</span>
                </div>
                <div className="space-y-2">
                  {payments.map(row => (
                    <div key={row.id} className="flex items-center gap-2 bg-slate-950 p-2 rounded-xl border border-slate-800">
                      <div className="grid grid-cols-4 gap-1.5 shrink-0">
                        {PAYMENT_METHOD_OPTIONS.map(m => (
                          <button
                            key={m.value}
                            type="button"
                            title={m.label}
                            onClick={() => setRowMethod(row.id, m.value)}
                            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-lg border flex items-center justify-center transition-all ${
                              row.method === m.value
                                ? 'bg-white/10 border-white/40 shadow-md shadow-black/30'
                                : 'bg-slate-800/60 border-slate-700 hover:bg-slate-800'
                            }`}
                          >
                            {m.icon}
                          </button>
                        ))}
                      </div>
                      <div className="relative flex-1 min-w-0">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">R$</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0,00"
                          value={row.amount}
                          onChange={e => setRowAmount(row.id, e.target.value)}
                          className="w-full pl-8 pr-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-right font-mono text-sm text-white"
                        />
                      </div>
                      {payments.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRow(row.id)}
                          title="Remover forma"
                          className="p-2 text-slate-500 hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  {payments.length < 4 ? (
                    <button
                      type="button"
                      onClick={addRow}
                      className="flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 font-semibold"
                    >
                      <Plus className="w-4 h-4" /> Adicionar outra forma
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={applyRemainder}
                    title="Soma ou subtrai a diferença na última forma"
                    className="text-[11px] text-slate-400 hover:text-slate-200 underline underline-offset-2"
                  >
                    Preencher restante
                  </button>
                  <span className={`text-xs font-mono font-semibold ${
                    Math.abs(remaining) <= 0.01
                      ? 'text-emerald-400'
                      : remaining > 0
                        ? 'text-amber-400'
                        : 'text-red-400'
                  }`}>
                    {Math.abs(remaining) <= 0.01
                      ? 'Fechado'
                      : remaining > 0
                        ? `Falta R$ ${remaining.toFixed(2)}`
                        : `Excede R$ ${(-remaining).toFixed(2)}`}
                  </span>
                </div>
              </div>

              {/* Troco — somente se houver parte em dinheiro */}
              {cashApplied > 0 && (
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                  <div className="flex justify-between items-center gap-3">
                    <label className="text-xs text-slate-400">Dinheiro entregue pelo cliente (R$):</label>
                    <input
                      type="number"
                      step="0.50"
                      min="0"
                      placeholder={cashApplied.toFixed(2)}
                      value={cashReceived}
                      onChange={e => setCashReceived(e.target.value)}
                      className="w-36 px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-right font-mono text-white font-bold"
                    />
                  </div>
                  <div className="flex justify-between items-center text-sm pt-2 border-t border-slate-800">
                    <span className="text-slate-300">Troco a Devolver:</span>
                    <span className="text-lg font-bold font-mono text-emerald-400">
                      R$ {changeDue.toFixed(2)}
                    </span>
                  </div>
                </div>
              )}

              {/* PIX — somente se houver parte em PIX */}
              {pixAmount > 0 && (
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex flex-col sm:flex-row items-center gap-4">
                  <div className="bg-white p-2 rounded-lg">
                    <QrCode className="w-24 h-24 text-slate-900" />
                  </div>
                  <div className="flex-1 text-center sm:text-left">
                    <span className="inline-block bg-emerald-950 text-emerald-400 text-[10px] px-2 py-0.5 rounded font-mono mb-1">
                      PIX DINÂMICO BANCO CENTRAL
                    </span>
                    <h5 className="font-semibold text-xs text-white">Chave TF Pipas PJ: 42.189.032/0001-85</h5>
                    <p className="text-[11px] text-slate-400 mt-1 font-mono break-all bg-slate-900 p-1.5 rounded">
                      00020126580014br.gov.bcb.pix013642189032000185520400005303986540{pixAmount.toFixed(2)}
                    </p>
                  </div>
                </div>
              )}

              {/* Dados do Consumidor (Opcional para NFC-e) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Nome no Cupom:</label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={e => setCustomerName(e.target.value)}
                    placeholder="Consumidor Final"
                    className="w-full px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">CPF na Nota (RJ):</label>
                  <input
                    type="text"
                    value={customerCpf}
                    onChange={e => setCustomerCpf(e.target.value)}
                    placeholder="000.000.000-00 (Opcional)"
                    className="w-full px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono"
                  />
                </div>
              </div>
            </div>

            {errorMessage && (
              <div className="px-4 pt-2 bg-slate-800/80 border-t border-slate-700">
                <div className="flex items-center gap-2 text-red-300 text-[11px] bg-red-950/60 border border-red-800/60 rounded-lg px-3 py-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              </div>
            )}
            <div className="p-4 bg-slate-800/80 border-t border-slate-700 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
                className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-300 rounded-xl text-xs font-medium"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleConfirmCheckout}
                className="flex items-center gap-2 px-6 py-2 bg-white hover:bg-slate-200 text-[#0B1120] rounded-xl text-xs font-extrabold shadow-lg disabled:opacity-50"
              >
                {isProcessing ? (
                  <span>Emitindo NFC-e SIMULADA...</span>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    Emitir NFC-e (SIMULADA) & Concluir (F12)
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Visualizador do Cupom Fiscal NFC-e SEFAZ-RJ */}
      {receipt && (
        <NfceThermalReceipt
          receipt={receipt}
          onClose={() => setReceipt(null)}
        />
      )}
    </div>
  );
};

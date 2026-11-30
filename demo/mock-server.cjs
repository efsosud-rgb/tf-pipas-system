/**
 * TF Pipas System — DEMO SERVER (somente para visualização local)
 * Serve o build do frontend (frontend/dist) + uma API Laravel/FastAPI MOCKADA
 * em memória, com os dados do seed oficial do projeto.
 * Nada aqui persiste: estoque/vendas/ordens vivem apenas nesta sessão.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const DIST = require('path').join(__dirname, '..', 'frontend', 'dist');
const PORT = parseInt(process.env.PORT || '3000', 10);
const HOST = '0.0.0.0';

// ---------- Estado em memória (espelha os seeders do projeto) ----------
const state = {
  // Dados ZERADOS a pedido do lojista: começa vazio e o dono cadastra o catálogo real.
  products: [],
  materials: [],
  orders: [],
  sales: [],
  orderSeq: 1,
  productSeq: 1,
  transactions: [],
  txSeq: 1,
  needsSetup: true,
};

const DRE = {
  period: 'Período atual', gross_revenue: 0, pos_sales: 0, other_revenue: 0,
  deductions_taxes: 0, net_revenue: 0, cpv_materials: 0, gross_profit: 0,
  gross_margin_percent: 0, operational_expenses: 0, ebitda: 0, depreciation: 0,
  net_profit: 0,
};

const CASHFLOW_BASE = {
  current_balance: 0, projected_balance: 0, total_inflow_paid: 0,
  total_outflow_paid: 0, pending_receivables: 0, pending_payables: 0,
};

// Monta o fluxo de caixa ao vivo a partir de vendas do PDV + despesas lançadas no demo
const buildCashflow = () => {
  const paidIn = state.sales.reduce((acc, sale) => acc + (sale.total || 0), 0);
  const paidOut = state.transactions.filter(t => t.status === 'paid').reduce((a, t) => a + t.amount, 0);
  const pendingOut = state.transactions.filter(t => t.type === 'expense' && t.status === 'pending').reduce((a, t) => a + t.amount, 0);
  return {
    ...CASHFLOW_BASE,
    total_inflow_paid: Math.round(paidIn * 100) / 100,
    total_outflow_paid: Math.round(paidOut * 100) / 100,
    pending_payables: Math.round(pendingOut * 100) / 100,
    projected_balance: Math.round((paidIn - paidOut - pendingOut) * 100) / 100,
    transactions: [...state.transactions].sort((a, b) => String(a.due_date).localeCompare(String(b.due_date))),
  };
};

const ML_PROJECTIONS = { forecast: [] };

// ---------- Helpers ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.woff2': 'font/woff2' };
const sendJson = (res, status, obj) => { const body = JSON.stringify(obj); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' }); res.end(body); };
const readBody = (req) => new Promise((resolve) => { let data = ''; req.on('data', c => { data += c; if (data.length > 2e6) req.destroy(); }); req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { resolve(null); } }); });
const authed = (req) => !!req.headers.authorization && req.headers.authorization.startsWith('Bearer ');
const UNAUTHORIZED = { message: 'Unauthenticated.' };

const handleApi = async (req, res, url) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Allow-Headers': '*' }); return res.end(); }
  const p = url.pathname;

  // --- Rotas públicas
  if (p === '/api/health') return sendJson(res, 200, { status: 'healthy', system: 'TF Pipas System (DEMO)', version: '1.0.0', environment: 'demo' });
  if (p === '/api/auth/bootstrap' && req.method === 'GET') {
    return sendJson(res, 200, { needs_setup: state.needsSetup });
  }
  if (p === '/api/auth/setup' && req.method === 'POST') {
    const b = await readBody(req);
    if (!state.needsSetup) {
      return sendJson(res, 403, { message: 'O administrador já foi criado.' });
    }
    const name = String(b?.name || '').trim();
    const password = String(b?.password || '');
    if (!name || password.length < 8) {
      return sendJson(res, 422, { message: 'Dados inválidos.', errors: { password: ['A senha precisa ter no mínimo 8 caracteres.'] } });
    }
    if (password !== String(b?.password_confirmation || '')) {
      return sendJson(res, 422, { message: 'As senhas não conferem.', errors: { password: ['As senhas não conferem.'] } });
    }
    state.needsSetup = false;
    const user = { id: 1, name, email: 'admin@tfpipas.local' };
    const token = 'demo-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    return sendJson(res, 201, { token, user });
  }
  if (p === '/api/auth/login' && req.method === 'POST') {
    const b = await readBody(req);
    const login = b?.username ?? b?.email;
    if (b && login && String(b.password || '').length >= 6) {
      return sendJson(res, 200, { token: 'demo-' + Math.random().toString(36).slice(2) + Date.now().toString(36), user: { id: 1, name: String(login), email: String(login).includes('@') ? String(login) : 'admin@tfpipas.local' } });
    }
    return sendJson(res, 422, { message: 'Credenciais inválidas.', errors: { username: ['Credenciais inválidas. Verifique o nome/e-mail e a senha.'] } });
  }

  // --- Rotas protegidas (Bearer)
  // Demo showroom: o dado é fictício e a pré-visualização (iframe) pode
  // remover/bloquear o header Authorization. Então NÃO exigimos Bearer aqui.
  // A proteção real fica no backend Laravel de produção (auth:sanctum).

  if (p === '/api/auth/me') return sendJson(res, 200, { id: 1, name: 'Dono da Loja TF Pipas', email: 'admin@tfpipas.com' });
  if (p === '/api/auth/logout' && req.method === 'POST') return sendJson(res, 200, { success: true });

  if (p === '/api/products' && req.method === 'GET') return sendJson(res, 200, state.products);
  if (p === '/api/products' && req.method === 'POST') {
    const b = await readBody(req);
    const name = String(b?.name || '').trim();
    const category = String(b?.category || '').trim();
    const price = parseFloat(b?.price);
    if (!name || !category || isNaN(price) || price < 0) {
      return sendJson(res, 422, { message: 'Preencha nome, categoria e preço válido.' });
    }
    const id = state.productSeq++;
    const product = {
      id,
      code: String(b?.code || '').trim() || ('PROD-' + String(id).padStart(4, '0')),
      barcode: String(b?.barcode || '').trim() || String(789100100000 + id),
      name, category,
      description: b?.description || null,
      price: Math.round(price * 100) / 100,
      cost_price: Math.max(0, parseFloat(b?.cost_price) || 0),
      stock_qty: Math.max(0, parseInt(b?.stock_qty, 10) || 0),
      min_stock: Math.max(0, parseInt(b?.min_stock, 10) || 0),
    };
    if (state.products.some(x => x.barcode === product.barcode || x.code === product.code)) {
      return sendJson(res, 422, { message: 'Código/código de barras já existe no catálogo.' });
    }
    state.products.push(product);
    return sendJson(res, 201, product);
  }
  {
    const m = p.match(/^\/api\/products\/(\d+)$/);
    if (m && req.method === 'PUT') {
      const b = await readBody(req);
      const product = state.products.find(x => x.id === Number(m[1]));
      if (!product) return sendJson(res, 404, { message: 'Produto não encontrado.' });
      const num = (v, fallback) => (v === undefined || v === null || isNaN(parseFloat(v)) ? fallback : parseFloat(v));
      const int = (v, fallback) => (v === undefined || v === null || isNaN(parseInt(v, 10)) ? fallback : parseInt(v, 10));
      product.code = b?.code !== undefined ? String(b.code) : product.code;
      product.barcode = b?.barcode !== undefined ? String(b.barcode) : product.barcode;
      product.name = b?.name !== undefined ? String(b.name) : product.name;
      product.category = b?.category !== undefined ? String(b.category) : product.category;
      product.description = b?.description !== undefined ? (b.description || null) : product.description;
      product.price = Math.max(0, Math.round(num(b?.price, product.price) * 100) / 100);
      product.cost_price = Math.max(0, num(b?.cost_price, product.cost_price));
      product.stock_qty = Math.max(0, int(b?.stock_qty, product.stock_qty));
      product.min_stock = Math.max(0, int(b?.min_stock, product.min_stock));
      return sendJson(res, 200, product);
    }
    if (m && req.method === 'DELETE') {
      const id = Number(m[1]);
      const linked = state.sales.some(sale => (sale.items || []).some(i => i.product_id === id)) || state.orders.some(o => o.product_id === id);
      if (linked) return sendJson(res, 422, { message: 'Produto com vendas/ordens vinculadas. Ajuste o estoque para 0 em vez de excluir.' });
      const before = state.products.length;
      state.products = state.products.filter(x => x.id !== id);
      if (state.products.length === before) return sendJson(res, 404, { message: 'Produto não encontrado.' });
      return sendJson(res, 200, { success: true });
    }
  }
  if (p === '/api/materials' && req.method === 'GET') return sendJson(res, 200, state.materials);
  if (p === '/api/production-orders' && req.method === 'GET') return sendJson(res, 200, state.orders);

  if (p === '/api/production-orders' && req.method === 'POST') {
    const b = await readBody(req);
    const product = state.products.find(x => x.id === b?.product_id);
    if (!product) return sendJson(res, 422, { message: 'Produto não encontrado.' });
    const qty = parseInt(b?.quantity || b?.target_quantity || 0, 10);
    if (!qty || qty < 1) return sendJson(res, 422, { message: 'Quantidade inválida.' });
    const order = { id: state.orders.length + 1, order_number: `OP-2026-${String(state.orderSeq++).padStart(4, '0')}`, product_id: product.id, product, target_quantity: qty, produced_quantity: 0, status: 'in_progress', total_cost: Math.round(qty * (product.cost_price || 1) * 1.15 * 100) / 100, notes: b?.notes || null, completed_at: null, created_at: new Date().toISOString() };
    state.orders.unshift(order);
    return sendJson(res, 201, { message: `Ordem ${order.order_number} emitida! Insumos reservados no estoque de matérias-primas (BOM).`, order });
  }

  if (p === '/api/financial/dre') return sendJson(res, 200, DRE);
  if (p === '/api/financial/cashflow') return sendJson(res, 200, buildCashflow());

  if (p === '/api/financial/expenses' && req.method === 'GET') {
    return sendJson(res, 200, state.transactions.filter(t => t.type === 'expense'));
  }
  if (p === '/api/financial/expenses' && req.method === 'POST') {
    const b = await readBody(req);
    const description = String(b?.description || '').trim();
    const category = String(b?.category || '').trim();
    const total = Math.round((parseFloat(b?.amount) || 0) * 100) / 100;
    const installments = Math.min(48, Math.max(1, parseInt(b?.installments, 10) || 1));
    const firstDue = b?.first_due_date || new Date().toISOString().slice(0, 10);
    if (!description || !category || !(total > 0)) {
      return sendJson(res, 422, { message: 'Preencha descrição, categoria e valor.' });
    }
    const group = 'grp-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    const per = Math.floor(Math.round(total * 100) / installments);
    const created = [];
    const base = new Date(firstDue + 'T00:00:00');
    let assigned = 0;
    for (let i = 1; i <= installments; i++) {
      const cents = i === installments ? Math.round(total * 100) - assigned : per;
      assigned += cents;
      const due = new Date(base.getTime());
      due.setMonth(due.getMonth() + (i - 1));
      created.push({
        id: state.txSeq++,
        description: installments > 1 ? `${description} (${i}/${installments})` : description,
        type: 'expense', category,
        amount: cents / 100,
        due_date: due.toISOString().slice(0, 10),
        payment_date: null,
        status: 'pending',
        payment_method: b?.payment_method || null,
        notes: b?.notes || null,
        installment_group: installments > 1 ? group : null,
        installment_number: installments > 1 ? i : null,
        installment_total: installments > 1 ? installments : null,
      });
    }
    state.transactions.push(...created);
    return sendJson(res, 201, {
      message: installments > 1 ? `Despesa lançada em ${installments} parcelas.` : 'Despesa lançada com sucesso.',
      installments, installment_group: group, transactions: created,
    });
  }
  {
    const m = p.match(/^\/api\/financial\/transactions\/(\d+)\/pay$/);
    if (m && req.method === 'PATCH') {
      const tx = state.transactions.find(t => t.id === Number(m[1]));
      if (!tx) return sendJson(res, 404, { message: 'Despesa não encontrada.' });
      if (tx.status === 'paid') return sendJson(res, 422, { message: 'Esta despesa já está paga.', transaction: tx });
      tx.status = 'paid';
      tx.payment_date = new Date().toISOString().slice(0, 10);
      return sendJson(res, 200, { message: 'Despesa marcada como paga.', transaction: tx });
    }
  }

  if (p === '/api/ai/ml/projections') return sendJson(res, 200, ML_PROJECTIONS);

  if (p === '/api/ai/chat' && req.method === 'POST') {
    const b = await readBody(req);
    const msg = (b?.message || '').toLowerCase();
    const agent = b?.agent_type || 'commercial';
    const mcp = agent === 'stock' ? 'check_inventory_bom' : agent === 'finance' ? 'analyze_dre_cashflow' : 'generate_sales_projection';
    const persona = agent === 'stock' ? 'Hermes Estoque (BOM)' : agent === 'finance' ? 'Hermes Financeiro' : 'Hermes Comercial';
    let reply = `Entendi: "${b?.message || ''}". `;
    if (msg.includes('vend') || msg.includes('proje')) reply += 'Ainda não há histórico real de vendas neste sistema — os dados de demonstração foram zerados. Assim que você registrar as vendas no PDV por algumas semanas, o modelo estima a demanda por mês (com intervalo de confiança) para orientar compras de seda, fibra e vareta de bambu.';
    else if (msg.includes('estoque') || msg.includes('bom') || msg.includes('produ')) reply += 'O catálogo e o estoque começam zerados. Cadastre as matérias-primas e os produtos na aba Produtos & Pricing e Estoque & Fábrica; a partir daí eu consigo apontar cobertura de estoque, consumo por BOM e itens críticos por ordem de produção.';
    else if (msg.includes('dre') || msg.includes('lucro') || msg.includes('caixa')) reply += 'O DRE e o fluxo de caixa refletem apenas o que for lançado no sistema (vendas reais no PDV e despesas na aba Financeiro → Despesas). Com a base zerada, os indicadores começam em R$ 0,00 e crescem conforme a operação real acontece.';
    else reply += 'Posso ajudar com previsão de demanda (ML), consumo de insumos por BOM ou leitura do DRE/fluxo de caixa. Experimente: "qual a previsão de vendas para julho?" ou "como está o estoque de linha?"';
    return sendJson(res, 200, { role: persona, reply, rag_sources: [{ title: 'Manual de Produção TF Pipas 2026', similarity: 0.91 }], mcp_tool_triggered: mcp });
  }

  if (p === '/api/pos/sales' && req.method === 'GET') {
    return sendJson(res, 200, [...state.sales].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 100));
  }

  if (p === '/api/pos/checkout' && req.method === 'POST') {
    const b = await readBody(req);
    if (!b?.items?.length) return sendJson(res, 422, { error: 'Carrinho vazio.' });
    // Passo 1 — valida tudo SEM mexer no estoque (nada é alterado se der 422 depois)
    let subtotal = 0;
    const lines = [];
    for (const it of b.items) {
      const prod = state.products.find(x => x.id === it.product_id);
      if (!prod) return sendJson(res, 422, { error: 'Produto não encontrado.' });
      if (prod.stock_qty < it.quantity) return sendJson(res, 422, { error: `Estoque insuficiente para '${prod.name}'. Disponível: ${prod.stock_qty}` });
      const unit = (it.unit_price ?? prod.price);
      const unitR = Math.round(unit * 100) / 100;
      const line = Math.round(unitR * it.quantity * 100) / 100;
      subtotal += line;
      lines.push({ prod, it, unitR, line });
    }
    subtotal = Math.round(subtotal * 100) / 100;
    const discount = Math.min(Math.max(parseFloat(b.discount || 0) || 0, 0), subtotal);
    const total = Math.max(0, Math.round((subtotal - discount) * 100) / 100);
    // Pagamento misto: aceita b.payments = [{method, amount}] (soma deve fechar com o total)
    let payRows;
    if (Array.isArray(b.payments) && b.payments.length > 0) {
      payRows = b.payments
        .map(r => ({ method: String(r?.method || ''), amount: Math.round((parseFloat(r?.amount) || 0) * 100) / 100 }))
        .filter(r => r.amount > 0);
      if (!payRows.length) return sendJson(res, 422, { error: 'Informe ao menos uma forma de pagamento com valor.' });
      const sum = Math.round(payRows.reduce((a, r) => a + r.amount, 0) * 100) / 100;
      if (Math.abs(sum - total) > 0.01) {
        return sendJson(res, 422, { error: `A soma das formas de pagamento (R$ ${sum.toFixed(2)}) deve ser igual ao total da venda (R$ ${total.toFixed(2)}).` });
      }
    } else {
      payRows = [{ method: b.payment_method && b.payment_method !== 'mixed' ? b.payment_method : 'pix', amount: total }];
    }
    const cashApplied = Math.round(payRows.reduce((a, r) => a + (r.method === 'cash' ? r.amount : 0), 0) * 100) / 100;
    const cashReceived = b.cash_received != null ? parseFloat(b.cash_received) : (parseFloat(b.amount_paid) || cashApplied);
    const change = cashApplied > 0 && cashReceived > cashApplied ? Math.round((cashReceived - cashApplied) * 100) / 100 : 0;
    const amountPaid = Math.round((total + change) * 100) / 100;
    const payment = payRows.length === 1 ? payRows[0].method : 'mixed';
    // Passo 2 — validação OK: aplica baixa no estoque e monta os itens
    const items = lines.map(({ prod, it, unitR, line }) => {
      prod.stock_qty -= it.quantity;
      return { id: Math.floor(Math.random() * 1e6), product_id: prod.id, quantity: it.quantity, unit_price: unitR, subtotal: line, product: prod };
    });
    const key = '3326' + String(Math.floor(Math.random() * 1e10)).padStart(10, '0') + '421890320001856500100' + String(Math.floor(Math.random() * 1e9)).padStart(9, '0');
    const sale = {
      id: state.sales.length + 1, invoice_number: `NFCe-RJ-001-${Math.floor(100000 + Math.random() * 900000)}`,
      subtotal, discount, total, payment_method: payment, payments: payRows, amount_paid: amountPaid, change_amount: change,
      customer_name: b.customer_name || 'Consumidor Final', customer_cpf: b.customer_cpf || null,
      nfce_key: key.padEnd(44, '0').slice(0, 44), nfce_protocol: '333' + Date.now().toString().slice(-11),
      nfce_series: '001', nfce_number: Math.floor(100000 + Math.random() * 900000),
      nfce_status: 'AUTORIZADA - SEFAZ-RJ (SIMULADA)', nfce_qrcode_url: 'https://www.fazenda.rj.gov.br/nfce/qrcode?p=' + key.slice(0, 44),
      created_at: new Date().toISOString(), items,
    };
    state.sales.push(sale);
    return sendJson(res, 201, { success: true, message: 'Venda finalizada! NFC-e SEFAZ-RJ emitida em MODO SIMULADO.', sale });
  }

  return sendJson(res, 404, { message: 'Rota não encontrada no mock: ' + p });
};

const serveStatic = (req, res, url) => {
  let filePath = path.normalize(path.join(DIST, decodeURIComponent(url.pathname)));
  if (!filePath.startsWith(DIST)) { res.writeHead(403); return res.end('Forbidden'); }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) filePath = path.join(DIST, 'index.html');
  const ext = path.extname(filePath);
  const isHashed = /[.-][A-Za-z0-9_-]{8,}\.(js|css|png|jpg|svg|woff2?)$/.test(filePath);
  const cache = ext === '.html' ? 'no-store' : (isHashed ? 'public, max-age=31536000, immutable' : 'no-cache');
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache });
  fs.createReadStream(filePath).pipe(res);
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    return serveStatic(req, res, url);
  } catch (err) {
    console.error(err);
    sendJson(res, 500, { message: 'Erro interno no mock' });
  }
}).listen(PORT, HOST, () => console.log(`TF Pipas DEMO em http://${HOST}:${PORT}`));

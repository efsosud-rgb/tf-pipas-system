# Demo local SEM PHP (frontend + API mockada em memoria)

Abre o sistema completo no navegador sem instalar PHP/MySQL/Laravel —
util para apresentar o frontend, treinar o caixa e testar o PDV.

Requisito: apenas Node.js 20+.

```bash
cd frontend
npm ci
VITE_API_URL= VITE_AI_URL= npm run build   # build mesma-origem
cd ..
node demo/mock-server.cjs                  # porta 3000
```

Abra http://localhost:3000. No primeiro acesso o sistema pede para criar o
administrador (como no app da loja): preencha nome e senha (8+ caracteres).
Nas visitas seguintes, entre com o nome/e-mail e a senha que voce criou.

Dica: para pular o primeiro acesso e entrar com o admin padrao, o servidor
em memoria aceita qualquer login com senha de 6+ caracteres — inclusive
  nome: admin   |   senha: admin123

Nada persiste: estoque, vendas e ordens vivem so na memoria (reiniciou, zerou).

IMPORTANTE: os dados de exemplo foram ZERADOS a pedido do lojista — o catalogo, o
estoque e o financeiro comecam vazios; cadastre os produtos reais na aba
"Produtos & Pricing" (com precificacao por custo/preco/margem) e lance despesas
em "Financeiro -> Despesas & Parcelas" (avista ou em ate 48x, cada parcela vira
"a pagar" mensal). A NFC-e e SEMPRE simulada. Para producao de verdade (PHP +
MySQL) veja deploy/DEPLOY-GRATIS.md e, para zerar o banco de producao, use:
  php artisan tf-pipas:zerar-dados --confirm=ZERAR


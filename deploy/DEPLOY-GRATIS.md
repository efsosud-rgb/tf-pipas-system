# Deploy GRÁTIS — TF Pipas System (nuvem com custo zero)

Este guia monta o sistema na nuvem **sem pagar nada por mês** — só o tempo da instalação (~30–60 min). Leia antes de começar; há pegadinhas em cada opção.

---

## TL;DR — o que é grátis de verdade e o que é armadilha

| Opção | Custo | Dados persistem? | HTTPS com URL estável? | Veredito |
|---|---|---|---|---|
| **A. Oracle Cloud Always Free + DuckDNS** | R$ 0 para sempre | ✅ Sim (4 vCPU / 24 GB ARM) | ✅ `https://seunome.duckdns.org` | ⭐ **Recomendado** |
| **B. PC da loja como servidor + Cloudflare Tunnel / DuckDNS** | R$ 0 | ✅ Sim (disco do PC) | ⚠️ URL rotaciona no túnel rápido; fixa com DuckDNS+porta | Bom se o PC fica ligado |
| C. Render / Railway / Koyeb / Fly (free tier) | R$ 0* | ❌ Disco zera a cada deploy (SQLite se perde) | ✅ | ❌ Inviável p/ vendas |
| D. Frontend no GitHub Pages/Cloudflare Pages + backend ??? | R$ 0 | — | ✅ | ❌ Não existe host PHP grátis decente com persistência |
| E. Só na loja (LAN, sem nuvem) | R$ 0 | ✅ | n/a (sem domínio) | OK se ninguém acessa de fora |

\* Render/Railway etc. exigem cartão e limitam CPU/tempo; e os discos persistentes são pagos. Para dados de caixa, isso é inaceitável.

**Pré-requisito comum e grátis:** conta no [DuckDNS](https://www.duckdns.org) (login via Google/GitHub — sem cartão, sem domínio próprio).

---

## OPÇÃO A — Oracle Cloud Always Free + subdomínio DuckDNS (recomendada)

VPS ARM (Ampere A1) gratuito **para sempre**: até 4 OCPUs e 24 GB de RAM no bloco "Always Free". Mais que suficiente (o sistema usa < 1 GB).

### Passo 1 — Criar a conta Oracle Cloud (grátis, com ressalvas)

1. Acesse `cloud.oracle.com` → **Start for free**.
2. Escolha um **home region** com capacidade Always Free (ex.: `sa-saopaulo-1` se disponível; alternativas válidas: qualquer região com A1 disponível).
3. **Pede cartão de crédito só para verificação** — nada é cobrado se você ficar no nível Always Free. Não crie recursos "pay as you go".
4. ⚠️ Pedidos de criação do A1 às vezes retornam *"Out of host capacity"* — é normal; tente outra região ou crie de madrugada/insista. (Sem paciência? Use a Opção B.)

### Passo 2 — Criar a instância (Ubuntu 24.04, aarch64)

1. **Compute → Instances → Create instance**.
2. Nome: `tfpipas-prod`. Image: **Canonical Ubuntu 24.04 (aarch64)**.
3. Shape: **Ampere / VM.Standard.A1.Flex**, 1–2 OCPU e 6–12 GB RAM (sempre dentro do Always Free: 4 OCPU/24 GB totais).
4. **Networking**: crie/aceite a VCN padrão. Marque **"Assign public IPv4 address"**.
5. Crie um **par de chaves SSH** (salve a chave privada — é seu único acesso).
6. **IMPORTANTE — liberar portas no firewall da Oracle**: a imagem Ubuntu da Oracle vem com iptables bloqueando tudo, exceto a porta 22. Em **Networking → Virtual Cloud Networks → sua VCN → Security Lists → Default Security List → Add Ingress Rules**:
   - Ingress TCP **80**, origem `0.0.0.0/0`, descrição "HTTP".
   - Ingress TCP **443**, origem `0.0.0.0/0`, descrição "HTTPS".
7. Anota o **IP público** da instância.

### Passo 3 — Subdomínio grátis no DuckDNS

1. Acesse `https://www.duckdns.org`, entre com Google/GitHub.
2. Crie um subdomínio (ex.: `tfpipas.duckdns.org`) e cole o IP público do Passo 2 no campo **current ip** → Update.
3. Pronto — esse nome funciona como um domínio normal (inclusive para o Let's Encrypt).

### Passo 4 — SSH e instalar

```bash
ssh -i chave.pem ubuntu@SEU_IP_PUBLICO
```

Na imagem Ubuntu da Oracle, ajuste o iptables interno (o UFW sozinho não basta lá):

```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 7 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save || sudo apt-get install -y iptables-persistent && sudo netfilter-persistent save
```

Instale o sistema com o script do repo (funciona em ARM — o NodeSource e o Composer suportam aarch64):

```bash
git clone --branch arena/d3cdbd60-tf-pipas-system https://github.com/efsosud-rgb/tf-pipas-system.git /opt/tfpipas/app
cd /opt/tfpipas/app/deploy && chmod +x install.sh backup-sqlite.sh
sudo SKIP_AI=1 ./install.sh tfpipas.duckdns.org
```

- `SKIP_AI=1` é recomendável (o serviço de IA/Ollama é pesado demais para o perfil "zero custo + zero manutenção"; o PDV funciona 100% sem ele).
- Responda nome/e-mail/senha quando o `tf-pipas:create-admin` perguntar (ou passe `ADMIN_NAME`/`ADMIN_EMAIL`/`ADMIN_PASSWORD` como variáveis).
- O certbot vai emitir o certificado para `tfpipas.duckdns.org` automaticamente (DNS já aponta). Se falhar, rode: `sudo certbot --nginx -d tfpipas.duckdns.org`.

### Passo 5 — Acesso e instalação como app

No PC ou celular: `https://tfpipas.duckdns.org` → login → no Chrome/Edge, **"Instalar aplicativo"**. Pronto, custo mensal: R$ 0.

### Manutenção e pegadinha da Opção A

- **Backups**: agende o `deploy/backup-sqlite.sh` (cron) **e copie os `.sqlite` para fora do VPS** (ex.: pendrive do caixa, Google Drive) — se o VPS morrer, sem cópia externa o histórico de vendas se perde. O Oracle pode reclamar de instâncias Always Free ociosas; o backup offsite é sua rede de segurança.
- Renovar DuckDNS: o DuckDNS exige "heartbeat" ocasional? Não para registro fixo — se você setou o IP manualmente, ele fica fixo. (Se o IP do VPS mudar — não muda, é estático — basta atualizar em duckdns.org.)
- Atualizações do sistema: como no `DEPLOY.md`, seção "Atualizando o sistema" (`git pull` + rebuild + `systemctl restart tf-pipas-backend`).

---

## OPÇÃO B — PC da própria loja como servidor (100% grátis, sem domínio)

Zero custo e bom desempenho, mas o PC **precisa ficar ligado e com internet**. Ruído, energia e queda de luz afetam o caixa — avalie.

### B1. Preparar o PC (Windows 10/11)

1. Instale o **Laragon** (grátis, `laragon.org`) — já traz PHP 8 + Apache + Composer + Node opcional — ou **WSL2 + Ubuntu** para rodar o mesmo `install.sh` desta pasta (recomendável para quem tem perfil técnico).
2. Banco de dados: SQLite (zero configuração) — nada de MySQL necessário.
3. Suba o backend (`php artisan serve --port=8000`) e sirva o `frontend/dist` (build desta pasta) com o Laragon/Apache ou `npx serve -l 3000`.
4. Acesso **de dentro da loja**: `http://IP-DO-PC:3000` nos outros computadores/tablets da rede (ex.: `http://192.168.0.10:3000`). Para isso funcionar, o frontend precisa apontar para a API no mesmo PC de rede: rebuild com `VITE_API_URL=http://192.168.0.10:8000 VITE_AI_URL= npm run build`. (O padrão `127.0.0.1` só funciona para quem está logado **no próprio PC servidor**.)

### B2. Acesso **de fora** (ex.: dono conferindo vendas em casa) — grátis

**Alternativa 1 — Túnel rápido do Cloudflare (5 minutos, sem conta):**

```powershell
winget install Cloudflare.cloudflared
cloudflared tunnel --url http://localhost:8000
cloudflared tunnel --url http://localhost:3000
```

Cada comando imprime uma URL `https://xxxx-yyyy.trycloudflare.com`. Abra a URL do frontend no navegador de fora. ⚠️ **A URL muda a cada reinício do túnel** — serve para uso ocasional, não para o dia a dia. (Duas portas = dois túneis; o frontend precisa ter sido buildado com `VITE_API_URL=<url-do-túnel-da-8000>`.)

**Alternativa 2 — DuckDNS + redirecionamento de porta (URL fixa grátis):**

1. DuckDNS aponta para o IP da **loja**; no roteador, redirecione 80/443 → PC do caixa. Funciona só se o IP da loja for público (ou CGNAT? Consulte a operadora — muitas usam CGNAT, aí esta alternativa falha e só o túnel funciona).
2. No PC do caixa: Laragon + este mesmo projeto + `certbot` não se aplica ao Apache do Laragon facilmente — o acesso externo fica em HTTP (sem HTTPS) ou atravessa o túnel Cloudflare acima (que entrega HTTPS grátis).

**Veredito da Opção B:** para "só de dentro da loja", B1 sem nada a mais é perfeito e não custa nada. Para acesso externo frequente, prefira a Opção A — mais estável que depender do PC e da internet do caixa.

---

## OPÇÃO E — Só na loja (sem nuvem alguma)

Custo zero, complexidade mínima: seguir o `README.md` ("Inicialização Rápida") no PC do caixa + favorito do navegador. O dono só acessa **no PC do caixa** ou na rede local. Se ele nunca precisa ver nada de fora, **esta é a opção mais honesta e simples** — nenhuma nuvem, nenhuma configuração de DNS.

---

## Armadilhas de "grátis" que você NÃO deve aceitar

1. **Discos efêmeros em free tiers** (Render, Railway, Koyeb, Fly, Vercel serverless): o SQLite do caixa é apagado a cada redeploy/reinício. Vendas somem. ❌
2. **Hospedagens PHP "ilimitadas e grátis"** (000webhost-likes): sem Composer/SSH, PHP desatualizado, anúncios, limites de CPU — o Laravel não sobrevive lá. ❌
3. **Free tier com limite de requisições/hora**: no meio da venda de sábado, a API para de responder. ❌
4. **Subdomínio grátis sem HTTPS**: senhas de login trafegando em texto puro. ❌ (Sempre exija HTTPS — DuckDNS + Let's Encrypt/Cloudflare entregam de graça.)
5. **Oracle "Free trial" ≠ Always Free**: não clique em upgrade para Pay As You Go achando que é necessário — não é.

> Em qualquer cenário grátis, o `.env` de produção leva `APP_DEBUG=false`, a senha do admin é forte e exclusiva, e o backup do SQLite vai para fora do servidor. Grátis não pode significar descuidado com os dados do caixa.

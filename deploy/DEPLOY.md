# Deploy em NUVEM — TF Pipas System (acesso de qualquer lugar)

> 💰 **Quer custo ZERO?** Veja [`DEPLOY-GRATIS.md`](DEPLOY-GRATIS.md) — Oracle Cloud Always Free + DuckDNS + Let's Encrypt (R$ 0/mês de verdade), com todos os alertas sobre free tiers que apagam seus dados.

Este guia coloca o TF Pipas System num VPS (ex.: Hostinger, Contabo, DigitalOcean, AWS Lightsail, Registro.br Cloud) para que o dono acesse de qualquer lugar em `https://seu-dominio.com.br`.

> **Antes de tudo — honestidade importante:**
> 1. As NFC-e emitidas pelo sistema são **SIMULADAS** (a chave/protocolo são gerados localmente, sem integração real com a SEFAZ-RJ). O cupom sai com "AUTORIZADA", mas **não tem validade fiscal**. Para emissão fiscal real é preciso integrar um provedor (ex.: Focus NFC-e, NFe.io, PlugNotas) — projeto à parte.
> 2. **Agora existe tela de login** (Laravel Sanctum). Use senha forte. Ainda assim, o sistema não tem perfis/permissões por função — qualquer usuário autenticado tem acesso total.

---

## Arquitetura no servidor

```
Internet ── HTTPS 443 ──► Nginx (VPS)
                            │  /            → /var/www/tfpipas  (frontend estático, build do Vite)
                            │  /api/ai/*    → 127.0.0.1:8001    (FastAPI, OPCIONAL — Central Hermes/ML)
                            │  /api/*       → 127.0.0.1:8000    (Laravel via systemd: php artisan serve)
                            └─ banco: SQLite em backend/database/database.sqlite
```

- Mesmo domínio ⇒ **sem CORS e sem mixed-content**; o frontend é buildado com `VITE_API_URL`/`VITE_AI_URL` vazios e chama `/api/...` na mesma origem.
- Backend e IA escutam **só em 127.0.0.1** — ninguém acessa as portas 8000/8001 diretamente da internet; o UFW só abre 22/80/443.
- Custo típico de VPS pequeno: R$ 20–50/mês. Recomendado: **Ubuntu 24.04 LTS, 1–2 vCPU, 2 GB RAM, 20 GB SSD**. SQLite é suficiente para o volume de uma loja (poucas vendas/dia). Se um dia precisar de MySQL, dá para migrar depois (Laravel facilita).

---

## Checklist de pré-requisitos

1. VPS Ubuntu 24.04 recém-criado, acesso root via SSH.
2. Domínio (ex.: `tfpipas.com.br`) ou subdomínio (ex.: `pdv.tfpipas.com.br`).
3. **DNS tipo A** do domínio/subdomínio apontando para o IP público do VPS (no painel do seu registrador — ex.: Registro.br → DNS → A → `SEU.IP`). Aguarde propagação (5 min a algumas horas). Verifique com: `ping seu-dominio.com.br`.
4. Porta 22 (SSH) liberada para você.

---

## Opção A — Instalação automática (recomendada)

No VPS, como root:

```bash
# 1) Baixe o repositório (ou envie a pasta deploy/ via scp/winscp)
git clone --branch arena/d3cdbd60-tf-pipas-system https://github.com/efsosud-rgb/tf-pipas-system.git /opt/tfpipas/app
#    (repositório privado? use: git clone com seu token, ou envie os arquivos via scp/WinSCP e descompacte em /opt/tfpipas/app)

# 2) Rode o instalador
cd /opt/tfpipas/app/deploy
chmod +x install.sh backup-sqlite.sh
sudo ./install.sh pdv.seudominio.com.br
```

O script: instala Nginx/PHP 8.x/Node 22/Composer → sobe o backend (`composer install`, `.env` de produção, `migrate`, `php artisan optimize`) → cria o **administrador** (pergunta nome/e-mail/senha se não passados por env) → builda o frontend com URLs same-origin → instala e inicia o serviço systemd `tf-pipas-backend` (e o serviço de IA, se não usar `SKIP_AI=1`) → configura UFW (22/80/443) → emite o SSL via Let's Encrypt (certbot). Ao final, o sistema estará em `https://pdv.seudominio.com.br`.

Variáveis úteis: `SKIP_SSL=1 ./install.sh dominio` (sem SSL — não recomendado), `SKIP_AI=1` (sem o serviço de IA), `ADMIN_EMAIL=... ADMIN_PASSWORD=...` (admin sem perguntas).

---

## Opção B — Instalação manual (passo a passo)

### 1. Pacotes do sistema

```bash
sudo apt update && sudo apt install -y git curl unzip sqlite3 nginx ufw \
  php-cli php-mbstring php-xml php-curl php-zip php-bcmath php-sqlite3 php-intl php-gd composer \
  python3 python3-venv python3-pip certbot python3-certbot-nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
sudo apt install -y nodejs
```

### 2. Código

```bash
sudo mkdir -p /opt/tfpipas /var/www/tfpipas /var/backups/tfpipas
sudo git clone --branch arena/d3cdbd60-tf-pipas-system https://github.com/efsosud-rgb/tf-pipas-system.git /opt/tfpipas/app
```

### 3. Backend (Laravel)

```bash
cd /opt/tfpipas/app/backend
composer install --no-dev --optimize-autoloader
cp .env.example .env
nano .env
#   APP_ENV=production
#   APP_DEBUG=false
#   APP_URL=https://pdv.seudominio.com.br
#   DB_CONNECTION=sqlite
php artisan key:generate
touch database/database.sqlite
php artisan migrate --force
php artisan tf-pipas:create-admin     # cria o login do dono (senha mín. 8)
php artisan optimize
sudo chown -R www-data:www-data storage bootstrap/cache database
```

Escolha **rodar o backend via systemd** (simples — recomendado para loja pequena):

```bash
sudo cp /opt/tfpipas/app/deploy/tf-pipas-backend.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now tf-pipas-backend
systemctl status tf-pipas-backend     # deve estar "active (running)"
```

### 4. Frontend (build same-origin)

```bash
cd /opt/tfpipas/app/frontend
npm ci
VITE_API_URL= VITE_AI_URL= npm run build    # URLs vazias = chama /api no mesmo domínio
sudo rsync -a --delete dist/ /var/www/tfpipas/
```

### 5. Nginx

```bash
sudo sed 's/DOMINIO/pdv.seudominio.com.br/g' /opt/tfpipas/app/deploy/nginx-tf-pipas.conf \
  | sudo tee /etc/nginx/sites-available/tf-pipas
sudo ln -sf /etc/nginx/sites-available/tf-pipas /etc/nginx/sites-enabled/tf-pipas
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

### 6. Firewall + SSL

```bash
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw --force enable
sudo certbot --nginx -d pdv.seudominio.com.br     # renovação automática já fica agendada
```

### 7. (Opcional) Microsserviço de IA — Central Hermes / previsão ML

```bash
cd /opt/tfpipas/app/ai-service
python3 -m venv .venv && ./.venv/bin/pip install -r requirements.txt
sudo cp ../deploy/tf-pipas-ai.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now tf-pipas-ai
```

Sem ele, o PDV/vendas funcionam normalmente; apenas a aba "Central Hermes IA" e as projeções ML ficam indisponíveis.
> ⚠️ O serviço de IA **não tem autenticação**. Se expô-lo, considere proteger o bloco `/api/ai/` no Nginx com `auth_basic` ou mantê-lo desligado.

---

## Acesso do dono no PC / celular

1. Abrir `https://pdv.seudominio.com.br` no Chrome/Edge.
2. Entrar com o e-mail/senha do `tf-pipas:create-admin`.
3. **Instalar como app**: no Edge/Chrome → menu → "Instalar aplicativo…" / "Adicionar ao computador" (o manifest PWA já está incluído). Cria ícone na área de trabalho/iniciar — uso diário sem abrir o navegador na mão.
4. Atalho de emergência: se o serviço cair, SSH no VPS → `sudo systemctl restart tf-pipas-backend && sudo systemctl reload nginx`.

---

## Backup do banco (SQLite)

```bash
sudo cp /opt/tfpipas/app/deploy/backup-sqlite.sh /usr/local/bin/tfpipas-backup && sudo chmod +x /usr/local/bin/tfpipas-backup
echo '0 3 * * * root /usr/local/bin/tfpipas-backup >> /var/log/tfpipas-backup.log 2>&1' | sudo tee /etc/cron.d/tfpipas-backup
```

Backups ficam em `/var/backups/tfpipas/` (mantém 30 dias). **Copiem os backups para fora do VPS** (ex.: download mensal ou rclone para a nuvem) — backup no mesmo disco não protege contra perda do VPS.

---

## Atualizando o sistema (quando eu enviar nova versão)

```bash
cd /opt/tfpipas/app
git fetch origin && git checkout arena/d3cdbd60-tf-pipas-system && git pull
cd backend && composer install --no-dev --optimize-autoloader && php artisan migrate --force && php artisan optimize
cd ../frontend && npm ci && VITE_API_URL= VITE_AI_URL= npm run build && sudo rsync -a --delete dist/ /var/www/tfpipas/
sudo systemctl restart tf-pipas-backend && sudo nginx -t && sudo systemctl reload nginx
```

---

## Problemas comuns

| Sintoma | O que verificar |
|---|---|
| `502 Bad Gateway` em `/api/...` | `systemctl status tf-pipas-backend` e `journalctl -u tf-pipas-backend -e` |
| Login retorna 500 | `backend/.env` com `APP_KEY` vazio → `php artisan key:generate` |
| `database is locked` / erro ao salvar venda | Permissões do SQLite: `chown -R www-data:www-data backend/database` e `chmod ug+rw backend/database/database.sqlite` |
| Página em branco após deploy | `sudo nginx -t`, e confira se `/var/www/tfpipas/index.html` existe |
| Certificado não emitido | DNS A ainda não propagou; teste `dig +short pdv.seudominio.com.br` |
| Erro 419/401 na API | Token expirado → faça logout/login; confira `curl https://SEU_DOMINIO/api/health` (deve responder `healthy` **sem** token) |

**Segurança mínima:** senhas fortes e únicas; nunca reutilizar a senha do VPS; mantenha `ufw` ativo; atualize o SO (`sudo apt update && sudo apt upgrade`) mensalmente; mantenha `APP_DEBUG=false` sempre.

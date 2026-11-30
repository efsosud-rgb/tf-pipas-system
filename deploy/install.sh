#!/usr/bin/env bash
#
# TF Pipas System — Instalador automático para VPS Ubuntu 22.04/24.04 (Debian também funciona)
#
# Uso:
#   sudo REPO_URL=https://github.com/efsosud-rgb/tf-pipas-system.git \
#        BRANCH=arena/d3cdbd60-tf-pipas-system \
#        ADMIN_NAME="Dono da Loja" ADMIN_EMAIL=dono@tfpipas.com.br ADMIN_PASSWORD='SenhaForte123' \
#        ./install.sh pdv.seudominio.com.br
#
# Variáveis de ambiente (opcionais, exceto o domínio passado como $1):
#   REPO_URL        URL do repositório (default: repo do projeto no GitHub)
#   BRANCH          branch a instalar (default: arena/d3cdbd60-tf-pipas-system)
#   ADMIN_NAME      nome do administrador (se omitido, o comando pergunta)
#   ADMIN_EMAIL     e-mail do administrador (se omitido, o comando pergunta)
#   ADMIN_PASSWORD  senha do administrador (se omitido, o comando pergunta de forma oculta)
#   SKIP_SSL=1      pula o certbot (instale o certificado depois manualmente)
#   SKIP_AI=1       pula o microsserviço de IA (FastAPI) — recomendado se não usar
#
set -euo pipefail

DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
  echo "Uso: sudo ./install.sh seu-dominio.com.br" >&2
  exit 1
fi
if [ "$(id -u)" -ne 0 ]; then
  echo "Execute como root (sudo)." >&2
  exit 1
fi

APP_DIR="/opt/tfpipas/app"
WEB_ROOT="/var/www/tfpipas"
BACKUP_DIR="/var/backups/tfpipas"
REPO_URL="${REPO_URL:-https://github.com/efsosud-rgb/tf-pipas-system.git}"
BRANCH="${BRANCH:-arena/d3cdbd60-tf-pipas-system}"
SKIP_SSL="${SKIP_SSL:-0}"
SKIP_AI="${SKIP_AI:-0}"

log() { echo -e "\n\033[1;33m==> $*\033[0m"; }

log "1/9 Atualizando pacotes e instalando dependências de sistema"
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y git curl unzip sqlite3 rsync ufw \
  nginx certbot python3-certbot-nginx \
  php-cli php-mbstring php-xml php-curl php-zip php-bcmath php-sqlite3 php-intl php-gd \
  composer python3 python3-venv python3-pip

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -c2- | cut -d. -f1)" -lt 20 ]; then
  log "     Instalando Node.js 22.x (NodeSource)"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

log "2/9 Preparando diretórios"
mkdir -p /opt/tfpipas "$WEB_ROOT" "$BACKUP_DIR"

log "3/9 Obtendo o código-fonte (branch: $BRANCH)"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch origin
  git -C "$APP_DIR" checkout "$BRANCH"
  git -C "$APP_DIR" pull --ff-only origin "$BRANCH"
else
  git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
fi

log "4/9 Backend Laravel"
cd "$APP_DIR/backend"
composer install --no-dev --optimize-autoloader --no-interaction
if [ ! -f .env ]; then
  cp .env.example .env
fi
# Ajustes de produção no .env
sed -i -E 's/^APP_ENV=.*/APP_ENV=production/' .env
sed -i -E 's/^APP_DEBUG=.*/APP_DEBUG=false/' .env
sed -i -E "s|^APP_URL=.*|APP_URL=https://${DOMAIN}|" .env
sed -i -E 's/^DB_CONNECTION=.*/DB_CONNECTION=sqlite/' .env
grep -q '^APP_KEY=base64:' .env || php artisan key:generate --force
touch database/database.sqlite
php artisan migrate --force
php artisan optimize
# Nunca criar admin com senha padrão: usar env ou perguntar interativamente
if [ -n "${ADMIN_EMAIL:-}" ] && [ -n "${ADMIN_PASSWORD:-}" ]; then
  php artisan tf-pipas:create-admin "${ADMIN_NAME:-Administrador}" "$ADMIN_EMAIL" --password="$ADMIN_PASSWORD"
else
  php artisan tf-pipas:create-admin
fi
chown -R www-data:www-data storage bootstrap/cache database
chmod -R ug+rwx storage bootstrap/cache database

log "5/9 Frontend (build de produção, mesmo domínio — sem CORS)"
cd "$APP_DIR/frontend"
npm ci --no-audit --no-fund
VITE_API_URL= VITE_AI_URL= npm run build
rsync -a --delete "$APP_DIR/frontend/dist/" "$WEB_ROOT/"
chown -R www-data:www-data "$WEB_ROOT"

log "6/9 Serviço de IA (FastAPI) — opcional"
if [ "$SKIP_AI" = "1" ]; then
  echo "     SKIP_AI=1 — ignorando. Comente o bloco /api/ai/ no Nginx se não for usar."
else
  cd "$APP_DIR/ai-service"
  python3 -m venv .venv
  ./.venv/bin/pip install --quiet --upgrade pip
  ./.venv/bin/pip install --quiet -r requirements.txt || echo "     AVISO: falha ao instalar deps de IA; serviço de IA ficará indisponível (PDV funciona normalmente)."
  cp "$APP_DIR/deploy/tf-pipas-ai.service" /etc/systemd/system/tf-pipas-ai.service
  chown -R www-data:www-data "$APP_DIR/ai-service"
  systemctl daemon-reload
  systemctl enable --now tf-pipas-ai || echo "     AVISO: serviço de IA não subiu; veja: journalctl -u tf-pipas-ai -e"
fi

log "7/9 systemd (backend) + Nginx"
cp "$APP_DIR/deploy/tf-pipas-backend.service" /etc/systemd/system/tf-pipas-backend.service
systemctl daemon-reload
systemctl enable --now tf-pipas-backend
sleep 2
systemctl --no-pager --full status tf-pipas-backend || true

sed "s/DOMINIO/${DOMAIN}/g" "$APP_DIR/deploy/nginx-tf-pipas.conf" > /etc/nginx/sites-available/tf-pipas
ln -sf /etc/nginx/sites-available/tf-pipas /etc/nginx/sites-enabled/tf-pipas
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

log "8/9 Firewall (UFW)"
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable

log "9/9 Certificado SSL (Let's Encrypt)"
if [ "$SKIP_SSL" = "1" ]; then
  echo "     SKIP_SSL=1 — rode depois:  certbot --nginx -d ${DOMAIN}"
else
  echo "     ATENÇÃO: o DNS A de '${DOMAIN}' deve apontar para este servidor ANTES deste passo."
  certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email || \
    echo "     AVISO: certbot falhou (verifique DNS/propagação). Rode manualmente: certbot --nginx -d ${DOMAIN}"
fi

chmod +x "$APP_DIR/deploy/backup-sqlite.sh" || true

cat <<EOF

============================================================
 TF Pipas System instalado!
   Domínio:   https://${DOMAIN}
   API:       http://127.0.0.1:8000 (via Nginx em /api/)
   Logs:      journalctl -u tf-pipas-backend -f   |   /var/log/nginx/tfpipas-*.log
   Backup:    ${APP_DIR}/deploy/backup-sqlite.sh  (agende no cron: 0 3 * * * ...)
   Atualizar: veja deploy/DEPLOY.md, seção "Atualizando o sistema"
 Crie/atualize o admin quando quiser:  php artisan tf-pipas:create-admin
============================================================
EOF

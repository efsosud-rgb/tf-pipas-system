# Acesso remoto e atualização automática — TF Pipas no PC da loja

Objetivo: você ver/consertar o sistema de qualquer lugar (celular, casa, Arena),
fazer o ajuste no repositório e o **PC da loja atualizar sozinho**, sem ninguém
tocar nele. Custo: R$ 0.

## Arquitetura

```
                (você, de qualquer lugar)
        ┌───────────────────────────┐
        │  Arena/Chat → eu ajusto   │
        │  o código → git push      │
        └─────────────┬─────────────┘
                      ▼
        GitHub: branch arena/d3cdbd60-tf-pipas-system
                      │  PC da loja puxa a cada 5 min
                      │  (ou: GitHub Actions self-hosted runner)
                      ▼
        PC da loja: php artisan serve :8000  ←── acesso via Tailscale
        dados: backend/database/database.sqlite (disco do PC)
```

## Parte 1 — Acesso remoto com Tailscale (privado, grátis)

1. No PC da loja: baixe em **tailscale.com/download** (Windows) → instalou,
   clique no ícone → **Log in** → entre com sua conta (Google ou Microsoft).
2. Anote o nome/IP que o Tailscale dá ao PC, ex.: `tfpipas-loja` ou `100.x.y.z`
   (`tailscale status` no cmd mostra).
3. No seu celular e/ou notebook: instale o **Tailscale** → mesmo login.
4. Abra no navegador remoto: **http://tfpipas-loja:8000** (ou http://100.x.y.z:8000)
   — você está dentro do sistema da loja, de qualquer lugar do mundo.

Por que não um link público? Expor o sistema na internet sem proteção colocaria
vendas, estoque, preços e dados de clientes (LGPD) ao alcance de qualquer um.
O Tailscale cria uma VPN privada: só os seus aparelhos entram. Se um dia quiser
uma URL pública, use Tailscale **Funnel** (ou Cloudflare Tunnel) com
autenticação — me avise antes que a gente conversa sobre os riscos.

> Importante: o PC da loja precisa estar ligado e com internet para o acesso
> remoto e para a atualização automática. Se cair a luz, quando voltar o
> sistema sobe sozinho (veja o Passo 6 do PC-DA-LOJA.md) e a próxima verificação
> de atualização aplica o que ficou pendente.

## Parte 2 — Atualização automática via Task Scheduler (5 min)

No **PC da loja**, cmd como Administrador:

```bat
schtasks /create /tn "TF Pipas - Atualizacao" /sc minute /mo 5 /tr "C:\tf-pipas\deploy\atualizar-tf-pipas.bat" /f
```

Isso agenda a execução a cada 5 minutos. O script:

1. `git fetch` e compara o HEAD local com `origin/arena/d3cdbd60-tf-pipas-system`.
2. Sem novidades → sai em segundos, sem mexer em nada.
3. Com novidades → `git pull --ff-only` → `composer install` → `php artisan migrate --force`
   → rebuild do frontend (`npm ci` + `npm run build`) → copia `dist/` para `backend/public`
   → **reinicia o backend** (mata a janela "TF Pipas - Backend" e sobe de novo).
4. **Backup automático do banco** (`D:\Backups-TF-Pipas\database-antes-update-<data>.sqlite`)
   é feito ANTES de qualquer mudança. Se um update der errado, restaure com
   `deploy\restaurar-backup.bat`. Detalhes dos cenários em `deploy/ATUALIZAR-SEM-PERDER-DADOS.md`.
5. Tudo registrado em **`deploy/atualizacao.log`** (confira depois de qualquer update).

**Ciclo de manutenção típico:**
1. Algo quebrou na loja → você me chama aqui e me mostro o erro (texto/print).
2. Eu corrijo no repositório e faço push para a branch.
3. Em até 5 minutos o PC da loja atualiza sozinho (e reinicia o backend).
4. Você confirma na próxima venda que voltou ao normal.

Notas honestas:
- `git pull --ff-only` protege de conflitos: se alguém editou arquivos direto no
  PC, a atualização **falha com segurança** (nada quebra) e o log mostra o motivo.
- O `.env` do PC **não é versionado** — suas senhas/chaves nunca sobem para o GitHub.
- A primeira execução pode demorar ~2–5 min (npm ci). As seguintes, segundos.
- Quer algo na hora, sem esperar 5 min? Rode manualmente
  `C:\tf-pipas\deploy\atualizar-tf-pipas.bat` duas vezes (primeira baixa, segunda aplica).

## Parte 3 (opcional, "pro") — GitHub Actions self-hosted runner

Em vez de *poll* a cada 5 minutos, o GitHub dispara a atualização em segundos
a cada push. Requer registrar o PC como runner:

1. GitHub → repositório → **Settings → Actions → Runners → New self-hosted
   runner** → Windows → x64.
2. Siga os comandos que o GitHub mostra (baixar `actions-runner-win-x64-*.zip`,
   `.\config.cmd --url https://github.com/efsosud-rgb/tf-pipas-system --token XXXX --labels tf-pipas-pc-loja`).
3. Rode como serviço: `.\svc.sh install` (ou `.\run.cmd` numa janela minimizada).
4. Pronto: o workflow **`deploy-pc-loja.yml`** (já incluído no repositório) roda
   a cada push na branch — instala, migra, builda e reinicia o backend.

Se quiser ir por aqui, me avise: eu registro o runner com você passo a passo.

## Parte 4 — E se der pane total na loja?

1. Desligue e ligue o PC (o sistema volta sozinho).
2. Se o banco corromper: copie o backup mais recente de `D:\Backups-TF-Pipas`
   por cima de `backend\database\database.sqlite` (sistema fechado) → voltou.
3. Se o Windows inteiro se perder: formatei, instalei tudo de novo
   (PC-DA-LOJA.md), restaurei o backup → loja operando de novo.
4. Se nada disso resolver: me chame aqui no Arena — eu corrijo o repositório,
   faço push e o PC da loja se atualiza sozinho em até 5 minutos.

## O que isto NÃO faz (seja honesto com a equipe)

- Não fiscaliza se a loja abriu o caixa hoje (não é vigia, é sistema de gestão).
- Não protege de chamar o PC de "arquivo" de terceiro: se alguém instalar
  programa suspeito, o sistema não tem antivírus embutido.
- NFC-e continua **SIMULADA** — homologação fiscal é outro projeto (certificado + provedora).

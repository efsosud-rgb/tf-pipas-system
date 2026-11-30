# Instalar o TF Pipas no PC da loja (Windows) — passo a passo

Este guia leva o sistema do zero ao ponto de venda funcionando no
computador da loja, **sem internet e sem mensalidade**. Tempo médio: 40–60 min.

> Resumo do que acontece: o PC vira o "servidor" da loja (só ele precisa ficar
> ligado). O vendedor abre o sistema clicando num ícone na Área de Trabalho.
> Os dados ficam num único arquivo no disco do PC (`backend\database\database.sqlite`).

---

## Arquivo único `TF-Pipas-Setup.bat`

Na raiz do repositório existe o **`TF-Pipas-Setup.bat`**: um arquivo só, para
mandar ao dono. Ele baixa o sistema do GitHub (repositório público), extrai em
`C:\tf-pipas` e roda a "Instalação guiada" abaixo. Requer internet, Laragon e
Node LTS no PC. É a forma mais simples — um anexo só.

## Instalação guiada (recomendada para quem não é da área)

Além dos passos manuais abaixo, o ZIP **`TF-Pipas-cloud-deploy.zip`** traz o
**`Instalar-TF-Pipas.bat`** na raiz: extraia em `C:\tf-pipas` e dê **duplo clique**
— ele instala backend, banco, migrações, atalho no desktop e inicialização
sozinho (só pede o Laragon instalado antes). Se algo falhar, ele para e aponta
o log — aí use o passo a passo manual abaixo.

## O que você precisa

| Item | Como conseguir | Custo |
|---|---|---|
| Windows 10/11 (64 bits) | o PC da loja do jeito que está | – |
| **Google Chrome** | google.com/chrome | grátis |
| **PHP 8.3+ com Composer** | instalador oficial do PHP for Windows (windows.php.net/download) ou o **Laragon** (laragon.org/download — já traz PHP + Composer) | grátis |
| **Node.js 20+ (LTS)** | nodejs.org → "LTS" — necessário para compilar o frontend (e para as atualizações automáticas); quem instalou pelo ZIP pronto pode pular o Passo 3 | grátis |
| **Git** | git-scm.com | grátis |
| Acesso ao repositório | github.com/efsosud-rgb/tf-pipas-system (branch `arena/d3cdbd60-tf-pipas-system`) | — |

Dica: instalar o **Laragon** resolve PHP+Composer de uma vez e é a opção mais fácil.
Abaixo uso "C:\tf-pipas" como pasta do sistema — se instalar em outro lugar, troque o caminho nos `.bat`.

---

## Passo 1 — Baixar o código da loja

**Opção A (com Git):**
```bat
cd C:\
git clone -b arena/d3cdbd60-tf-pipas-system https://github.com/efsosud-rgb/tf-pipas-system.git tf-pipas
```

**Opção B (ZIP pronto, sem Git):** use o arquivo **`TF-Pipas-cloud-deploy.zip`**
(entregue junto com este guia) → extraia para `C:\tf-pipas`.
Ele já vem com o frontend compilado dentro de `backend\public` — nesse caso
pule o Passo 3 (ou rode mesmo assim, é inofensivo).
⚠️ Sem Git, as atualizações automáticas por push (`deploy/atualizar-tf-pipas.bat`)
**não funcionam** — para isso use a Opção A.

## Passo 2 — Instalar o backend (Laravel)

```bat
cd C:\tf-pipas\backend
copy .env.example .env
composer install --no-dev
php artisan key:generate
```

Crie o banco (um arquivo vazio):
```bat
if not exist database\database.sqlite type nul > database\database.sqlite
```

Edite o `.env` (Bloco de Notas) e confira estas linhas:
```ini
APP_NAME="TF Pipas"
APP_ENV=production
APP_DEBUG=false
APP_URL=http://localhost:8000
DB_CONNECTION=sqlite
```

Crie as tabelas:
```bat
php artisan migrate --force
```
> Não precisa de `--seed`. O banco começa **zerado de propósito**;
> o catálogo real você cria pelo sistema (aba Produtos & Pricing).

## Passo 3 — Construir o frontend

> **Se você instalou pelo ZIP pronto** (`backend\public` já preenchido), este
> passo é opcional — pode pular.

```bat
cd C:\tf-pipas\frontend
npm ci
set VITE_API_URL=
set VITE_AI_URL=
npm run build
xcopy /E /I /Y dist\* ..\backend\public\
```
> As linhas `set` vazias fazem o frontend chamar a API no **mesmo endereço** —
> é isso que permite abrir tudo por `http://localhost:8000`.

## Passo 4 — Subir e testar

```bat
cd C:\tf-pipas\backend
php artisan serve --host=0.0.0.0 --port=8000
```
Abra no navegador da máquina: **http://localhost:8000/api/health** — deve responder
`{"status":"healthy",...}`.
Depois abra **http://localhost:8000** — deve aparecer a tela do TF Pipas
(se aparecer a página padrão do Laravel, rode de novo o `xcopy` do Passo 3).

Deixe essa janela minimizada (é o servidor rodando; fechar = sistema fora do ar).

## Passo 5 — Primeiro acesso (uma única vez)

1. Abra **http://localhost:8000** no navegador — aparece a tela
   **"Primeiro acesso: crie o administrador"**.
2. Coloque seu nome e uma senha (mínimo 8 caracteres) → **Criar administrador**.
3. Pronto: cadastre o catálogo real na aba **Produtos & Pricing**
   (custo → preço → margem), lance as despesas em **Financeiro → Despesas & Parcelas**.
4. Teste um dia de vendas antes de liberar para a equipe.

> Esqueceu a senha? No `C:\tf-pipas\backend` rode:
> `php artisan tf-pipas:create-admin "Seu Nome" seu@email.com.br`
> (ele atualiza a senha de forma segura).

## Passo 6 — Ícone na Área de Trabalho e abertura automática

1. Rode `C:\tf-pipas\deploy\Criar-Atalho-TF-Pipas.bat` → cria o ícone
   **"TF Pipas — Gestão da Loja"** (Chrome em modo app, sem barras).
2. Para ligar sozinho com o PC: copie/mova um atalho de
   `C:\tf-pipas\deploy\Iniciar-TF-Pipas.bat` para a pasta de inicialização
   (`Win+R` → `shell:startup` → cole o atalho). O PC liga, o sistema sobe
   sozinho e o navegador abre no PDV.

## Acesso remoto e atualização automática

Para **ver/consertar o sistema de qualquer lugar** e o **PC da loja se atualizar
sozinho a cada push** (sem ninguém tocar nele), veja
[`deploy/ACESSO-REMOTO.md`](ACESSO-REMOTO.md) — Tailscale (VPN privada,
grátis) + `atualizar-tf-pipas.bat` + opção GitHub Actions self-hosted runner.

Para **atualizar sem perder os dados** (mesma pasta, PC novo, migração do
sistema antigo), veja [`deploy/ATUALIZAR-SEM-PERDER-DADOS.md`](ATUALIZAR-SEM-PERDER-DADOS.md).

## Passo 7 — Outros aparelhos da loja (tablet, 2º PC)

1. Descubra o IP deste PC: `Win+R` → `cmd` → `ipconfig` → "Endereço IPv4"
   (ex.: `192.168.0.25`).
2. Libere a porta no Firewall (cmd como Administrador):
   ```bat
   netsh advfirewall firewall add rule name="TF Pipas" dir=in action=allow protocol=TCP localport=8000
   ```
3. Nos outros aparelhos, abra o navegador em `http://192.168.0.25:8000`.
4. (Opcional, recomendado) no roteador, reserve esse IP para o MAC deste PC
   (DHCP reservation) para o endereço nunca mudar.

## Passo 8 — Backup automático (essencial!)

Todo o negócio (vendas, estoque, usuários) está no arquivo
`C:\tf-pipas\backend\database\database.sqlite`.

1. Abra `C:\tf-pipas\deploy\backup-sqlite.bat` no Bloco de Notas e ajuste
   `DEST_DIR` para um lugar **fora do PC principal** (outro disco, pendrive do
   caixa ou uma pasta sincronizada do Google Drive/OneDrive — ex.:
   `D:\Backups-TF-Pipas`).
2. Rode uma vez para testar (deve criar `database-<data>.sqlite` na pasta).
3. Agende todo dia às 03:00 (cmd como Administrador):
   ```bat
   schtasks /create /tn "TF Pipas Backup" /sc daily /st 03:00 /tr "C:\tf-pipas\deploy\backup-sqlite.bat" /f
   ```
4. De vez em quando, **teste a restauração**: copie um backup de volta para
   `backend\database\database.sqlite` (com o sistema fechado) e veja se abre.

> Backup fora do PC principal é o que protege de roubo, raios e HD queimando.
> O backup do Windows (Imagem do Sistema) não substitui o arquivo do banco.

## Dia a dia da loja

- **Ligar:** ligou o PC → sistema sobe sozinho → clica no ícone → vende.
- **Desligar:** feche o Chrome; o backend continua minimizado (pode deixar) ou
  feche a janela "TF Pipas - Backend".
- **Atualizar o sistema:** repita o Passo 1 (com Git: `git pull`), depois
  Passos 2–3 (composer install + npm run build + xcopy) e `php artisan migrate --force`
  se houver migrações novas. Recriar admin não é necessário.
- **Zerar tudo para refazer testes/implantação limpa:**
  `php artisan tf-pipas:zerar-dados --confirm=ZERAR` (apaga vendas/produtos/
  financeiro; **mantém usuários**). Faça backup antes.

## Se algo der errado

| Sintoma | Provável causa / solução |
|---|---|
| `php` não é reconhecido | PHP/Laragon não está no PATH — instale o Laragon ou adicione ao PATH |
| `composer` não encontrado | Instale o Composer (getcomposer.org) ou use o do Laragon |
| Página em branco / erro 500 | Faltam extensões do PHP (sqlite, mbstring, xml, curl, zip, bcmath, intl, gd) — no Laragon: Menu → PHP → php.ini, habilite-as; ou no `.env` confira `APP_URL` e rode `php artisan config:clear` |
| `could not find driver (sqlite)` | Habilite `extension=pdo_sqlite` e `extension=sqlite3` no php.ini |
| `/api/health` responde mas a tela fica preta | Build do frontend não copiado — repita o Passo 3 (xcopy) |
| "Primeiro acesso" aparece mas ninguém devia ver | O banco já foi populado com usuários — é a tela normal só enquanto não existe admin; em produção, crie o admin uma vez e pronto |
| Vendas não aparecem em "Vendas & ABC" | O relatório lê as vendas feitas **neste** sistema — vendas de fora (ex.: caixa de outro programa) não entram |

---

## O que fica fora do escopo deste guia

- **NFC-e fiscal de verdade:** exige certificado digital A1 + credenciamento SEFAZ-RJ
  e uma provedora (Focus NFe, etc.). Hoje a emissão é **SIMULADA** por definição.
- **Impressão térmica 80mm:** o cupom já é formatado para 80mm; a impressão usa a
  bobina do Windows ligada na USB.
- **Acesso de fora da loja (internet):** este PC só atende a rede interna. Se um dia
  quiser acesso de casa, o passo natural é a opção Oracle (`DEPLOY-GRATIS.md`) ou um
  túnel seguro — converse comigo antes de expor a máquina à internet.

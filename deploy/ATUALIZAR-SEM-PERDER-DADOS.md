# Atualizar o TF Pipas SEM perder o que já foi lançado

**Resposta curta:** os dados da loja moram num único arquivo —
`backend\database\database.sqlite` (mais o `backend\.env`, com as chaves).
Esse arquivo **não** vai junto no zip, **não** é versionado no GitHub e
**não** é tocado pelo atualizador — de propósito. O código muda a cada
release; os seus dados ficam onde estão.

## Cenário 1 — Mesmo PC, mesma pasta (o jeito certo de atualizar)

Atualizar por baixo do capô (push → 5 min → atualizador) **nunca** apaga o
banco:

- `git pull --ff-only` só traz arquivos versionados (o sqlite não é um deles);
- o zip também não contém `database.sqlite` nem `.env` (verificado no
  `TF-Pipas-cloud-deploy.zip`);
- **desde agora, o atualizador (`atualizar-tf-pipas.bat`) e o workflow do
  runner fazem backup do banco em `D:\Backups-TF-Pipas` ANTES de tocar em
  qualquer coisa.** Se algo der errado, o backup pré-update está lá.

Ou seja: **mandar uma versão nova por cima = loja perde nada.** Nem precisa
de zip — o caminho oficial é commit na branch + push.

### "Extraí o zip por cima do C:\tf-pipas mesmo assim"

Funciona sem apagar dados (o zip não traz sqlite/.env), mas fica bagunçado
misturando arquivos. Prefira sempre o atualizador. Se já extraiu, só confirme
que `backend\database\database.sqlite` ainda existe e reinicie pelo
`Iniciar-TF-Pipas.bat`.

## Cenário 2 — PC novo, formatou o PC, ou instalação do zero

Aí sim: o sistema novo nasce **vazio**. O banco não se teletransporta sozinho.
Receita (15–20 min):

1. **No PC antigo**, rode `deploy\backup-sqlite.bat` → gera
   `D:\Backups-TF-Pipas\database-<data-hora>.sqlite`. Copie esse arquivo (e,
   se existir, o `backend\.env` do PC antigo) para um pendrive.
2. **No PC novo**, instale tudo seguindo `deploy\PC-DA-LOJA.md` normalmente.
3. **Antes de abrir para a loja**, restaure os dados:
   - jeito fácil: `deploy\restaurar-backup.bat` (novo) — copia o backup mais
     recente para `backend\database\database.sqlite` após pedir a confirmação
     `RESTAURAR` e preservar o banco atual ao lado; ou
   - jeito manual: copie o `database-<data>.sqlite` do pendrive por cima de
     `backend\database\database.sqlite` e copie também o `.env` antigo.
4. Abra o sistema e confira: vendas, estoque e clientes devem ser idênticos
   ao estado do PC antigo.

> Copiar o `.env` antigo preserva a `APP_KEY` — sem ela, valores criptografados
> gravados no banco não decodificam na instalação nova.

## Cenário 3 — Migrar do sistema ANTIGO (o TF Pipas de desktop)

Aqui é **migração de dados**, não cópia: nenhum programa consegue ler o banco
de outro sozinho.

- Se o sistema antigo **exporta CSV/Excel** (produtos, clientes, estoque),
  eu crio um importador para essa exportação — me mande uma amostra do
  arquivo (o próprio CSV/XLSX ou prints das telas).
- Histórico de vendas do sistema antigo: normalmente não compensa migrar
  linha a linha. Plano comum e honesto: importar **produtos + saldos de
  estoque** (o essencial para operar) e começar o financeiro/vendas do zero —
  o histórico antigo continua consultável no programa antigo.
- Se o sistema antigo **não exporta nada**, não existe solução mágica:
  ou se levanta os dados manualmente (produtos/estoque), ou se começa limpo.

## Regra de ouro

**Backup antes de qualquer atualização.** Já é automático no atualizador e no
workflow; para um backup fora de hora, rode `deploy\backup-sqlite.bat`.
Para voltar atrás depois de um update ruim: `deploy\restaurar-backup.bat`.

# TF Pipas System

ERP modular para operação da TF Pipas, com interface React, API Laravel, serviço de IA local e visualização 3D de produtos.

## Escopo funcional

- PDV para registro de vendas, recebimento e baixa de estoque.
- Cadastro e consulta de produtos e matérias-primas.
- Ordens de produção baseadas em composição BOM.
- Indicadores gerenciais e fluxo de caixa por período.
- Interface 3D interativa da pipa.
- Assistente conectado aos dados atuais do ERP e ao Ollama local.

Emissão fiscal eletrônica não faz parte do escopo operacional desta versão.

## Arquitetura

| Componente | Tecnologia | Porta padrão |
|---|---|---:|
| Frontend | React, TypeScript, Vite, Tailwind CSS, Three.js | 3000 |
| Backend | Laravel 13, PHP 8.3, Sanctum, SQLite/MySQL | 8000 |
| Serviço de IA | FastAPI, scikit-learn, HTTPX | 8001 |
| Modelo local | Ollama (modelo configurável) | 11434 |

## Segurança e acesso

- As rotas de negócio do Laravel exigem token Bearer emitido pelo Sanctum.
- Somente health check e login são públicos.
- Tokens do frontend expiram em 12 horas e ficam armazenados na sessão do navegador.
- O login é limitado a cinco tentativas por minuto.
- Não existe usuário/senha padrão criado pelo seeder.
- O serviço de IA encaminha o token do usuário ao Laravel antes de consultar informações do ERP.
- CORS é limitado às origens declaradas em `FRONTEND_ORIGINS`.

### Criar o primeiro administrador

Dentro de `backend/`, depois da instalação e das migrations:

```bash
php artisan tf-pipas:create-admin
```

O comando solicita nome, e-mail e senha (mínimo de 12 caracteres). Não há credenciais padrão no repositório.

## Inicialização local

### 1. Backend Laravel

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
php artisan migrate --seed
php artisan tf-pipas:create-admin
php artisan serve --host=127.0.0.1 --port=8000
```

Configure `FRONTEND_ORIGINS` no `.env` se o frontend for servido em outra origem.

### 2. Frontend React

```bash
cd frontend
cp .env.example .env
npm ci
npm run dev -- --host 127.0.0.1 --port 3000
```

Acesse `http://localhost:3000` e entre com o administrador criado no passo anterior.

### 3. Serviço de IA

O serviço de IA consulta os dados pelo backend e exige o mesmo token da sessão do ERP.

```bash
cd ai-service
python -m venv .venv
# Ative o ambiente virtual antes de continuar
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --host 127.0.0.1 --port 8001 --env-file .env
```

Configure Ollama localmente e disponibilize o modelo informado em `OLLAMA_MODEL` (padrão: `qwen3.5:14b`). O serviço retorna erro explícito quando o Ollama não está disponível; não substitui a resposta do modelo por texto simulado.

## Camada de IA

- O chat consulta produtos, materiais, ordens de produção, DRE e fluxo de caixa no ERP usando o token autenticado.
- A recuperação contextual atual usa TF-IDF sobre os dados retornados pelo ERP.
- A geração de texto é feita pela API local do Ollama.
- As ferramentas consultam os dados atuais de materiais, BOM, financeiro e projeção.
- O endpoint `POST /mcp` disponibiliza operações JSON-RPC `initialize`, `ping`, `tools/list` e `tools/call`.
- Não há integração pgvector nesta versão.
- A previsão Ridge usa um perfil sazonal codificado de referência; ainda não é treinada com o histórico transacional da TF Pipas nem com dados meteorológicos em tempo real.

## Testes e qualidade

Backend:

```bash
cd backend
php artisan test
```

Frontend:

```bash
cd frontend
npm ci
npm run build
npm run lint
```

Serviço de IA:

```bash
cd ai-service
pytest -q
```

O workflow `.github/workflows/quality.yml` executa testes Laravel, build TypeScript e testes FastAPI em pushes e pull requests.

## Observações operacionais

- O custo unitário de cada item vendido é registrado no momento do checkout para calcular o CPV histórico.
- A produção atualiza o custo do produto pelo custo médio ponderado entre o estoque existente e o novo lote.
- PIX e cartão exigem confirmação manual explícita de recebimento no banco/terminal externo; o ERP não consulta adquirentes.
- A previsão de demanda padrão inicia no próximo mês do calendário de Brasília; suas variáveis sazonais continuam sendo dados de referência.
- Vendas anteriores à migration de custo unitário permanecem sem esse dado; a DRE sinaliza quando o CPV do período está incompleto.
- A movimentação de caixa exibida é o fluxo líquido do mês e não inclui saldo inicial de caixa/bancos.
- PIX e cartões são registros manuais: confirme o recebimento no banco/terminal externo antes de concluir; não há integração bancária ou adquirente.
- O projeto deve ser validado em ambiente de teste antes de receber dados reais da empresa.

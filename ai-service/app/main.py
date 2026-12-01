from __future__ import annotations

import asyncio
import json
from datetime import datetime
from zoneinfo import ZoneInfo
import os
from typing import Any, Literal, Optional

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.mcp_server import MCPRegistry
from app.ml_forecast import ml_forecast_engine

ERP_API_BASE_URL = os.getenv("ERP_API_BASE_URL", "http://127.0.0.1:8000/api").rstrip("/")
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen3.5:14b")
FRONTEND_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]

app = FastAPI(
    title="TF Pipas System - AI Service",
    description="Serviço de IA com contexto ERP autenticado, recuperação TF-IDF, Ollama e endpoint MCP JSON-RPC.",
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
)


class AgentChatRequest(BaseModel):
    agent_type: Literal["commercial", "stock", "finance"]
    message: str = Field(min_length=1, max_length=4000)


class MCPExecuteRequest(BaseModel):
    tool_name: str = Field(min_length=1, max_length=100)
    arguments: dict[str, Any] = Field(default_factory=dict)


class MCPJsonRpcRequest(BaseModel):
    jsonrpc: Literal["2.0"] = "2.0"
    id: str | int | None = None
    method: str
    params: dict[str, Any] = Field(default_factory=dict)


async def require_erp_user(
    authorization: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Autenticação Bearer obrigatória.")

    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            response = await client.get(
                f"{ERP_API_BASE_URL}/auth/me",
                headers={"Authorization": authorization, "Accept": "application/json"},
            )
    except httpx.RequestError as error:
        raise HTTPException(status_code=503, detail="Não foi possível validar a sessão no ERP.") from error

    if response.status_code != 200:
        raise HTTPException(status_code=401, detail="Sessão do ERP inválida ou expirada.")

    return response.json()


async def fetch_erp_snapshot(authorization: str) -> dict[str, Any]:
    endpoints = {
        "products": "products",
        "materials": "materials",
        "production_orders": "production-orders",
        "dre": "financial/dre",
        "cashflow": "financial/cashflow",
    }
    headers = {"Authorization": authorization, "Accept": "application/json"}

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            responses = await asyncio.gather(
                *[
                    client.get(f"{ERP_API_BASE_URL}/{path}", headers=headers)
                    for path in endpoints.values()
                ]
            )
    except httpx.RequestError as error:
        raise HTTPException(status_code=503, detail="Falha ao consultar os dados atuais do ERP.") from error

    snapshot: dict[str, Any] = {}
    for (key, _), response in zip(endpoints.items(), responses):
        if response.status_code == 401:
            raise HTTPException(status_code=401, detail="Sessão expirada durante a consulta ao ERP.")
        if response.status_code != 200:
            raise HTTPException(status_code=502, detail=f"Falha do ERP ao consultar {key}.")
        snapshot[key] = response.json()

    current_month = datetime.now(ZoneInfo("America/Sao_Paulo")).month
    next_month = (current_month % 12) + 1
    snapshot["forecast"] = ml_forecast_engine.forecast_next_months(start_month=next_month, count=6)
    return snapshot


def build_documents(snapshot: dict[str, Any]) -> list[dict[str, str]]:
    documents: list[dict[str, str]] = []

    for product in snapshot.get("products", []):
        bom = product.get("bom_items") or product.get("bomItems") or []
        documents.append({
            "source": f"produto:{product.get('id')}",
            "text": (
                f"Produto {product.get('name')}; código {product.get('code')}; "
                f"categoria {product.get('category')}; preço {product.get('price')}; "
                f"custo unitário {product.get('cost_price')}; estoque {product.get('stock_qty')}; "
                f"composição BOM {json.dumps(bom, ensure_ascii=False)}"
            ),
        })

    for material in snapshot.get("materials", []):
        documents.append({
            "source": f"material:{material.get('id')}",
            "text": (
                f"Insumo {material.get('name')}; código {material.get('code')}; "
                f"categoria {material.get('category')}; unidade {material.get('unit')}; "
                f"saldo {material.get('stock_qty')}; estoque mínimo {material.get('min_stock')}; "
                f"custo unitário {material.get('cost_unit')}"
            ),
        })

    for order in snapshot.get("production_orders", []):
        documents.append({
            "source": f"ordem:{order.get('id')}",
            "text": (
                f"Ordem de produção {order.get('order_number')}; produto {order.get('product_id')}; "
                f"quantidade planejada {order.get('target_quantity')}; "
                f"quantidade produzida {order.get('produced_quantity')}; "
                f"status {order.get('status')}; custo {order.get('total_cost')}"
            ),
        })

    dre = snapshot.get("dre") or {}
    cashflow = snapshot.get("cashflow") or {}
    documents.append({
        "source": "financeiro:dre",
        "text": "Indicadores DRE atuais do ERP: " + json.dumps(dre, ensure_ascii=False),
    })
    documents.append({
        "source": "financeiro:cashflow",
        "text": "Fluxo de caixa atual do ERP: " + json.dumps(cashflow, ensure_ascii=False),
    })

    return [item for item in documents if item["text"].strip()]


def retrieve_relevant_documents(question: str, documents: list[dict[str, str]], top_k: int = 4) -> list[dict[str, str]]:
    if not documents:
        return []

    corpus = [item["text"] for item in documents]
    vectorizer = TfidfVectorizer(ngram_range=(1, 2), strip_accents="unicode")
    matrix = vectorizer.fit_transform(corpus)
    question_vector = vectorizer.transform([question])
    scores = cosine_similarity(question_vector, matrix).ravel()

    ranked = sorted(range(len(documents)), key=lambda index: float(scores[index]), reverse=True)
    return [
        {**documents[index], "relevance": round(float(scores[index]), 4)}
        for index in ranked[:top_k]
        if scores[index] > 0
    ]


async def call_ollama(system_prompt: str, user_prompt: str) -> str:
    payload = {
        "model": OLLAMA_MODEL,
        "stream": False,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "options": {"temperature": 0.2},
    }

    try:
        async with httpx.AsyncClient(timeout=90.0) as client:
            response = await client.post(f"{OLLAMA_BASE_URL}/api/chat", json=payload)
            response.raise_for_status()
    except httpx.RequestError as error:
        raise HTTPException(
            status_code=503,
            detail=f"Ollama indisponível em {OLLAMA_BASE_URL}. Inicie o Ollama e confirme o modelo {OLLAMA_MODEL}.",
        ) from error
    except httpx.HTTPStatusError as error:
        raise HTTPException(status_code=502, detail="Ollama retornou uma resposta de erro.") from error

    content = response.json().get("message", {}).get("content", "").strip()
    if not content:
        raise HTTPException(status_code=502, detail="Ollama retornou uma resposta vazia.")
    return content


def execute_tool(tool_name: str, arguments: dict[str, Any], snapshot: dict[str, Any]) -> dict[str, Any]:
    return MCPRegistry.execute_tool(tool_name, arguments, snapshot)


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "service": "tf-pipas-ai-service",
        "engine": "Ollama API + authenticated ERP context + TF-IDF retrieval",
        "configured_model": OLLAMA_MODEL,
    }


@app.get("/api/ai/mcp/tools")
async def list_mcp_tools(_user: dict[str, Any] = Depends(require_erp_user)):
    return {"tools": MCPRegistry.get_tools_manifest()}


@app.post("/api/ai/mcp/execute")
async def execute_mcp_tool(
    req: MCPExecuteRequest,
    authorization: Optional[str] = Header(default=None),
    _user: dict[str, Any] = Depends(require_erp_user),
):
    snapshot = await fetch_erp_snapshot(authorization or "")
    return {
        "tool": req.tool_name,
        "result": execute_tool(req.tool_name, req.arguments, snapshot),
    }


@app.get("/api/ai/ml/projections")
async def get_ml_sales_projections(
    start_month: Optional[int] = Query(default=None, ge=1, le=12),
    count: int = Query(default=6, ge=1, le=12),
    _user: dict[str, Any] = Depends(require_erp_user),
):
    return {
        "algorithm": "Ridge Regression",
        "region": "Rio de Janeiro / Zona Oeste & Baixada",
        "data_quality": "Perfil sazonal de referência codificado; não representa treino com histórico transacional da empresa.",
        "forecast": ml_forecast_engine.forecast_next_months(
            start_month=start_month or ((datetime.now(ZoneInfo("America/Sao_Paulo")).month % 12) + 1),
            count=count,
        ),
    }


@app.post("/api/ai/chat")
async def chat_with_agent(
    req: AgentChatRequest,
    authorization: Optional[str] = Header(default=None),
    _user: dict[str, Any] = Depends(require_erp_user),
):
    snapshot = await fetch_erp_snapshot(authorization or "")
    documents = build_documents(snapshot)
    rag_sources = retrieve_relevant_documents(req.message, documents)

    agent_tools = {
        "commercial": "generate_sales_projection",
        "stock": "check_raw_material_stock",
        "finance": "get_financial_kpis",
    }
    tool_name = agent_tools[req.agent_type]
    tool_arguments: dict[str, Any] = {}
    tool_result = execute_tool(tool_name, tool_arguments, snapshot)

    context = {
        "agent": req.agent_type,
        "retrieved_erp_context": rag_sources,
        "tool": {"name": tool_name, "result": tool_result},
    }
    system_prompt = (
        "Você é o assistente operacional da TF Pipas. Responda em português do Brasil. "
        "Use apenas os dados do contexto fornecido. Não invente saldos, faturamento, margem, "
        "previsões, normas ou operações. Quando o dado não estiver presente, declare a limitação. "
        "Diferencie valores efetivamente consultados de estimativas do modelo."
    )
    user_prompt = (
        f"Pergunta do usuário: {req.message}\n\n"
        f"Contexto atual consultado no ERP e resultado da ferramenta: "
        f"{json.dumps(context, ensure_ascii=False, default=str)}"
    )
    reply = await call_ollama(system_prompt, user_prompt)

    return {
        "agent": req.agent_type,
        "role": f"Hermes {req.agent_type}",
        "model": OLLAMA_MODEL,
        "rag_method": "TF-IDF sobre dados atuais do ERP",
        "rag_sources": rag_sources,
        "mcp_tool_triggered": tool_name,
        "tool_result": tool_result,
        "reply": reply,
    }


@app.post("/mcp")
async def mcp_json_rpc(
    req: MCPJsonRpcRequest,
    authorization: Optional[str] = Header(default=None),
    _user: dict[str, Any] = Depends(require_erp_user),
):
    if req.method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req.id,
            "result": {
                "protocolVersion": "2025-03-26",
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {"name": "tf-pipas-erp-tools", "version": "1.0.0"},
            },
        }

    if req.method == "notifications/initialized":
        return Response(status_code=202)

    if req.method == "ping":
        return {"jsonrpc": "2.0", "id": req.id, "result": {}}

    if req.method == "tools/list":
        return {
            "jsonrpc": "2.0",
            "id": req.id,
            "result": {"tools": MCPRegistry.get_tools_manifest()},
        }

    if req.method == "tools/call":
        name = str(req.params.get("name", ""))
        arguments = req.params.get("arguments") or {}
        snapshot = await fetch_erp_snapshot(authorization or "")
        result = execute_tool(name, arguments, snapshot)
        is_error = "error" in result
        return {
            "jsonrpc": "2.0",
            "id": req.id,
            "result": {
                "content": [{"type": "text", "text": json.dumps(result, ensure_ascii=False)}],
                "isError": is_error,
            },
        }

    return {
        "jsonrpc": "2.0",
        "id": req.id,
        "error": {"code": -32601, "message": f"Método não implementado: {req.method}"},
    }

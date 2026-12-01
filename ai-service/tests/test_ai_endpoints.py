import pytest
from fastapi.testclient import TestClient
from unittest.mock import AsyncMock
from datetime import datetime
from zoneinfo import ZoneInfo

import app.main as main_module

client = TestClient(main_module.app)


@pytest.fixture(autouse=True)
def authenticated_erp_user():
    main_module.app.dependency_overrides[main_module.require_erp_user] = lambda: {"id": 1}
    yield
    main_module.app.dependency_overrides.clear()


def test_health_check():
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert "authenticated ERP context" in data["engine"]


def test_mcp_tools_returns_manifest():
    response = client.get(
        "/api/ai/mcp/tools",
        headers={"Authorization": "Bearer test-token"},
    )
    assert response.status_code == 200
    data = response.json()
    names = {tool["name"] for tool in data["tools"]}
    assert {
        "check_raw_material_stock",
        "simulate_production_capacity",
        "get_financial_kpis",
        "generate_sales_projection",
    }.issubset(names)


def test_mcp_execute_uses_current_erp_materials(monkeypatch):
    snapshot = {
        "materials": [
            {"id": 4, "name": "Bambu 50cm", "code": "BAMBU-01", "stock_qty": 17, "unit": "un"}
        ],
        "products": [],
        "production_orders": [],
        "dre": {},
        "cashflow": {},
        "forecast": [],
    }
    monkeypatch.setattr(
        main_module,
        "fetch_erp_snapshot",
        AsyncMock(return_value=snapshot),
    )

    response = client.post(
        "/api/ai/mcp/execute",
        headers={"Authorization": "Bearer test-token"},
        json={"tool_name": "check_raw_material_stock", "arguments": {"material_query": "bambu"}},
    )

    assert response.status_code == 200
    assert response.json()["result"]["materials"][0]["stock_qty"] == 17


def test_agent_chat_uses_ollama_and_retrieved_erp_context(monkeypatch):
    snapshot = {
        "products": [],
        "materials": [
            {"id": 4, "name": "Bambu 50cm", "code": "BAMBU-01", "stock_qty": 17, "unit": "un"}
        ],
        "production_orders": [],
        "dre": {"gross_revenue": 0},
        "cashflow": {"current_balance": 0},
        "forecast": [{"month_label": "Nov", "projected_units": 120}],
    }
    monkeypatch.setattr(
        main_module,
        "fetch_erp_snapshot",
        AsyncMock(return_value=snapshot),
    )
    ollama = AsyncMock(return_value="Há 17 unidades de bambu no estoque consultado.")
    monkeypatch.setattr(main_module, "call_ollama", ollama)

    response = client.post(
        "/api/ai/chat",
        headers={"Authorization": "Bearer test-token"},
        json={"agent_type": "stock", "message": "Qual o estoque de bambu?"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["reply"].startswith("Há 17")
    assert data["model"] == main_module.OLLAMA_MODEL
    assert data["rag_sources"]
    ollama.assert_awaited_once()


def test_mcp_json_rpc_initialize():
    response = client.post(
        "/mcp",
        headers={"Authorization": "Bearer test-token"},
        json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
    )
    assert response.status_code == 200
    assert response.json()["result"]["protocolVersion"] == "2025-03-26"


def test_ai_business_endpoints_reject_missing_bearer_token():
    main_module.app.dependency_overrides.clear()
    response = client.get("/api/ai/mcp/tools")
    assert response.status_code == 401


def test_default_forecast_starts_in_next_brazilian_calendar_month():
    response = client.get(
        "/api/ai/ml/projections",
        headers={"Authorization": "Bearer test-token"},
    )
    assert response.status_code == 200
    expected_month = (datetime.now(ZoneInfo("America/Sao_Paulo")).month % 12) + 1
    assert response.json()["forecast"][0]["month_number"] == expected_month


def test_production_capacity_uses_bom_material_stock():
    snapshot = {
        "products": [{
            "id": 10,
            "name": "Pipa Raia",
            "bom_items": [{
                "quantity_required": 2,
                "material": {"name": "Bambu", "stock_qty": 20},
            }],
        }],
    }
    result = main_module.execute_tool(
        "simulate_production_capacity",
        {"product_id": 10},
        snapshot,
    )
    assert result["max_possible_production"] == 10

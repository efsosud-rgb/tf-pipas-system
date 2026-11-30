from __future__ import annotations

from typing import Any


class MCPRegistry:
    """Ferramentas do servidor MCP que operam sobre um snapshot autenticado do ERP."""

    @staticmethod
    def get_tools_manifest() -> list[dict[str, Any]]:
        return [
            {
                "name": "check_raw_material_stock",
                "description": "Consulta o saldo atual de matérias-primas no ERP.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "material_query": {"type": "string", "description": "Nome ou código do insumo."}
                    },
                    "required": [],
                },
            },
            {
                "name": "simulate_production_capacity",
                "description": "Calcula capacidade produtiva usando a BOM e os saldos atuais do ERP.",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "product_id": {"type": "integer"},
                        "product_type": {"type": "string"},
                    },
                    "required": [],
                },
            },
            {
                "name": "get_financial_kpis",
                "description": "Consulta indicadores financeiros calculados pelo backend do ERP.",
                "inputSchema": {
                    "type": "object",
                    "properties": {"metric": {"type": "string"}},
                    "required": [],
                },
            },
            {
                "name": "generate_sales_projection",
                "description": "Retorna a projeção sazonal disponível no serviço de previsão.",
                "inputSchema": {
                    "type": "object",
                    "properties": {"count": {"type": "integer", "minimum": 1, "maximum": 12}},
                    "required": [],
                },
            },
        ]

    @staticmethod
    def execute_tool(
        tool_name: str,
        args: dict[str, Any],
        context: dict[str, Any],
    ) -> dict[str, Any]:
        if tool_name == "check_raw_material_stock":
            materials = context.get("materials") or []
            query = str(args.get("material_query", "")).strip().casefold()
            matches = [
                material for material in materials
                if not query
                or query in str(material.get("name", "")).casefold()
                or query in str(material.get("code", "")).casefold()
            ]
            return {"materials": matches, "count": len(matches), "source": "ERP /api/materials"}

        if tool_name == "simulate_production_capacity":
            products = context.get("products") or []
            requested_id = args.get("product_id")
            requested_name = str(args.get("product_type", "")).strip().casefold()
            product = next(
                (
                    item for item in products
                    if (requested_id is not None and item.get("id") == requested_id)
                    or (requested_name and requested_name in str(item.get("name", "")).casefold())
                ),
                None,
            )
            if not product:
                return {"error": "Produto não encontrado no ERP."}

            bom_items = product.get("bom_items") or product.get("bomItems") or []
            if not bom_items:
                return {"error": "Produto sem composição BOM cadastrada.", "product": product.get("name")}

            limits = []
            for item in bom_items:
                material = item.get("material") or {}
                required = float(item.get("quantity_required") or 0)
                available = float(material.get("stock_qty") or 0)
                if required <= 0:
                    return {"error": "A BOM contém consumo inválido.", "product": product.get("name")}
                limits.append({
                    "material": material.get("name", "Insumo"),
                    "available": available,
                    "required_per_unit": required,
                    "capacity": int(available // required),
                })

            capacity = min(item["capacity"] for item in limits)
            return {
                "product": product.get("name"),
                "max_possible_production": capacity,
                "material_limits": limits,
                "source": "BOM e saldos atuais do ERP",
            }

        if tool_name == "get_financial_kpis":
            dre = context.get("dre") or {}
            cashflow = context.get("cashflow") or {}
            return {
                "period": dre.get("period"),
                "gross_revenue": dre.get("gross_revenue"),
                "gross_margin_percent": dre.get("gross_margin_percent"),
                "ebitda": dre.get("ebitda"),
                "net_profit": dre.get("net_profit"),
                "cpv_data_complete": dre.get("cpv_data_complete"),
                "current_month_net_movement": cashflow.get("current_balance"),
                "source": "ERP /api/financial/dre e /api/financial/cashflow",
            }

        if tool_name == "generate_sales_projection":
            forecast = context.get("forecast") or []
            count = max(1, min(int(args.get("count", 6)), 12))
            return {
                "forecast": forecast[:count],
                "data_quality": "Modelo sazonal de referência; não treinado com histórico transacional da empresa.",
            }

        return {"error": f"Ferramenta desconhecida: {tool_name}"}

import sys
from fastapi.testclient import TestClient
from api.main import app
from agent_factory.loader import instantiate_builtin_tool, create_api_tool_function, get_memory_db
from agent_factory.schema import ApiToolConfig, MemoryConfig

def test_refinements():
    client = TestClient(app)

    # 1. Test Agno built-in toolkits instantiation
    calc_tool = instantiate_builtin_tool("builtin:calculator")
    print("Calculadora Tool:", calc_tool)
    assert calc_tool is not None

    wiki_tool = instantiate_builtin_tool("builtin:wikipedia")
    print("Wikipedia Tool:", wiki_tool)
    assert wiki_tool is not None

    # 2. Test API Tool generation
    api_cfg = ApiToolConfig(
        name="agify",
        description="Estima idade por nome",
        url="https://api.agify.io?name={query}",
        method="GET",
        param_name="query"
    )
    api_fn = create_api_tool_function(api_cfg)
    print("API Tool Function Name:", api_fn.__name__)
    res = api_fn(query="arthur")
    print("API Tool Function Result:", res)
    assert "age" in res

    # 3. Test Memory Providers
    sqlite_mem = get_memory_db(MemoryConfig(provider="sqlite", db_file="storage/test.db"), "agents/template-agent")
    print("Sqlite Memory Provider:", sqlite_mem)
    assert sqlite_mem is not None

    # 4. Test API Endpoints: /api/test-api-tool
    r = client.post("/api/test-api-tool", json={
        "url": "https://api.agify.io?name={query}",
        "method": "GET",
        "param_name": "query",
        "test_param_value": "maria"
    })
    assert r.status_code == 200
    print("/api/test-api-tool ->", r.json())

    # 5. Test API Endpoints: /api/env
    r = client.get("/api/env")
    assert r.status_code == 200
    print("/api/env ->", r.json())

    print("\n[OK] Todos os testes de refinamento passaram com sucesso!")

if __name__ == "__main__":
    test_refinements()

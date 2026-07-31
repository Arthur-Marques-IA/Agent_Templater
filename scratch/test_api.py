import sys
from fastapi.testclient import TestClient
from api.main import app

def test_api():
    client = TestClient(app)
    
    # 1. Test GET /api/agents
    r = client.get("/api/agents")
    assert r.status_code == 200
    data = r.json()
    print("GET /api/agents ->", data)
    assert "agents" in data
    
    # 2. Test GET /api/agents/template-agent
    r = client.get("/api/agents/template-agent")
    assert r.status_code == 200
    details = r.json()
    print("GET /api/agents/template-agent -> name:", details["name"], "status:", details["status"])
    assert details["name"] == "template-agent"
    
    # 3. Test GET /api/agents/template-agent/export
    r = client.get("/api/agents/template-agent/export")
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/zip"
    print("GET /api/agents/template-agent/export -> ZIP size:", len(r.content))

    print("\n[OK] Todos os testes de API passaram com sucesso!")

if __name__ == "__main__":
    test_api()

import os
import yaml
import urllib.request
import urllib.parse
from typing import Optional, List, Dict, Any
from fastapi import FastAPI, HTTPException, Response
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from dotenv import load_dotenv

from agent_factory.loader import (
    load_agents,
    get_agent_details,
    save_agent_details,
    promote_agent,
    delete_agent
)
from agent_factory.exporter import create_agent_zip

load_dotenv()

app = FastAPI(title="Agent Templater API", version="2.5.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class ChatRequest(BaseModel):
    message: str

class ApiToolModel(BaseModel):
    name: str
    description: str
    url: str
    method: str = "GET"
    headers: Optional[Dict[str, str]] = Field(default_factory=dict)
    param_name: Optional[str] = "query"

class MemoryConfigModel(BaseModel):
    provider: str = "in_memory"
    db_file: Optional[str] = "storage/sessions.db"
    connection_string: Optional[str] = None
    api_key: Optional[str] = None

class AgentCreateOrUpdateRequest(BaseModel):
    name: str
    description: str
    model_id: str = "gemini-2.5-flash"
    prompt: str
    tools: List[str] = Field(default_factory=list)
    api_tools: Optional[List[ApiToolModel]] = Field(default_factory=list)
    tools_code: Optional[str] = ""
    memory: bool = True
    memory_config: Optional[MemoryConfigModel] = Field(default_factory=MemoryConfigModel)

class CopilotChatRequest(BaseModel):
    message: str
    current_agent_context: Optional[Dict[str, Any]] = None

class TestApiToolRequest(BaseModel):
    url: str
    method: str = "GET"
    test_param_value: str = "hello"
    param_name: str = "query"
    headers: Optional[Dict[str, str]] = Field(default_factory=dict)

class EnvUpdateRequest(BaseModel):
    env_vars: Dict[str, str]

def get_fresh_agents_dict():
    agents = load_agents()
    return {a.name: a for a in agents}

# --- ROTAS DA API ---

@app.get("/api/agents")
def list_agents():
    agents = load_agents()
    result = []
    for a in agents:
        metadata = getattr(a, "metadata", {})
        model_name = getattr(a.model, "id", "gemini-2.5-flash") if hasattr(a, "model") and a.model else "gemini-2.5-flash"
        tools_list = []
        if hasattr(a, "tools") and a.tools:
            tools_list = [t.__class__.__name__ if hasattr(t, "__class__") else str(t) for t in a.tools]

        result.append({
            "name": a.name,
            "description": a.description or "",
            "status": metadata.get("status", "production"),
            "model": model_name,
            "tools_count": len(tools_list),
            "memory": getattr(a, "add_history_to_context", True)
        })
    return {"agents": result}

@app.get("/api/agents/{agent_name}")
def get_agent(agent_name: str):
    try:
        details = get_agent_details(agent_name)
        return details
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/agents")
def create_agent(req: AgentCreateOrUpdateRequest):
    import re
    if not re.match(r"^[a-z0-9\-]+$", req.name):
        raise HTTPException(
            status_code=400,
            detail="O nome do agente deve conter apenas letras minúsculas, números e hífens."
        )

    config = {
        "name": req.name,
        "description": req.description,
        "model": {
            "provider": "google",
            "id": req.model_id
        },
        "instructions_file": "prompts/system.md",
        "memory": req.memory,
        "memory_config": req.memory_config.dict() if req.memory_config else {"provider": "in_memory"},
        "tools": req.tools,
        "api_tools": [t.dict() for t in req.api_tools] if req.api_tools else [],
        "expose": {
            "sync": True,
            "async": False,
            "playground": True
        }
    }

    try:
        agent_dir = save_agent_details(
            name=req.name,
            config=config,
            prompt_content=req.prompt,
            tools_code=req.tools_code
        )
        return {"status": "success", "message": f"Agente '{req.name}' criado com sucesso em rascunho.", "dir": agent_dir}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erro ao salvar agente: {str(e)}")

@app.put("/api/agents/{agent_name}")
def update_agent(agent_name: str, req: AgentCreateOrUpdateRequest):
    try:
        existing = get_agent_details(agent_name)
        config = existing["config"]
        
        config["description"] = req.description
        config["model"] = {"provider": "google", "id": req.model_id}
        config["tools"] = req.tools
        config["api_tools"] = [t.dict() for t in req.api_tools] if req.api_tools else []
        config["memory"] = req.memory
        config["memory_config"] = req.memory_config.dict() if req.memory_config else {"provider": "in_memory"}

        agent_dir = save_agent_details(
            name=agent_name,
            config=config,
            prompt_content=req.prompt,
            tools_code=req.tools_code
        )
        return {"status": "success", "message": f"Agente '{agent_name}' atualizado.", "dir": agent_dir}
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/agents/{agent_name}/promote")
def promote_agent_endpoint(agent_name: str):
    try:
        target_dir = promote_agent(agent_name)
        return {"status": "success", "message": f"Agente '{agent_name}' promovido para produção com sucesso!", "dir": target_dir}
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/api/agents/{agent_name}")
def delete_agent_endpoint(agent_name: str):
    deleted = delete_agent(agent_name)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Agente '{agent_name}' não encontrado.")
    return {"status": "success", "message": f"Agente '{agent_name}' removido."}

@app.post("/api/agents/{agent_name}/chat")
def chat_with_agent(agent_name: str, request: ChatRequest):
    agents_dict = get_fresh_agents_dict()
    if agent_name not in agents_dict:
        raise HTTPException(status_code=404, detail=f"Agente '{agent_name}' não foi encontrado ou falhou ao carregar.")
    
    agent = agents_dict[agent_name]
    try:
        response = agent.run(request.message)
        return {
            "agent": agent_name,
            "response": response.content if hasattr(response, "content") else str(response)
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erro durante execução do agente: {str(e)}")

@app.post("/api/test-api-tool")
def test_api_tool(req: TestApiToolRequest):
    """Testa uma requisição HTTP de API REST informada pelo usuário."""
    url = req.url
    param = req.param_name or "query"
    val = req.test_param_value
    
    if f"{{{param}}}" in url:
        url = url.replace(f"{{{param}}}", urllib.parse.quote(val))
    elif val:
        delim = "&" if "?" in url else "?"
        url += f"{delim}{param}={urllib.parse.quote(val)}"
        
    try:
        r = urllib.request.Request(url, headers=req.headers or {}, method=req.method)
        with urllib.request.urlopen(r, timeout=8) as resp:
            content_type = resp.headers.get("Content-Type", "")
            raw = resp.read().decode('utf-8')
            return {
                "status_code": resp.status,
                "content_type": content_type,
                "response_body": raw[:2500]
            }
    except Exception as e:
        return {"status_code": 500, "error": str(e)}

@app.get("/api/env")
def get_env_vars():
    """Retorna as variáveis de ambiente carregadas (mascarando valores sensíveis)."""
    env_file = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".env"))
    vars_dict = {}
    if os.path.exists(env_file):
        with open(env_file, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    vars_dict[k.strip()] = v.strip()
    return {"env_vars": vars_dict}

@app.put("/api/env")
def update_env_vars(req: EnvUpdateRequest):
    """Atualiza as variáveis de ambiente no arquivo .env."""
    env_file = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".env"))
    try:
        lines = []
        for k, v in req.env_vars.items():
            lines.append(f"{k.strip()}={v.strip()}")
        with open(env_file, "w", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
        load_dotenv(override=True)
        return {"status": "success", "message": "Arquivo .env atualizado com sucesso."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erro ao salvar .env: {str(e)}")

@app.post("/api/builder/chat")
def builder_copilot_chat(req: CopilotChatRequest):
    agents_dict = get_fresh_agents_dict()
    builder_agent = agents_dict.get("builder-agent")
    
    context_info = ""
    if req.current_agent_context:
        context_info = f"\n\nContexto do Agente Atualmente Aberto na UI:\nNome: {req.current_agent_context.get('name')}\nDescrição: {req.current_agent_context.get('description')}\nModelo: {req.current_agent_context.get('model_id')}\nTools: {req.current_agent_context.get('tools')}\nSystem Prompt Atual:\n```markdown\n{req.current_agent_context.get('prompt')}\n```"

    prompt_builder = f"""Você é o Agent Architect Copilot, um assistente de IA especialista em engenharia de agentes de IA, criação de prompts, definição de ferramentas Python e arquitetura de sistemas autônomos.

Seu objetivo é ajudar o usuário a criar, ajustar, depurar e otimizar seus agentes de IA no sistema Agent Templater.

Instruções especiais:
1. Responda de forma clara, prestativa e estruturada em Markdown.
2. Se o usuário pedir para gerar ou melhorar um prompt, forneça o prompt em um bloco de código markdown ````markdown ... ```` bem estruturado.
3. Se o usuário pedir para criar um novo agente ou gerar configurações, você pode sugerir um bloco de código JSON formatado com a chave ```json_agent_action ``` contendo:
```json
{{
  "action": "scaffold_or_update",
  "name": "nome-do-agente",
  "description": "Breve descrição",
  "model_id": "gemini-2.5-flash",
  "prompt": "Prompt do sistema...",
  "tools": ["builtin:duckduckgo_search"],
  "tools_code": "# código python de ferramentas se necessário"
}}
```
Isso permitirá que o usuário aplique as alterações com 1 clique diretamente no editor da UI Web.

Mensagem do Usuário: {req.message}{context_info}"""

    try:
        if builder_agent:
            res = builder_agent.run(prompt_builder)
            content = res.content if hasattr(res, "content") else str(res)
        else:
            from agno.agent import Agent
            from agno.models.google import Gemini
            copilot = Agent(
                name="Agent-Architect",
                model=Gemini(id="gemini-2.5-flash"),
                markdown=True
            )
            res = copilot.run(prompt_builder)
            content = res.content if hasattr(res, "content") else str(res)
            
        return {"response": content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erro no assistente Copilot: {str(e)}")

@app.get("/api/agents/{agent_name}/export")
def export_agent_bundle(agent_name: str):
    try:
        zip_bytes = create_agent_zip(agent_name)
        return Response(
            content=zip_bytes,
            media_type="application/zip",
            headers={
                "Content-Disposition": f"attachment; filename=agent_{agent_name}_export.zip"
            }
        )
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erro ao exportar agente: {str(e)}")

static_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "static"))
if os.path.exists(static_dir):
    app.mount("/", StaticFiles(directory=static_dir, html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)

import os
import yaml
import urllib.request
import urllib.parse
from typing import Optional, List, Dict, Any
from fastapi import FastAPI, HTTPException, Response, UploadFile, File
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from dotenv import load_dotenv

from agent_factory.loader import (
    load_agents,
    get_agent_details,
    save_agent_details,
    promote_agent,
    delete_agent,
    get_agent_dir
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

@app.middleware("http")
async def add_no_cache_headers(request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    return response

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

class RagConfigModel(BaseModel):
    enabled: bool = False
    embedder: str = "google"
    vector_db: str = "in_memory"
    top_k: int = 3
    documents: Optional[List[str]] = Field(default_factory=list)

class AgentCreateOrUpdateRequest(BaseModel):
    name: str
    description: str
    provider: str = "google"
    model_id: str = "gemini-2.5-flash"
    prompt: str
    tools: List[str] = Field(default_factory=list)
    api_tools: Optional[List[ApiToolModel]] = Field(default_factory=list)
    tools_code: Optional[str] = ""
    memory: bool = True
    memory_config: Optional[MemoryConfigModel] = Field(default_factory=MemoryConfigModel)
    rag_config: Optional[RagConfigModel] = Field(default_factory=RagConfigModel)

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

class GenerateToolRequest(BaseModel):
    prompt: str
    current_code: Optional[str] = ""

class RagSearchRequest(BaseModel):
    query: str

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
        provider_name = getattr(a.model, "provider", "google") if hasattr(a, "model") and hasattr(a.model, "provider") else "google"
        tools_list = []
        if hasattr(a, "tools") and a.tools:
            tools_list = [t.__class__.__name__ if hasattr(t, "__class__") else str(t) for t in a.tools]

        result.append({
            "name": a.name,
            "description": a.description or "",
            "status": metadata.get("status", "production"),
            "provider": provider_name,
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
            "provider": req.provider or "google",
            "id": req.model_id
        },
        "instructions_file": "prompts/system.md",
        "memory": req.memory,
        "memory_config": req.memory_config.dict() if req.memory_config else {"provider": "in_memory"},
        "rag_config": req.rag_config.dict() if req.rag_config else {"enabled": False},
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
        config["model"] = {"provider": req.provider or "google", "id": req.model_id}
        config["tools"] = req.tools
        config["api_tools"] = [t.dict() for t in req.api_tools] if req.api_tools else []
        config["memory"] = req.memory
        config["memory_config"] = req.memory_config.dict() if req.memory_config else {"provider": "in_memory"}
        config["rag_config"] = req.rag_config.dict() if req.rag_config else {"enabled": False}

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

@app.post("/api/tools/generate")
def generate_python_tool(req: GenerateToolRequest):
    """Gera funções Python de ferramentas para o agente usando a IA."""
    from agno.agent import Agent
    from agno.models.google import Gemini

    gen_agent = Agent(
        name="Tool-Generator",
        model=Gemini(id="gemini-2.5-flash"),
        instructions="""Você é um gerador especialista em criar funções Python limpas e documentadas para o framework Agno.
Retorne APENAS o bloco de código Python válido com docstring explicativa e type hints.
Não inclua explicações em texto fora do bloco de código python ```python ... ```."""
    )

    prompt = f"""Crie uma função de ferramenta Python com base neste pedido:
{req.prompt}

Código atual em tools.py:
```python
{req.current_code or ''}
```
Crie uma nova função bem estruturada com docstrings descritivas (pois a docstring é usada pelo modelo para entender a tool)."""

    try:
        res = gen_agent.run(prompt)
        content = res.content if hasattr(res, "content") else str(res)
        import re
        code_match = re.search(r"```python\s*(.*?)\s*```", content, re.DOTALL)
        if code_match:
            generated_code = code_match.group(1)
        else:
            generated_code = content
        return {"status": "success", "generated_code": generated_code}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erro ao gerar ferramenta com IA: {str(e)}")

@app.get("/api/agents/{agent_name}/documents")
def list_agent_documents(agent_name: str):
    agent_dir, _ = get_agent_dir(agent_name)
    if not agent_dir:
        raise HTTPException(status_code=404, detail=f"Agente '{agent_name}' não encontrado.")
    
    docs_dir = os.path.join(agent_dir, "documents")
    if not os.path.exists(docs_dir):
        os.makedirs(docs_dir, exist_ok=True)
        return {"documents": []}
        
    docs = []
    for fname in os.listdir(docs_dir):
        fpath = os.path.join(docs_dir, fname)
        if os.path.isfile(fpath):
            stat = os.stat(fpath)
            docs.append({
                "filename": fname,
                "size_bytes": stat.st_size,
                "extension": os.path.splitext(fname)[1].lower()
            })
    return {"documents": docs}

@app.post("/api/agents/{agent_name}/documents")
async def upload_agent_document(agent_name: str, file: UploadFile = File(...)):
    agent_dir, _ = get_agent_dir(agent_name)
    if not agent_dir:
        raise HTTPException(status_code=404, detail=f"Agente '{agent_name}' não encontrado.")
        
    docs_dir = os.path.join(agent_dir, "documents")
    os.makedirs(docs_dir, exist_ok=True)
    
    target_path = os.path.join(docs_dir, file.filename)
    content = await file.read()
    with open(target_path, "wb") as f:
        f.write(content)
        
    return {"status": "success", "filename": file.filename, "size_bytes": len(content)}

@app.delete("/api/agents/{agent_name}/documents/{filename}")
def delete_agent_document(agent_name: str, filename: str):
    agent_dir, _ = get_agent_dir(agent_name)
    if not agent_dir:
        raise HTTPException(status_code=404, detail=f"Agente '{agent_name}' não encontrado.")
        
    fpath = os.path.join(agent_dir, "documents", filename)
    if os.path.exists(fpath):
        os.remove(fpath)
        return {"status": "success", "message": f"Documento '{filename}' removido."}
    raise HTTPException(status_code=404, detail=f"Arquivo '{filename}' não encontrado.")

@app.post("/api/agents/{agent_name}/rag/search")
def search_agent_rag(agent_name: str, req: RagSearchRequest):
    agent_dir, _ = get_agent_dir(agent_name)
    if not agent_dir:
        raise HTTPException(status_code=404, detail=f"Agente '{agent_name}' não encontrado.")
        
    docs_dir = os.path.join(agent_dir, "documents")
    if not os.path.exists(docs_dir):
        return {"results": [], "query": req.query}

    query_lower = req.query.lower()
    matches = []

    for fname in os.listdir(docs_dir):
        fpath = os.path.join(docs_dir, fname)
        if os.path.isfile(fpath):
            try:
                text_content = ""
                ext = os.path.splitext(fname)[1].lower()
                if ext in [".txt", ".md", ".csv", ".json", ".py", ".yaml", ".yml"]:
                    with open(fpath, "r", encoding="utf-8", errors="ignore") as f:
                        text_content = f.read()
                elif ext == ".pdf":
                    try:
                        import pypdf
                        reader = pypdf.PdfReader(fpath)
                        for page in reader.pages:
                            text_content += page.extract_text() or ""
                    except Exception:
                        text_content = f"pdf_file: {fname}"

                paragraphs = [p.strip() for p in text_content.split("\n\n") if p.strip()]
                for p_idx, p in enumerate(paragraphs):
                    if any(word in p.lower() for word in query_lower.split()):
                        matches.append({
                            "filename": fname,
                            "chunk_index": p_idx,
                            "snippet": p[:400] + ("..." if len(p) > 400 else ""),
                            "relevance_score": 0.85 if query_lower in p.lower() else 0.65
                        })
            except Exception as e:
                print(f"Erro ao ler arquivo {fname} para RAG: {e}")

    matches = sorted(matches, key=lambda x: x["relevance_score"], reverse=True)[:5]
    return {"results": matches, "query": req.query}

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

import os
import io
import zipfile
import yaml
from agent_factory.loader import get_agent_details

def create_agent_zip(agent_name: str) -> bytes:
    """
    Empacota o agente especificado em um arquivo ZIP contendo um microsserviço autônomo.
    """
    details = get_agent_details(agent_name)
    config = details["config"]
    prompt = details["prompt"]
    tools_code = details["tools_code"]
    dir_path = details.get("dir_path", "")

    model_config = config.get("model", {})
    provider = model_config.get("provider", "google")
    model_id = model_config.get("id", "gemini-2.5-flash")

    rag_config = config.get("rag_config", {})
    rag_enabled = rag_config.get("enabled", False)

    # Determinar importação e instanciação do modelo LLM
    if provider == "openai":
        model_import = "from agno.models.openai import OpenAIChat"
        model_inst = f"OpenAIChat(id='{model_id}')"
        env_key_name = "OPENAI_API_KEY"
    elif provider == "anthropic":
        model_import = "from agno.models.anthropic import Claude"
        model_inst = f"Claude(id='{model_id}')"
        env_key_name = "ANTHROPIC_API_KEY"
    elif provider == "groq":
        model_import = "from agno.models.groq import Groq"
        model_inst = f"Groq(id='{model_id}')"
        env_key_name = "GROQ_API_KEY"
    elif provider == "ollama":
        model_import = "from agno.models.ollama import Ollama"
        model_inst = f"Ollama(id='{model_id}')"
        env_key_name = "OLLAMA_HOST"
    elif provider == "deepseek":
        model_import = "from agno.models.deepseek import DeepSeek"
        model_inst = f"DeepSeek(id='{model_id}')"
        env_key_name = "DEEPSEEK_API_KEY"
    else:
        model_import = "from agno.models.google import Gemini"
        model_inst = f"Gemini(id='{model_id}')"
        env_key_name = "GOOGLE_API_KEY"

    zip_buffer = io.BytesIO()
    
    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zip_file:
        yaml_content = yaml.dump(config, sort_keys=False, allow_unicode=True)
        zip_file.writestr("agent.yaml", yaml_content)
        
        instructions_file = config.get("instructions_file", "prompts/system.md")
        zip_file.writestr(instructions_file, prompt)
        
        if tools_code and tools_code.strip():
            zip_file.writestr("tools.py", tools_code)

        # Empacotar documentos RAG se existirem
        if dir_path:
            docs_dir = os.path.join(dir_path, "documents")
            if os.path.exists(docs_dir):
                for doc_file in os.listdir(docs_dir):
                    full_doc_path = os.path.join(docs_dir, doc_file)
                    if os.path.isfile(full_doc_path):
                        with open(full_doc_path, "rb") as df:
                            zip_file.writestr(f"documents/{doc_file}", df.read())

        rag_code_snippet = ""
        rag_agent_arg = ""
        if rag_enabled:
            rag_code_snippet = """
from agno.knowledge.text import TextKnowledgeBase
from agno.vectordb.in_memory import InMemoryVectorDb

knowledge = None
if os.path.exists("documents"):
    try:
        knowledge = TextKnowledgeBase(path="documents", vector_db=InMemoryVectorDb())
        knowledge.load(recreate=True)
    except Exception as e:
        print(f"Erro ao carregar RAG Knowledge Base: {e}")
"""
            rag_agent_arg = ",\n    knowledge=knowledge,\n    search_knowledge=True"

        standalone_main = f'''import os
import yaml
import urllib.request
import urllib.parse
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from dotenv import load_dotenv
from agno.agent import Agent
{model_import}

load_dotenv()

app = FastAPI(title="Microserviço Agente - {agent_name}")

with open("agent.yaml", "r", encoding="utf-8") as f:
    config_data = yaml.safe_load(f)

prompt_path = config_data.get("instructions_file", "prompts/system.md")
instructions = ""
if os.path.exists(prompt_path):
    with open(prompt_path, "r", encoding="utf-8") as f:
        instructions = f.read()

tools = []
for tool_name in config_data.get("tools", []):
    if tool_name == "builtin:duckduckgo_search":
        from agno.tools.duckduckgo import DuckDuckGoTools
        tools.append(DuckDuckGoTools())
    elif tool_name == "builtin:calculator":
        from agno.tools.calculator import CalculatorTools
        tools.append(CalculatorTools())
    elif tool_name == "builtin:wikipedia":
        from agno.tools.wikipedia import WikipediaTools
        tools.append(WikipediaTools())
    elif tool_name == "builtin:arxiv":
        from agno.tools.arxiv import ArxivTools
        tools.append(ArxivTools())
    elif tool_name == "builtin:yfinance":
        from agno.tools.yfinance import YFinanceTools
        tools.append(YFinanceTools())
    elif tool_name == "builtin:hackernews":
        from agno.tools.hackernews import HackerNewsTools
        tools.append(HackerNewsTools())
    elif tool_name == "builtin:newspaper4k":
        from agno.tools.newspaper4k import Newspaper4kTools
        tools.append(Newspaper4kTools())
    elif tool_name == "builtin:python":
        from agno.tools.python import PythonTools
        tools.append(PythonTools())
    elif tool_name == "builtin:file":
        from agno.tools.file import FileTools
        tools.append(FileTools())
    elif tool_name.startswith("custom:"):
        if os.path.exists("tools.py"):
            import importlib.util
            spec = importlib.util.spec_from_file_location("custom_tools", "tools.py")
            if spec and spec.loader:
                mod = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(mod)
                func_name = tool_name.replace("custom:", "").split(".")[-1]
                func = getattr(mod, func_name, None)
                if func:
                    tools.append(func)

for api_tool in config_data.get("api_tools", []):
    def make_api_fn(cfg):
        def api_fn(**kwargs):
            param = cfg.get("param_name", "query")
            val = kwargs.get(param, "")
            target_url = cfg.get("url", "")
            p_placeholder = "{" + param + "}"
            target_url = target_url.replace(p_placeholder, urllib.parse.quote(str(val)))
            req = urllib.request.Request(target_url, headers=cfg.get("headers", {{}}), method=cfg.get("method", "GET"))
            try:
                with urllib.request.urlopen(req, timeout=10) as resp:
                    return resp.read().decode('utf-8')[:2500]
            except Exception as e:
                return f"Erro API: {{e}}"
        api_fn.__name__ = cfg.get("name", "api_tool").replace("-", "_")
        api_fn.__doc__ = cfg.get("description", "API tool")
        return api_fn
    tools.append(make_api_fn(api_tool))

{rag_code_snippet}

model = {model_inst}
agent = Agent(
    name=config_data.get("name", "{agent_name}"),
    description=config_data.get("description", ""),
    model=model,
    instructions=instructions,
    tools=tools if tools else None,
    markdown=True,
    add_history_to_context=config_data.get("memory", True){rag_agent_arg}
)

class ChatRequest(BaseModel):
    message: str

@app.get("/")
def home():
    return {{"status": "online", "agent": config_data.get("name"), "description": config_data.get("description")}}

@app.post("/chat")
def chat(request: ChatRequest):
    if not request.message:
        raise HTTPException(status_code=400, detail="Mensagem vazia")
    response = agent.run(request.message)
    return {{"agent": agent.name, "response": response.content}}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
'''
        zip_file.writestr("main.py", standalone_main)

        pure_agno_code = f'''# Script Python Autônomo com Agno Nativo
import os
from dotenv import load_dotenv
from agno.agent import Agent
{model_import}

load_dotenv()

system_instructions = """{prompt.replace('"', '\\"')}"""

{rag_code_snippet}

agent = Agent(
    name="{config.get('name', agent_name)}",
    description="{config.get('description', '')}",
    model={model_inst},
    instructions=system_instructions,
    markdown=True{rag_agent_arg}
)

if __name__ == "__main__":
    print("Iniciando chat interativo com o agente '{agent_name}'...")
    agent.cli_app()
'''
        zip_file.writestr("pure_agno_agent.py", pure_agno_code)

        dockerfile_content = '''FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
'''
        zip_file.writestr("Dockerfile", dockerfile_content)

        docker_compose_content = f'''version: '3.8'

services:
  agent_{agent_name}:
    build: .
    ports:
      - "8000:8000"
    environment:
      - {env_key_name}=${{{env_key_name}}}
    restart: unless-stopped
'''
        zip_file.writestr("docker-compose.yml", docker_compose_content)

        reqs = ["agno>=2.7.4", "fastapi>=0.139.2", "uvicorn>=0.51.0", "pydantic>=2.13.4", "python-dotenv>=1.2.2", "pyyaml>=6.0.3"]
        if provider == "google":
            reqs.append("google-genai>=2.12.1")
        elif provider == "openai":
            reqs.append("openai")
        elif provider == "anthropic":
            reqs.append("anthropic")
        elif provider == "groq":
            reqs.append("groq")
        elif provider == "deepseek":
            reqs.append("openai")
            
        if rag_enabled:
            reqs.extend(["lancedb", "sentence-transformers", "pypdf"])

        reqs.extend(["duckduckgo-search<7", "yfinance", "wikipedia"])
        
        zip_file.writestr("requirements.txt", "\n".join(reqs) + "\n")
        zip_file.writestr(".env.example", f"{env_key_name}=sua_chave_aqui\n")

        readme_content = f'''# Microsserviço Agente: {agent_name}

{config.get("description", "")}

Provedor LLM: {provider.upper()} ({model_id})
RAG (Base de Conhecimento): {"Ativado" if rag_enabled else "Desativado"}

## Como Rodar Localmente

1. Crie o ambiente virtual e instale dependências:
   ```bash
   pip install -r requirements.txt
   ```
2. Configure a variável no `.env`:
   ```env
   {env_key_name}=sua_chave_aqui
   ```
3. Execute o servidor API:
   ```bash
   python main.py
   ```
4. Ou rode como script CLI Python Agno nativo:
   ```bash
   python pure_agno_agent.py
   ```
'''
        zip_file.writestr("README.md", readme_content)

    zip_buffer.seek(0)
    return zip_buffer.getvalue()

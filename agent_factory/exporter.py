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

    zip_buffer = io.BytesIO()
    
    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zip_file:
        yaml_content = yaml.dump(config, sort_keys=False, allow_unicode=True)
        zip_file.writestr("agent.yaml", yaml_content)
        
        instructions_file = config.get("instructions_file", "prompts/system.md")
        zip_file.writestr(instructions_file, prompt)
        
        if tools_code and tools_code.strip():
            zip_file.writestr("tools.py", tools_code)
            
        standalone_main = f'''import os
import yaml
import urllib.request
import urllib.parse
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from dotenv import load_dotenv
from agno.agent import Agent
from agno.models.google import Gemini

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
            url = cfg.get("url", "").replace(f"{{{param}}}", urllib.parse.quote(str(val)))
            req = urllib.request.Request(url, headers=cfg.get("headers", {{}}), method=cfg.get("method", "GET"))
            try:
                with urllib.request.urlopen(req, timeout=10) as resp:
                    return resp.read().decode('utf-8')[:2500]
            except Exception as e:
                return f"Erro API: {{e}}"
        api_fn.__name__ = cfg.get("name", "api_tool").replace("-", "_")
        api_fn.__doc__ = cfg.get("description", "API tool")
        return api_fn
    tools.append(make_api_fn(api_tool))

model = Gemini(id=config_data.get("model", {{}}).get("id", "gemini-2.5-flash"))
agent = Agent(
    name=config_data.get("name", "{agent_name}"),
    description=config_data.get("description", ""),
    model=model,
    instructions=instructions,
    tools=tools if tools else None,
    markdown=True,
    add_history_to_context=config_data.get("memory", True)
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
from dotenv import load_dotenv
from agno.agent import Agent
from agno.models.google import Gemini
from agno.tools.duckduckgo import DuckDuckGoTools

load_dotenv()

system_instructions = """{prompt.replace('"', '\\"')}"""

agent = Agent(
    name="{config.get('name', agent_name)}",
    description="{config.get('description', '')}",
    model=Gemini(id="{config.get('model', {}).get('id', 'gemini-2.5-flash')}"),
    instructions=system_instructions,
    tools=[DuckDuckGoTools()],
    markdown=True
)

if __name__ == "__main__":
    print("Iniciando chat com o agente...")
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
      - GOOGLE_API_KEY=${{GOOGLE_API_KEY}}
    restart: unless-stopped
'''
        zip_file.writestr("docker-compose.yml", docker_compose_content)

        requirements_content = '''agno>=2.7.4
fastapi>=0.139.2
uvicorn>=0.51.0
google-genai>=2.12.1
pydantic>=2.13.4
python-dotenv>=1.2.2
pyyaml>=6.0.3
duckduckgo-search<7
yfinance
wikipedia
'''
        zip_file.writestr("requirements.txt", requirements_content)
        zip_file.writestr(".env.example", "GOOGLE_API_KEY=sua_chave_gemini_aqui\n")

        readme_content = f'''# Microsserviço Agente: {agent_name}

{config.get("description", "")}

## Como Rodar Localmente

1. Crie o ambiente virtual e instale dependências:
   ```bash
   pip install -r requirements.txt
   ```
2. Configure a variável no `.env`:
   ```env
   GOOGLE_API_KEY=sua_chave_gemini_aqui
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

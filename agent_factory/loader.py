import os
import yaml
import json
import urllib.request
import urllib.parse
from agno.agent import Agent
from agno.models.google import Gemini

from agent_factory.schema import AgentConfig

def get_base_agents_dir() -> str:
    return os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "agents"))

def instantiate_builtin_tool(tool_id: str):
    try:
        if tool_id == "builtin:duckduckgo_search":
            from agno.tools.duckduckgo import DuckDuckGoTools
            return DuckDuckGoTools()
        elif tool_id == "builtin:calculator":
            from agno.tools.calculator import CalculatorTools
            return CalculatorTools()
        elif tool_id == "builtin:wikipedia":
            from agno.tools.wikipedia import WikipediaTools
            return WikipediaTools()
        elif tool_id == "builtin:arxiv":
            from agno.tools.arxiv import ArxivTools
            return ArxivTools()
        elif tool_id == "builtin:yfinance":
            from agno.tools.yfinance import YFinanceTools
            return YFinanceTools()
        elif tool_id == "builtin:hackernews":
            from agno.tools.hackernews import HackerNewsTools
            return HackerNewsTools()
        elif tool_id == "builtin:newspaper4k":
            from agno.tools.newspaper4k import Newspaper4kTools
            return Newspaper4kTools()
        elif tool_id == "builtin:python":
            from agno.tools.python import PythonTools
            return PythonTools()
        elif tool_id == "builtin:file":
            from agno.tools.file import FileTools
            return FileTools()
    except Exception as e:
        print(f"Aviso: Não foi possível instanciar ferramenta {tool_id}: {e}")
    return None

def create_api_tool_function(api_config):
    func_name = api_config.name.replace("-", "_").replace(" ", "_")
    param = api_config.param_name or "query"
    url_template = api_config.url
    method = api_config.method or "GET"
    headers = api_config.headers or {}
    description = api_config.description or f"Chama a API REST {api_config.name}"
    
    def api_tool_func(**kwargs) -> str:
        input_val = kwargs.get(param, "")
        target_url = url_template
        if f"{{{param}}}" in target_url:
            target_url = target_url.replace(f"{{{param}}}", urllib.parse.quote(str(input_val)))
        elif input_val:
            delimiter = "&" if "?" in target_url else "?"
            target_url += f"{delimiter}{param}={urllib.parse.quote(str(input_val))}"
            
        req = urllib.request.Request(target_url, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = resp.read().decode('utf-8')
                return data[:2500]
        except Exception as e:
            return f"Erro ao executar chamada para a API {api_config.name}: {str(e)}"
            
    api_tool_func.__name__ = func_name
    api_tool_func.__doc__ = description
    return api_tool_func

def get_memory_db(memory_config, agent_dir: str):
    if not memory_config:
        from agno.db.in_memory import InMemoryDb
        return InMemoryDb()
        
    provider = getattr(memory_config, "provider", "in_memory") if hasattr(memory_config, "provider") else memory_config.get("provider", "in_memory")
    
    if provider == "sqlite":
        try:
            from agno.db.sqlite import SqliteDb
            db_file = getattr(memory_config, "db_file", "storage/sessions.db") if hasattr(memory_config, "db_file") else memory_config.get("db_file", "storage/sessions.db")
            full_db_path = os.path.join(agent_dir, db_file)
            os.makedirs(os.path.dirname(full_db_path), exist_ok=True)
            return SqliteDb(db_file=full_db_path)
        except Exception as e:
            print(f"Aviso: Falha ao carregar SqliteDb ({e}). Usando InMemoryDb.")
    elif provider == "postgres":
        try:
            from agno.db.postgres import PostgresDb
            conn_str = getattr(memory_config, "connection_string", None) if hasattr(memory_config, "connection_string") else memory_config.get("connection_string")
            if conn_str:
                return PostgresDb(db_url=conn_str)
        except Exception as e:
            print(f"Aviso: Falha ao carregar PostgresDb ({e}). Usando InMemoryDb.")

    from agno.db.in_memory import InMemoryDb
    return InMemoryDb()

def load_agents() -> list[Agent]:
    agents = []
    base_dir = get_base_agents_dir()
    
    if not os.path.exists(base_dir):
        return agents

    scan_dirs = []
    for agent_dir in os.listdir(base_dir):
        if not agent_dir.startswith("_") and not agent_dir.startswith("."):
            scan_dirs.append((os.path.join(base_dir, agent_dir), False))
            
    generated_dir = os.path.join(base_dir, "_generated")
    if os.path.exists(generated_dir):
        for agent_dir in os.listdir(generated_dir):
            if not agent_dir.startswith("_") and not agent_dir.startswith("."):
                scan_dirs.append((os.path.join(generated_dir, agent_dir), True))

    for full_dir, is_draft in scan_dirs:
        if not os.path.isdir(full_dir):
            continue
            
        yaml_path = os.path.join(full_dir, "agent.yaml")
        if not os.path.exists(yaml_path):
            continue
            
        with open(yaml_path, "r", encoding="utf-8") as f:
            data = yaml.safe_load(f)
            
        config = AgentConfig(**data)
        
        instructions = ""
        instructions_path = os.path.join(full_dir, config.instructions_file)
        if os.path.exists(instructions_path):
            with open(instructions_path, "r", encoding="utf-8") as f:
                instructions = f.read()
        
        agent_tools = []
        
        # Tools nativas
        if config.tools:
            for tool in config.tools:
                if tool.startswith("builtin:"):
                    inst = instantiate_builtin_tool(tool)
                    if inst:
                        agent_tools.append(inst)
                elif tool.startswith("custom:"):
                    custom_path = tool.replace("custom:", "")
                    parts = custom_path.split(".")
                    module_name = parts[0]
                    func_name = parts[1] if len(parts) > 1 else None
                    
                    file_path = os.path.join(full_dir, f"{module_name}.py")
                    if os.path.exists(file_path):
                        import importlib.util
                        spec = importlib.util.spec_from_file_location(f"{config.name}_{module_name}", file_path)
                        if spec and spec.loader:
                            mod = importlib.util.module_from_spec(spec)
                            spec.loader.exec_module(mod)
                            if func_name:
                                func = getattr(mod, func_name, None)
                                if func:
                                    agent_tools.append(func)
                            else:
                                for attr in dir(mod):
                                    if not attr.startswith("_") and callable(getattr(mod, attr)):
                                        agent_tools.append(getattr(mod, attr))

        # Tools via API REST
        if config.api_tools:
            for api_cfg in config.api_tools:
                api_func = create_api_tool_function(api_cfg)
                agent_tools.append(api_func)
                    
        # Instanciação do modelo Gemini
        if config.model.provider == "google":
            model = Gemini(id=config.model.id)
        else:
            raise ValueError(f"Provider {config.model.provider} não suportado no momento.")
            
        db = None
        if config.memory:
            db = get_memory_db(config.memory_config, full_dir)

        metadata = {"status": "draft"} if is_draft else {"status": "production"}
        metadata["dir_path"] = full_dir

        agent = Agent(
            name=config.name,
            description=config.description,
            model=model,
            instructions=instructions,
            tools=agent_tools if agent_tools else None,
            markdown=True,
            add_history_to_context=config.memory,
            db=db,
            metadata=metadata
        )
        
        agents.append(agent)
        
    return agents

def get_agent_dir(name: str) -> tuple[str | None, bool]:
    base_dir = get_base_agents_dir()
    prod_path = os.path.join(base_dir, name)
    if os.path.isdir(prod_path):
        return prod_path, False
    
    draft_path = os.path.join(base_dir, "_generated", name)
    if os.path.isdir(draft_path):
        return draft_path, True
        
    return None, False

def get_agent_details(name: str) -> dict:
    agent_dir, is_draft = get_agent_dir(name)
    if not agent_dir:
        raise FileNotFoundError(f"Agente '{name}' não encontrado.")
        
    yaml_path = os.path.join(agent_dir, "agent.yaml")
    if not os.path.exists(yaml_path):
        raise FileNotFoundError(f"Arquivo agent.yaml não encontrado em {agent_dir}")
        
    with open(yaml_path, "r", encoding="utf-8") as f:
        yaml_data = yaml.safe_load(f)
        
    prompt_path = os.path.join(agent_dir, yaml_data.get("instructions_file", "prompts/system.md"))
    prompt_content = ""
    if os.path.exists(prompt_path):
        with open(prompt_path, "r", encoding="utf-8") as f:
            prompt_content = f.read()
            
    tools_code = ""
    tools_py_path = os.path.join(agent_dir, "tools.py")
    if os.path.exists(tools_py_path):
        with open(tools_py_path, "r", encoding="utf-8") as f:
            tools_code = f.read()
            
    return {
        "name": name,
        "status": "draft" if is_draft else "production",
        "dir_path": agent_dir,
        "config": yaml_data,
        "prompt": prompt_content,
        "tools_code": tools_code
    }

def save_agent_details(name: str, config: dict, prompt_content: str, tools_code: str | None = None) -> str:
    agent_dir, is_draft = get_agent_dir(name)
    if not agent_dir:
        base_dir = get_base_agents_dir()
        agent_dir = os.path.join(base_dir, "_generated", name)
        is_draft = True
        
    prompts_dir = os.path.join(agent_dir, "prompts")
    os.makedirs(prompts_dir, exist_ok=True)
    
    yaml_path = os.path.join(agent_dir, "agent.yaml")
    with open(yaml_path, "w", encoding="utf-8") as f:
        yaml.dump(config, f, sort_keys=False, allow_unicode=True)
        
    prompt_path = os.path.join(agent_dir, config.get("instructions_file", "prompts/system.md"))
    os.makedirs(os.path.dirname(prompt_path), exist_ok=True)
    with open(prompt_path, "w", encoding="utf-8") as f:
        f.write(prompt_content)
        
    if tools_code is not None:
        tools_path = os.path.join(agent_dir, "tools.py")
        with open(tools_path, "w", encoding="utf-8") as f:
            f.write(tools_code)
            
    return agent_dir

def promote_agent(name: str) -> str:
    import shutil
    base_dir = get_base_agents_dir()
    draft_dir = os.path.join(base_dir, "_generated", name)
    prod_dir = os.path.join(base_dir, name)
    
    if not os.path.isdir(draft_dir):
        raise FileNotFoundError(f"Rascunho de agente '{name}' não foi encontrado em _generated.")
        
    if os.path.exists(prod_dir):
        shutil.rmtree(prod_dir)
        
    shutil.move(draft_dir, prod_dir)
    return prod_dir

def delete_agent(name: str) -> bool:
    import shutil
    agent_dir, _ = get_agent_dir(name)
    if agent_dir and os.path.exists(agent_dir):
        shutil.rmtree(agent_dir)
        return True
    return False

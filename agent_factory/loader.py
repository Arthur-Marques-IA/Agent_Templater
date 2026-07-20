import os
import yaml
from agno.agent import Agent
from agno.models.google import Gemini
from agno.tools.duckduckgo import DuckDuckGoTools

from agent_factory.schema import AgentConfig

def load_agents() -> list[Agent]:
    agents = []
    # Diretório raiz dos agentes (caminho relativo)
    base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "agents"))
    
    if not os.path.exists(base_dir):
        return agents

    scan_dirs = []
    # Pasta raiz (Produção)
    for agent_dir in os.listdir(base_dir):
        if not agent_dir.startswith("_") and not agent_dir.startswith("."):
            scan_dirs.append((os.path.join(base_dir, agent_dir), False))
            
    # Pasta de rascunhos (Drafts)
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
            
        # Validação com Pydantic
        config = AgentConfig(**data)
        
        # Carrega o arquivo de prompts
        instructions = ""
        instructions_path = os.path.join(full_dir, config.instructions_file)
        if os.path.exists(instructions_path):
            with open(instructions_path, "r", encoding="utf-8") as f:
                instructions = f.read()
        
        # Configuração das tools
        agent_tools = []
        if config.tools:
            for tool in config.tools:
                if tool == "builtin:duckduckgo_search":
                    agent_tools.append(DuckDuckGoTools())
                elif tool.startswith("custom:"):
                    # Ex: custom:tools.scaffold_agent -> agents/<agent_dir>/tools.py -> scaffold_agent
                    custom_path = tool.replace("custom:", "")
                    module_name, func_name = custom_path.split(".")
                    
                    file_path = os.path.join(full_dir, f"{module_name}.py")
                    if os.path.exists(file_path):
                        import importlib.util
                        spec = importlib.util.spec_from_file_location(module_name, file_path)
                        if spec and spec.loader:
                            mod = importlib.util.module_from_spec(spec)
                            spec.loader.exec_module(mod)
                            func = getattr(mod, func_name, None)
                            if func:
                                agent_tools.append(func)
                            else:
                                print(f"Aviso: Função '{func_name}' não encontrada em {file_path}")
                        else:
                            print(f"Aviso: Não foi possível carregar o módulo {file_path}")
                    else:
                        print(f"Aviso: Arquivo de tool {file_path} não encontrado.")
                    
        # Instanciação do modelo (Gemini apenas na Fase 2)
        if config.model.provider == "google":
            model = Gemini(id=config.model.id)
        else:
            raise ValueError(f"Provider {config.model.provider} não suportado no momento.")
            
        # Importa InMemoryDb apenas se necessário
        db = None
        if config.memory:
            from agno.db.in_memory import InMemoryDb
            db = InMemoryDb()

        # Metadados de draft
        metadata = {"status": "draft"} if is_draft else {"status": "production"}

        # Cria o agente final do Agno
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

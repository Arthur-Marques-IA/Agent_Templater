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

    for agent_dir in os.listdir(base_dir):
        # Ignora pastas de cache ou internas
        if agent_dir.startswith("_") or agent_dir.startswith("."):
            continue
            
        full_dir = os.path.join(base_dir, agent_dir)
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
                    
        # Instanciação do modelo (Gemini apenas na Fase 2)
        if config.model.provider == "google":
            model = Gemini(id=config.model.id)
        else:
            raise ValueError(f"Provider {config.model.provider} não suportado no momento.")
            
        # Cria o agente final do Agno
        agent = Agent(
            name=config.name,
            description=config.description,
            model=model,
            instructions=instructions,
            tools=agent_tools if agent_tools else None,
            markdown=True
        )
        
        agents.append(agent)
        
    return agents

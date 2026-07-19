from agno.agent import Agent
from agno.models.google import Gemini

def load_agents() -> list[Agent]:
    """
    Fase 1: Retorna um agente hardcoded para validar o Agno Playground.
    Nas próximas fases, isso lerá dinamicamente de arquivos YAML em agents/.
    """
    template_agent = Agent(
        name="template-agent",
        description="Agente de referência inicial - Fase 1",
        model=Gemini(id="gemini-2.5-flash"),
        instructions="Você é um assistente prestativo da Fase 1 do Agent Templater. Responda de forma concisa e amigável.",
        markdown=True,
    )
    
    return [template_agent]

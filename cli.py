import os
from dotenv import load_dotenv
from agent_factory.loader import load_agents

# Carrega a chave da API do Google do .env
load_dotenv()

def main():
    print("Carregando o Agent Templater...")
    agents = load_agents()
    
    # Pegamos o primeiro agente (template-agent)
    template_agent = agents[0]
    
    # O método cli_app() é nativo do Agno e cria um chat interativo no terminal
    template_agent.cli_app(markdown=True)

if __name__ == "__main__":
    main()

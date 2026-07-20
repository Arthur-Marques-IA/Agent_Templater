import os
import sys
from dotenv import load_dotenv
from agent_factory.loader import load_agents

# Carrega a chave da API do Google do .env
load_dotenv()

def main():
    print("Carregando o Agent Templater...")
    
    while True:
        # Carrega os agentes dentro do loop para refletir novos agentes recém-movidos
        agents = load_agents()
        
        if not agents:
            print("Nenhum agente encontrado.")
            return
            
        print("\n" + "="*40)
        
        prod_agents = [a for a in agents if getattr(a, "metadata", {}).get("status") != "draft"]
        draft_agents = [a for a in agents if getattr(a, "metadata", {}).get("status") == "draft"]
        
        if prod_agents:
            print("Agentes de Produção:")
            for a in prod_agents:
                idx = agents.index(a)
                print(f"[{idx}] {a.name} - {a.description}")
                
        if draft_agents:
            print("\nAgentes em Teste (Drafts):")
            for a in draft_agents:
                idx = agents.index(a)
                print(f"[{idx}] {a.name} [DRAFT] - {a.description}")
            
        escolha = input("\nEscolha o número do agente (ou digite 'sair' para encerrar): ")
        
        if escolha.strip().lower() == 'sair':
            print("Encerrando...")
            break
        
        idx = 0
        if escolha.strip().isdigit():
            idx = int(escolha.strip())
        elif escolha == "":
            idx = 0 # default
        else:
            print("Opção inválida.")
            continue
            
        if idx < 0 or idx >= len(agents):
            print("Opção inválida.")
            continue
            
        selected_agent = agents[idx]
        print(f"\n🚀 Iniciando sessão com o agente: {selected_agent.name}")
        print("(Digite 'exit' ou 'quit' para voltar ao menu principal)\n")
        
        # O método cli_app() cria um chat interativo no terminal e segura o processo aqui
        selected_agent.cli_app(markdown=True)

if __name__ == "__main__":
    main()

import os
import sys
import uvicorn
from dotenv import load_dotenv
from agent_factory.loader import load_agents

load_dotenv()

def run_web_ui():
    print("\n🌐 Iniciando a Interface Web (Studio UI) em http://localhost:8000 ...")
    uvicorn.run("api.main:app", host="0.0.0.0", port=8000, reload=True)

def run_cli_chat():
    print("\n💻 Modo Terminal (CLI Chat)")
    while True:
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
            print("Encerrando CLI...")
            break
        
        if escolha.strip().isdigit():
            idx = int(escolha.strip())
            if 0 <= idx < len(agents):
                selected_agent = agents[idx]
                print(f"\n🚀 Iniciando sessão com o agente: {selected_agent.name}")
                print("(Digite 'exit' ou 'quit' para voltar ao menu principal)\n")
                selected_agent.cli_app(markdown=True)
                continue
                
        print("Opção inválida.")

def main():
    print("="*50)
    print("      AGENT TEMPLATER - PAINEL DE CONTROLE      ")
    print("="*50)
    print("1. Iniciar Web UI Studio (http://localhost:8000) [Recomendado]")
    print("2. Iniciar Chat no Terminal (Modo CLI)")
    print("3. Sair")
    
    opcao = input("\nEscolha uma opção (1-3) [Padrão: 1]: ").strip()
    
    if opcao == "2":
        run_cli_chat()
    elif opcao == "3":
        print("Encerrando...")
    else:
        run_web_ui()

if __name__ == "__main__":
    main()

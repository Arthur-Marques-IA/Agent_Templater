import os
import yaml

def scaffold_agent(name: str, description: str, system_prompt: str, tools: list[str]) -> str:
    """
    Gera a estrutura de arquivos (agent.yaml e system.md) para um novo agente.
    
    Args:
        name: O nome curto do agente (ex: my-agent). Será usado como nome da pasta.
        description: Uma breve descrição de uma frase sobre o agente.
        system_prompt: As instruções e regras do agente (formato markdown longo).
        tools: Uma lista de strings com as ferramentas desejadas, ex: ["builtin:duckduckgo_search"]
        
    Returns:
        Uma string informando o resultado da operação (sucesso ou erro) e o caminho criado.
    """
    import re
    
    # Validação do nome
    if not re.match(r"^[a-z0-9\-]+$", name):
        return "ERRO: O nome do agente deve conter apenas letras minúsculas, números e hífens (sem espaços ou acentos)."
        
    try:
        # Pega a pasta base onde este arquivo (tools.py) está
        # agents/builder-agent/tools.py
        base_agents_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "agents"))
        
        # Cria a pasta target: agents/_generated/<name>
        target_dir = os.path.join(base_agents_dir, "_generated", name)
        prompts_dir = os.path.join(target_dir, "prompts")
        
        # Cria os diretórios
        os.makedirs(prompts_dir, exist_ok=True)
        
        # Prepara o conteúdo do agent.yaml
        agent_data = {
            "name": name,
            "description": description,
            "model": {
                "provider": "google",
                "id": "gemini-2.5-flash"
            },
            "instructions_file": "prompts/system.md",
            "memory": True,
            "expose": {
                "sync": True,
                "async": False,
                "playground": True
            }
        }
        
        # Adiciona tools se houver
        if tools:
            agent_data["tools"] = tools
            
        # Salva o agent.yaml
        yaml_path = os.path.join(target_dir, "agent.yaml")
        with open(yaml_path, "w", encoding="utf-8") as f:
            yaml.dump(agent_data, f, sort_keys=False, allow_unicode=True)
            
        # Salva o system.md
        md_path = os.path.join(prompts_dir, "system.md")
        with open(md_path, "w", encoding="utf-8") as f:
            f.write(system_prompt)
            
        return f"Sucesso! A estrutura do agente '{name}' foi gerada em {target_dir}."
        
    except Exception as e:
        return f"Erro ao criar o agente: {str(e)}"

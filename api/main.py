import os
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from dotenv import load_dotenv

from agent_factory.loader import load_agents

# Carrega variáveis de ambiente do .env
load_dotenv()

app = FastAPI(title="Agent Templater - Fase 1")

# Carrega os agentes e indexa por nome
agents = load_agents()
agents_dict = {a.name: a for a in agents}

class ChatRequest(BaseModel):
    message: str

@app.get("/")
def home():
    return {"status": "ok", "agents_loaded": list(agents_dict.keys())}

@app.post("/chat/{agent_name}")
def chat_with_agent(agent_name: str, request: ChatRequest):
    if agent_name not in agents_dict:
        raise HTTPException(status_code=404, detail="Agent not found")
    
    agent = agents_dict[agent_name]
    
    # agno.agent.Agent.run() retorna um RunResponse
    # Acessamos o conteúdo com .content
    response = agent.run(request.message)
    
    return {"agent": agent_name, "response": response.content}

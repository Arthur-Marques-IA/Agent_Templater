from pydantic import BaseModel, Field
from typing import List, Optional, Literal, Dict, Any

class ModelConfig(BaseModel):
    provider: Literal["google", "openai", "anthropic", "groq", "ollama", "deepseek"] = "google"
    id: str = "gemini-2.5-flash"
    temperature: Optional[float] = 0.7

class ExposeConfig(BaseModel):
    sync: bool = True
    async_mode: bool = Field(default=False, alias="async")
    playground: bool = True

class ApiToolConfig(BaseModel):
    name: str
    description: str
    url: str
    method: Literal["GET", "POST"] = "GET"
    headers: Optional[Dict[str, str]] = Field(default_factory=dict)
    param_name: Optional[str] = "query"

class MemoryConfig(BaseModel):
    provider: Literal["in_memory", "sqlite", "postgres", "mem0"] = "in_memory"
    db_file: Optional[str] = "storage/sessions.db"
    connection_string: Optional[str] = None
    api_key: Optional[str] = None

class RagConfig(BaseModel):
    enabled: bool = False
    embedder: str = "google"
    vector_db: str = "in_memory"
    top_k: int = 3
    documents: Optional[List[str]] = Field(default_factory=list)

class AgentConfig(BaseModel):
    name: str
    description: str
    model: ModelConfig = Field(default_factory=ModelConfig)
    instructions_file: str = "prompts/system.md"
    tools: Optional[List[str]] = Field(default_factory=list)
    api_tools: Optional[List[ApiToolConfig]] = Field(default_factory=list)
    memory: bool = True
    memory_config: Optional[MemoryConfig] = Field(default_factory=MemoryConfig)
    rag_config: Optional[RagConfig] = Field(default_factory=RagConfig)
    expose: Optional[ExposeConfig] = Field(default_factory=ExposeConfig)


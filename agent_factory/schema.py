from pydantic import BaseModel, Field
from typing import List, Optional, Literal

class ModelConfig(BaseModel):
    provider: Literal["google"]
    id: str

class ExposeConfig(BaseModel):
    sync: bool = True
    async_mode: bool = Field(default=False, alias="async")
    playground: bool = True

class AgentConfig(BaseModel):
    name: str
    description: str
    model: ModelConfig
    instructions_file: str
    tools: Optional[List[str]] = Field(default_factory=list)
    memory: bool = True
    expose: ExposeConfig

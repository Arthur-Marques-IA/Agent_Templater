# Template universal de agente de IA — consolidação de arquitetura

## Objetivo do projeto

Validar uma **estrutura genérica** (não um agente específico) capaz de colocar agentes de produção no ar rapidamente, atualizando apenas configuração/prompt/tools — abstraindo fila, histórico, observabilidade e UI. Prova de conceito: a mesma estrutura sustenta três agentes com propósitos bem diferentes:

1. **template-agent** — esqueleto de referência para qualquer novo agente de produção
2. **builder-agent** — agente que cria (faz scaffold de) novos agentes dentro da própria estrutura
3. **health-agent** — agente que monitora a saúde do sistema (erros, latência, jobs falhos)

Implementação será feita no **Antigravity**, usando **APIs do Gemini** como provider de modelo.

---

## Decisões de stack e por quê

| Camada | Escolha | Motivo |
|---|---|---|
| Framework de agente | **Agno**, com Playground nativo | UI de teste pronta, sem precisar construir frontend agora; suporta múltiplos agentes registrados na mesma instância |
| Modelo | **Gemini** (via `agno.models.google.Gemini`) | Definido pelo usuário. Checar model id mais recente na doc do Google AI/Agno no momento da implementação — nomes de modelo mudam com frequência |
| Fila | **Redis + Arq** | O caso de uso é "não travar a resposta HTTP" em tarefas longas, não roteamento complexo entre múltiplos consumidores — RabbitMQ traria complexidade desnecessária. Arq é async-nativo (combina com FastAPI/Agno) e mais leve que Celery. Redis também serve de cache e de broker do cron job do health-agent |
| Histórico | **Postgres** | Storage nativo do Agno (sessões, mensagens). Um único container, múltiplos databases (agente + Langfuse) |
| Observability | **Langfuse (self-hosted)** | Alinhado ao objetivo de portfólio/estudo — mostra a stack completa, não só consumo de SaaS. Atenção: self-host completo exige Postgres + ClickHouse + Redis + S3/MinIO + web + worker — isolar num `docker-compose.observability.yml` separado (opt-in), reaproveitando o Postgres/Redis do core |
| UI | **Agno Playground nativo**, multi-agente | Suporta registrar os 3 agentes na mesma tela com seletor — sem custom frontend nesta fase |

---

## Arquitetura (fluxo)

```
Cliente
  │
  ▼
API (FastAPI) — Agno Playground + /chat (sync) + /jobs (async)
  │                                   │
  │ síncrono                         │ assíncrono
  ▼                                   ▼
Agno Agent  ◄──────────────────  Redis (fila Arq)
  │      ▲                            │
  │      └────────────────────  Worker (Arq)
  ▼
Postgres (sessões/histórico)     Langfuse (traces via OpenTelemetry)
```

A fábrica de agentes:

```
agents/*/agent.yaml  ──►  Agent factory / loader  ──►  Playground + API (única UI)
                                                              │
                                                    Infra compartilhada
                                              (Postgres · Redis · Langfuse)
```

---

## Config declarativa (schema)

```yaml
# agents/support-bot/agent.yaml
name: support-bot
description: "Atende dúvidas de suporte nível 1"
model:
  provider: google
  id: gemini-2.5-flash   # checar id vigente na doc do Google/Agno
instructions_file: prompts/system.md
tools:
  - builtin: duckduckgo_search
  - custom: tools.send_email
storage:
  table: support_bot_sessions
memory: true
expose:
  sync: true       # /agents/support-bot/chat
  async: false      # true se precisar de fila
  playground: true
```

O `agent_factory/loader.py` varre `agents/*/agent.yaml`, valida com Pydantic, instancia o `agno.Agent`, registra no Playground e — se `expose.async: true` — cria a rota `/jobs` e o handler correspondente no worker Arq.

---

## Os três agentes

- **template-agent**: instructions + tools + storage genéricos, sem lógica especial — a referência que qualquer novo caso de uso copia.
- **builder-agent**: tem uma tool tipo `scaffold_agent(name, description, tools)` que gera `agent.yaml` + `prompts/system.md` de um novo agente. Recomendação: escrever em `agents/_generated/<nome>/` em vez de aplicar direto em `agents/` — mantém um humano revisando antes de promover para produção, já que escrita automática de arquivos por um agente merece cautela mesmo em projeto de estudo.
- **health-agent**: tools que consultam a API do Langfuse (erros, latência, traces com falha) e jobs falhos no Postgres/Arq. Pode ser consultado sob demanda no Playground e também rodar em cron via Arq, reaproveitando a mesma fila usada pelos outros agentes — só que para manutenção interna em vez de requisição de usuário.

---

## Estrutura de repositório

```
agent-template/
├── docker-compose.yml                 # core: postgres, redis, api, worker
├── docker-compose.observability.yml   # langfuse (web, worker, clickhouse, minio) — opt-in
├── .env.example                        # inclui GOOGLE_API_KEY / GEMINI_API_KEY
├── agent_factory/
│   ├── loader.py            # lê agents/*/agent.yaml e monta Agno Agent
│   ├── schema.py              # Pydantic: AgentConfig
│   └── registry.py            # registra no Playground + rotas dinâmicas
├── agents/
│   ├── template-agent/
│   │   ├── agent.yaml
│   │   └── prompts/system.md
│   ├── builder-agent/
│   │   ├── agent.yaml
│   │   ├── prompts/system.md
│   │   └── tools/scaffold.py
│   ├── health-agent/
│   │   ├── agent.yaml
│   │   ├── prompts/system.md
│   │   └── tools/observability.py
│   └── _generated/              # saída do builder-agent, aguardando revisão humana
├── api/
│   ├── main.py                    # Playground + rotas sync/async
│   └── schemas.py
├── worker/
│   └── worker.py                 # tasks Arq + cron job do health-agent
├── infra/
│   └── postgres/init.sql          # cria os databases (agent_db, langfuse) num único container
├── Makefile                        # make up / make up-full / make logs / make test
└── README.md                        # diagrama + decisões documentadas
```

---

## Roadmap faseado

1. `agent_factory` com 1 agente hardcoded — validar loader + Playground multi-agente
2. Migrar para config yaml + `template-agent` de referência
3. Fila/worker (Redis + Arq) + campo `expose.async` na config
4. Observability (Langfuse self-hosted) + `health-agent` consumindo a API do Langfuse
5. `builder-agent` por último — depende do schema já estar estável, senão ele gera configs para um formato que ainda vai mudar
6. Polimento: Makefile, README com diagrama e decisões, testes automatizados, CI (lint + testes)

---

## Pontos em aberto para quando for implementar

- Confirmar o model id atual do Gemini suportado pelo Agno (`agno.models.google.Gemini`) e a variável de ambiente exigida
- Confirmar se o Agno Playground realmente suporta registro nativo de múltiplos agentes na versão em uso, e como fica a navegação entre eles na UI
- Definir o mecanismo de promoção de `agents/_generated/` → `agents/` (manual, PR, ou script de revisão)

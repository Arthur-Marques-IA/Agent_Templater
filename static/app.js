// State Global do Cliente
let state = {
  agents: [],
  activeAgentName: null,
  activeAgentDetails: null,
  copilotOpen: false,
  apiTools: [],
  promptEditMode: false
};

document.addEventListener('DOMContentLoaded', () => {
  initApp();
});

function initApp() {
  setupEventListeners();
  loadAgentsList();
}

// ===== EVENT LISTENERS =====
function setupEventListeners() {
  // Navegação de Abas Principal
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });

  // Abas de Preview de Código (Export)
  document.querySelectorAll('.preview-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.preview-tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.preview-code-block').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const targetId = btn.getAttribute('data-preview');
      const targetBlock = document.getElementById(targetId);
      if (targetBlock) targetBlock.classList.add('active');
    });
  });

  // Copiar Código
  document.querySelectorAll('.btn-copy-code').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      const codeEl = document.getElementById(targetId);
      if (codeEl) {
        navigator.clipboard.writeText(codeEl.innerText).then(() => {
          const orig = btn.innerHTML;
          btn.innerHTML = '<i class="fa-solid fa-check"></i> Copiado!';
          setTimeout(() => { btn.innerHTML = orig; }, 2000);
        });
      }
    });
  });

  // Prompt Markdown Visual & Raw Toggle
  const btnTogglePromptMode = document.getElementById('btn-toggle-prompt-mode');
  const btnFinishPromptEdit = document.getElementById('btn-finish-prompt-edit');
  const promptPreviewCard = document.getElementById('prompt-preview-card');
  const promptRawContainer = document.getElementById('prompt-editor-raw-container');

  promptPreviewCard.addEventListener('click', () => setPromptEditMode(true));
  btnTogglePromptMode.addEventListener('click', () => setPromptEditMode(!state.promptEditMode));
  btnFinishPromptEdit.addEventListener('click', () => setPromptEditMode(false));

  // Chat Sandbox
  const chatInput = document.getElementById('chat-input');
  const btnSendChat = document.getElementById('btn-send-chat');
  const btnClearChat = document.getElementById('btn-clear-chat');

  btnSendChat.addEventListener('click', sendChatMessage);
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendChatMessage();
    }
  });

  btnClearChat.addEventListener('click', () => {
    document.getElementById('chat-messages').innerHTML = `
      <div class="welcome-message">
        <i class="fa-solid fa-comments-dollar welcome-icon"></i>
        <h3>Histórico Limpo</h3>
        <p>Envie uma nova mensagem para iniciar a conversa.</p>
      </div>
    `;
  });

  // Editor Actions
  document.getElementById('btn-save-agent').addEventListener('click', saveActiveAgent);
  document.getElementById('btn-optimize-prompt').addEventListener('click', askCopilotToOptimizePrompt);

  // Header Actions
  document.getElementById('btn-promote-agent').addEventListener('click', promoteActiveAgent);
  document.getElementById('btn-delete-agent').addEventListener('click', deleteActiveAgent);
  document.getElementById('btn-header-copilot').addEventListener('click', () => toggleCopilot(true));

  // Exportar ZIP
  document.getElementById('btn-download-zip').addEventListener('click', downloadAgentZip);

  // Copilot Drawer
  document.getElementById('btn-close-copilot').addEventListener('click', () => toggleCopilot(false));
  const copilotInput = document.getElementById('copilot-input');
  const btnSendCopilot = document.getElementById('btn-send-copilot');

  btnSendCopilot.addEventListener('click', sendCopilotMessage);
  copilotInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendCopilotMessage();
    }
  });

  // Modal Novo Agente
  const modalNewAgent = document.getElementById('modal-new-agent');
  document.getElementById('btn-new-agent').addEventListener('click', () => modalNewAgent.classList.add('open'));
  document.getElementById('btn-close-modal').addEventListener('click', () => modalNewAgent.classList.remove('open'));
  document.getElementById('btn-cancel-modal').addEventListener('click', () => modalNewAgent.classList.remove('open'));
  document.getElementById('btn-submit-new-agent').addEventListener('click', createNewAgent);

  // Modal API Tool
  const modalApiTool = document.getElementById('modal-api-tool');
  document.getElementById('btn-add-api-tool').addEventListener('click', () => modalApiTool.classList.add('open'));
  document.getElementById('btn-close-api-modal').addEventListener('click', () => modalApiTool.classList.remove('open'));
  document.getElementById('btn-cancel-api-modal').addEventListener('click', () => modalApiTool.classList.remove('open'));
  document.getElementById('btn-test-api-endpoint').addEventListener('click', testApiEndpoint);
  document.getElementById('btn-submit-api-tool').addEventListener('click', addApiToolToList);

  // Modal .env
  const modalEnv = document.getElementById('modal-env');
  document.getElementById('btn-open-env-modal').addEventListener('click', openEnvModal);
  document.getElementById('btn-close-env-modal').addEventListener('click', () => modalEnv.classList.remove('open'));
  document.getElementById('btn-cancel-env-modal').addEventListener('click', () => modalEnv.classList.remove('open'));
  document.getElementById('btn-save-env-modal').addEventListener('click', saveEnvVars);

  // Filtro de agentes
  document.getElementById('search-agents-input').addEventListener('input', (e) => filterAgentsList(e.target.value));
}

function switchTab(tabId) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

  const activeBtn = document.querySelector(`.tab-btn[data-tab="${tabId}"]`);
  const activeContent = document.getElementById(tabId);

  if (activeBtn) activeBtn.classList.add('active');
  if (activeContent) activeContent.classList.add('active');
}

function toggleCopilot(open) {
  const drawer = document.getElementById('copilot-drawer');
  state.copilotOpen = open;
  if (open) drawer.classList.add('open'); else drawer.classList.remove('open');
}

function setPromptEditMode(isEditMode) {
  state.promptEditMode = isEditMode;
  const previewCard = document.getElementById('prompt-preview-card');
  const rawContainer = document.getElementById('prompt-editor-raw-container');
  const modeLabel = document.getElementById('prompt-mode-label');
  const textarea = document.getElementById('edit-agent-prompt');
  const renderedBox = document.getElementById('prompt-markdown-rendered');

  if (isEditMode) {
    previewCard.style.display = 'none';
    rawContainer.classList.remove('hidden');
    modeLabel.textContent = 'Visualizar Markdown';
    textarea.focus();
  } else {
    // Renderiza o markdown formatado
    const val = textarea.value.trim();
    if (val) {
      renderedBox.innerHTML = typeof marked !== 'undefined' ? marked.parse(val) : escapeHtml(val);
    } else {
      renderedBox.innerHTML = '<em>Nenhuma instrução definida. Clique para editar o prompt.</em>';
    }
    previewCard.style.display = 'block';
    rawContainer.classList.add('hidden');
    modeLabel.textContent = 'Editar Prompt';
  }
}

// ===== API & DATA LOADING =====
async function loadAgentsList() {
  try {
    const res = await fetch('/api/agents');
    const data = await res.json();
    state.agents = data.agents || [];
    renderAgentsSidebar(state.agents);

    if (!state.activeAgentName && state.agents.length > 0) {
      selectAgent(state.agents[0].name);
    }
  } catch (err) {
    console.error("Erro ao carregar agentes:", err);
  }
}

function renderAgentsSidebar(agentsList) {
  const prodList = document.getElementById('prod-agents-list');
  const draftList = document.getElementById('draft-agents-list');
  
  prodList.innerHTML = '';
  draftList.innerHTML = '';

  let prodCount = 0, draftCount = 0;

  agentsList.forEach(agent => {
    const isProd = agent.status === 'production';
    if (isProd) prodCount++; else draftCount++;

    const item = document.createElement('div');
    item.className = `agent-item ${agent.name === state.activeAgentName ? 'active' : ''}`;
    item.setAttribute('data-name', agent.name);
    item.innerHTML = `
      <div class="agent-item-info">
        <h4>${escapeHtml(agent.name)}</h4>
        <p>${escapeHtml(agent.description || 'Sem descrição')}</p>
      </div>
      <span class="badge-status ${isProd ? 'prod' : 'draft'}">${isProd ? 'PROD' : 'DRAFT'}</span>
    `;

    item.addEventListener('click', () => selectAgent(agent.name));

    if (isProd) prodList.appendChild(item); else draftList.appendChild(item);
  });

  document.getElementById('prod-count').textContent = prodCount;
  document.getElementById('draft-count').textContent = draftCount;
}

function filterAgentsList(query) {
  const q = query.toLowerCase().trim();
  const filtered = state.agents.filter(a => 
    a.name.toLowerCase().includes(q) || (a.description && a.description.toLowerCase().includes(q))
  );
  renderAgentsSidebar(filtered);
}

async function selectAgent(agentName) {
  state.activeAgentName = agentName;
  renderAgentsSidebar(state.agents);

  try {
    const res = await fetch(`/api/agents/${agentName}`);
    if (!res.ok) throw new Error("Erro ao carregar agente");
    const details = await res.json();
    state.activeAgentDetails = details;

    updateHeaderUI(details);
    populateEditorUI(details);
    updateExportUI(details);

    document.getElementById('chat-messages').innerHTML = `
      <div class="welcome-message">
        <i class="fa-solid fa-comments-dollar welcome-icon"></i>
        <h3>Sandbox de Teste: ${escapeHtml(details.name)}</h3>
        <p>${escapeHtml(details.config.description || 'Envie uma mensagem para interagir.')}</p>
      </div>
    `;

  } catch (err) {
    console.error("Erro ao selecionar agente:", err);
  }
}

function updateHeaderUI(details) {
  document.getElementById('active-agent-name').textContent = details.name;
  document.getElementById('active-agent-desc').textContent = details.config.description || 'Sem descrição.';

  const isDraft = details.status === 'draft';
  const statusPill = document.getElementById('active-agent-status');
  statusPill.textContent = isDraft ? 'DRAFT' : 'PRODUÇÃO';
  statusPill.className = `status-pill ${isDraft ? 'draft' : 'prod'}`;

  document.getElementById('active-agent-model').textContent = details.config.model?.id || 'gemini-2.5-flash';

  const memProvider = details.config.memory_config?.provider || 'in_memory';
  const memoryPill = document.getElementById('active-agent-memory-type');
  memoryPill.innerHTML = `<i class="fa-solid fa-database"></i> ${memProvider.toUpperCase()}`;

  document.getElementById('btn-promote-agent').style.display = isDraft ? 'flex' : 'none';
}

function populateEditorUI(details) {
  document.getElementById('edit-agent-name').value = details.name;
  document.getElementById('edit-agent-name').disabled = true;
  document.getElementById('edit-agent-desc').value = details.config.description || '';
  document.getElementById('edit-agent-model').value = details.config.model?.id || 'gemini-2.5-flash';
  
  // Memória
  const memProvider = details.config.memory_config?.provider || 'in_memory';
  document.getElementById('edit-agent-memory-provider').value = memProvider;

  // System Prompt
  const promptVal = details.prompt || '';
  document.getElementById('edit-agent-prompt').value = promptVal;
  setPromptEditMode(false);

  // Built-in Agno Toolkits Checkboxes
  const tools = details.config.tools || [];
  document.querySelectorAll('.tool-chk').forEach(chk => {
    chk.checked = tools.includes(chk.value);
  });

  // API Tools
  state.apiTools = details.config.api_tools || [];
  renderApiToolsList();

  // Custom Python tools.py
  document.getElementById('edit-agent-tools-code').value = details.tools_code || '';
  document.getElementById('save-status-msg').textContent = '';
}

function renderApiToolsList() {
  const container = document.getElementById('api-tools-list-container');
  if (state.apiTools.length === 0) {
    container.innerHTML = '<p class="empty-tools-text">Nenhuma ferramenta de API REST configurada.</p>';
    return;
  }

  container.innerHTML = '';
  state.apiTools.forEach((tool, index) => {
    const card = document.createElement('div');
    card.className = 'api-tool-card';
    card.innerHTML = `
      <div class="api-tool-info">
        <strong>${escapeHtml(tool.name)} (${tool.method})</strong>
        <span>${escapeHtml(tool.url)}</span>
      </div>
      <button class="btn-remove-api-tool" title="Remover Tool"><i class="fa-solid fa-trash"></i></button>
    `;
    card.querySelector('.btn-remove-api-tool').addEventListener('click', () => {
      state.apiTools.splice(index, 1);
      renderApiToolsList();
    });
    container.appendChild(card);
  });
}

function updateExportUI(details) {
  const curlCode = `curl -X POST "http://localhost:8000/api/agents/${details.name}/chat" \\
  -H "Content-Type: application/json" \\
  -d '{"message": "Olá!"}'`;
  document.getElementById('code-curl-text').textContent = curlCode;

  const pureAgnoCode = `# Script Python Autônomo Agno Nativo
from agno.agent import Agent
from agno.models.google import Gemini
from agno.tools.duckduckgo import DuckDuckGoTools

agent = Agent(
    name="${details.name}",
    description="${details.config.description || ''}",
    model=Gemini(id="${details.config.model?.id || 'gemini-2.5-flash'}"),
    instructions="""${(details.prompt || '').replace(/"/g, '\\"')}" \",
    tools=[DuckDuckGoTools()],
    markdown=True
)

if __name__ == "__main__":
    agent.cli_app()`;
  document.getElementById('code-pure-agno-text').textContent = pureAgnoCode;
}

// ===== API TOOL MODAL & TEST =====
async function testApiEndpoint() {
  const url = document.getElementById('api-tool-url').value.trim();
  const method = document.getElementById('api-tool-method').value;
  const paramName = document.getElementById('api-tool-param').value.trim() || 'query';

  if (!url) {
    alert("Informe a URL para testar.");
    return;
  }

  const resultBox = document.getElementById('api-test-result-box');
  const resultText = document.getElementById('api-test-result-text');

  resultBox.classList.remove('hidden');
  resultText.textContent = "Testando conexão HTTP...";

  try {
    const res = await fetch('/api/test-api-tool', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: url,
        method: method,
        param_name: paramName,
        test_param_value: 'teste'
      })
    });

    const data = await res.json();
    resultText.textContent = JSON.stringify(data, null, 2);
  } catch (err) {
    resultText.textContent = `Erro ao testar API: ${err.message}`;
  }
}

function addApiToolToList() {
  const name = document.getElementById('api-tool-name').value.trim();
  const desc = document.getElementById('api-tool-desc').value.trim();
  const method = document.getElementById('api-tool-method').value;
  const paramName = document.getElementById('api-tool-param').value.trim() || 'query';
  const url = document.getElementById('api-tool-url').value.trim();

  if (!name || !url) {
    alert("Informe ao menos o nome e a URL da API.");
    return;
  }

  state.apiTools.push({
    name: name,
    description: desc || `Chama API ${name}`,
    url: url,
    method: method,
    param_name: paramName,
    headers: {}
  });

  renderApiToolsList();
  document.getElementById('modal-api-tool').classList.remove('open');
  
  // Limpa formulário
  document.getElementById('api-tool-name').value = '';
  document.getElementById('api-tool-desc').value = '';
  document.getElementById('api-tool-url').value = '';
  document.getElementById('api-test-result-box').classList.add('hidden');
}

// ===== SAVE AGENT =====
async function saveActiveAgent() {
  if (!state.activeAgentName) return;

  const statusMsg = document.getElementById('save-status-msg');
  statusMsg.className = 'status-message';
  statusMsg.textContent = 'Salvando...';

  const name = document.getElementById('edit-agent-name').value.trim();
  const desc = document.getElementById('edit-agent-desc').value.trim();
  const modelId = document.getElementById('edit-agent-model').value;
  const memProvider = document.getElementById('edit-agent-memory-provider').value;
  const prompt = document.getElementById('edit-agent-prompt').value;
  const toolsCode = document.getElementById('edit-agent-tools-code').value;

  const tools = [];
  document.querySelectorAll('.tool-chk:checked').forEach(chk => {
    tools.push(chk.value);
  });

  if (toolsCode && toolsCode.includes('def ')) {
    const matches = toolsCode.match(/def\s+([a-zA-Z0-9_]+)\s*\(/g);
    if (matches) {
      matches.forEach(m => {
        const funcName = m.replace('def', '').replace('(', '').trim();
        tools.push(`custom:tools.${funcName}`);
      });
    }
  }

  try {
    const res = await fetch(`/api/agents/${name}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name,
        description: desc,
        model_id: modelId,
        prompt: prompt,
        tools: tools,
        api_tools: state.apiTools,
        tools_code: toolsCode,
        memory: true,
        memory_config: { provider: memProvider }
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Falha ao salvar");

    statusMsg.className = 'status-message success';
    statusMsg.textContent = 'Alterações salvas com sucesso!';
    
    await loadAgentsList();
    await selectAgent(name);

    setTimeout(() => { statusMsg.textContent = ''; }, 3000);
  } catch (err) {
    statusMsg.className = 'status-message error';
    statusMsg.textContent = `Erro: ${err.message}`;
  }
}

// ===== ENV MODAL =====
async function openEnvModal() {
  const modal = document.getElementById('modal-env');
  modal.classList.add('open');

  const container = document.getElementById('env-inputs-container');
  container.innerHTML = '<p><i class="fa-solid fa-spinner fa-spin"></i> Carregando .env...</p>';

  try {
    const res = await fetch('/api/env');
    const data = await res.json();
    const vars = data.env_vars || {};

    if (!vars['GOOGLE_API_KEY']) vars['GOOGLE_API_KEY'] = '';

    container.innerHTML = '';
    Object.keys(vars).forEach(key => {
      const group = document.createElement('div');
      group.className = 'form-group';
      group.innerHTML = `
        <label for="env-${key}">${escapeHtml(key)}</label>
        <input type="text" class="env-key-input" data-key="${escapeHtml(key)}" value="${escapeHtml(vars[key])}">
      `;
      container.appendChild(group);
    });
  } catch (err) {
    container.innerHTML = `<p style="color: var(--accent-rose);">Erro ao carregar .env: ${err.message}</p>`;
  }
}

async function saveEnvVars() {
  const inputs = document.querySelectorAll('.env-key-input');
  const envDict = {};
  inputs.forEach(inp => {
    envDict[inp.getAttribute('data-key')] = inp.value.trim();
  });

  try {
    const res = await fetch('/api/env', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ env_vars: envDict })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Erro ao salvar");

    alert("Variáveis .env salvas com sucesso!");
    document.getElementById('modal-env').classList.remove('open');
  } catch (err) {
    alert(`Erro: ${err.message}`);
  }
}

// ===== NOVO AGENTE =====
async function createNewAgent() {
  const name = document.getElementById('new-agent-name').value.trim().toLowerCase();
  const desc = document.getElementById('new-agent-desc').value.trim();
  const prompt = document.getElementById('new-agent-prompt').value.trim();

  if (!name) { alert("Informe o nome do agente."); return; }

  try {
    const res = await fetch('/api/agents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name,
        description: desc || "Novo agente em rascunho",
        model_id: "gemini-2.5-flash",
        prompt: prompt || "Você é um assistente útil e prestativo.",
        tools: []
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Erro ao criar agente");

    document.getElementById('modal-new-agent').classList.remove('open');
    document.getElementById('new-agent-name').value = '';
    document.getElementById('new-agent-desc').value = '';
    document.getElementById('new-agent-prompt').value = '';

    await loadAgentsList();
    selectAgent(name);
  } catch (err) {
    alert(`Erro: ${err.message}`);
  }
}

// ===== PROMOVER & EXCLUIR =====
async function promoteActiveAgent() {
  if (!state.activeAgentName) return;
  if (!confirm(`Promover o agente '${state.activeAgentName}' para Produção?`)) return;

  try {
    const res = await fetch(`/api/agents/${state.activeAgentName}/promote`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail);

    alert(data.message);
    await loadAgentsList();
    selectAgent(state.activeAgentName);
  } catch (err) {
    alert(`Erro: ${err.message}`);
  }
}

async function deleteActiveAgent() {
  if (!state.activeAgentName) return;
  if (!confirm(`Excluir permanentemente o agente '${state.activeAgentName}'?`)) return;

  try {
    const res = await fetch(`/api/agents/${state.activeAgentName}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail);

    state.activeAgentName = null;
    await loadAgentsList();
  } catch (err) {
    alert(`Erro: ${err.message}`);
  }
}

// ===== CHAT SANDBOX =====
async function sendChatMessage() {
  const inputEl = document.getElementById('chat-input');
  const message = inputEl.value.trim();
  if (!message || !state.activeAgentName) return;

  inputEl.value = '';
  const messagesContainer = document.getElementById('chat-messages');

  appendChatBubble(messagesContainer, 'user', message);
  const loadingBubble = appendChatBubble(messagesContainer, 'agent', '<i class="fa-solid fa-circle-notch fa-spin"></i> Processando resposta...');

  try {
    const res = await fetch(`/api/agents/${state.activeAgentName}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: message })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Erro no agente");

    const markdownHtml = typeof marked !== 'undefined' ? marked.parse(data.response) : data.response;
    const contentEl = loadingBubble.querySelector('.message-content');
    contentEl.innerHTML = markdownHtml;

    // Botão contextual do Copilot no balão do agente
    const btnCopilotBubble = document.createElement('button');
    btnCopilotBubble.className = 'btn-chat-bubble-copilot';
    btnCopilotBubble.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Copilot: Analisar esta resposta';
    btnCopilotBubble.addEventListener('click', () => {
      toggleCopilot(true);
      document.getElementById('copilot-input').value = `Análise a resposta dada pelo agente para a mensagem "${message}":\n\n"${data.response}"`;
    });
    contentEl.appendChild(btnCopilotBubble);

  } catch (err) {
    loadingBubble.querySelector('.message-content').innerHTML = `<span style="color: var(--accent-rose);">Erro: ${escapeHtml(err.message)}</span>`;
  }

  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

function appendChatBubble(container, role, textOrHtml) {
  const welcome = container.querySelector('.welcome-message');
  if (welcome) welcome.remove();

  const bubble = document.createElement('div');
  bubble.className = `chat-bubble ${role}`;

  const avatar = document.createElement('div');
  avatar.className = 'avatar';
  avatar.innerHTML = role === 'user' ? '<i class="fa-solid fa-user"></i>' : '<i class="fa-solid fa-robot"></i>';

  const content = document.createElement('div');
  content.className = 'message-content';
  content.innerHTML = role === 'user' ? escapeHtml(textOrHtml) : textOrHtml;

  bubble.appendChild(avatar);
  bubble.appendChild(content);
  container.appendChild(bubble);

  container.scrollTop = container.scrollHeight;
  return bubble;
}

// ===== COPILOT =====
function askCopilotToOptimizePrompt() {
  toggleCopilot(true);
  document.getElementById('copilot-input').value = `Otimize e estruture o System Prompt deste agente para deixá-lo mais eficiente.`;
}

async function sendCopilotMessage() {
  const inputEl = document.getElementById('copilot-input');
  const message = inputEl.value.trim();
  if (!message) return;

  inputEl.value = '';
  const container = document.getElementById('copilot-messages');

  const welcome = container.querySelector('.copilot-welcome');
  if (welcome) welcome.remove();

  const userMsg = document.createElement('div');
  userMsg.className = 'chat-bubble user';
  userMsg.innerHTML = `<div class="avatar"><i class="fa-solid fa-user"></i></div><div class="message-content">${escapeHtml(message)}</div>`;
  container.appendChild(userMsg);

  const copilotMsg = document.createElement('div');
  copilotMsg.className = 'chat-bubble agent';
  copilotMsg.innerHTML = `<div class="avatar" style="background: var(--accent-cyan);"><i class="fa-solid fa-wand-magic-sparkles"></i></div><div class="message-content"><i class="fa-solid fa-circle-notch fa-spin"></i> Analisando...</div>`;
  container.appendChild(copilotMsg);

  container.scrollTop = container.scrollHeight;

  const currentContext = state.activeAgentDetails ? {
    name: state.activeAgentDetails.name,
    description: state.activeAgentDetails.config.description,
    model_id: state.activeAgentDetails.config.model?.id,
    prompt: document.getElementById('edit-agent-prompt').value,
    tools: state.activeAgentDetails.config.tools
  } : null;

  try {
    const res = await fetch('/api/builder/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: message,
        current_agent_context: currentContext
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Erro no Copilot");

    const contentEl = copilotMsg.querySelector('.message-content');
    const rawText = data.response;
    contentEl.innerHTML = typeof marked !== 'undefined' ? marked.parse(rawText) : rawText;

    checkAndAttachApplyButtons(contentEl, rawText);

  } catch (err) {
    copilotMsg.querySelector('.message-content').innerHTML = `<span style="color: var(--accent-rose);">Erro: ${escapeHtml(err.message)}</span>`;
  }

  container.scrollTop = container.scrollHeight;
}

function checkAndAttachApplyButtons(contentEl, rawText) {
  const markdownBlocks = rawText.match(/```markdown([\s\S]*?)```/);
  if (markdownBlocks && markdownBlocks[1]) {
    const extractedPrompt = markdownBlocks[1].trim();
    const btn = document.createElement('button');
    btn.className = 'btn-action btn-promote';
    btn.style.marginTop = '10px';
    btn.innerHTML = '<i class="fa-solid fa-file-import"></i> Aplicar Prompt no Editor';
    btn.addEventListener('click', () => {
      switchTab('tab-editor');
      document.getElementById('edit-agent-prompt').value = extractedPrompt;
      setPromptEditMode(false);
      btn.innerHTML = '<i class="fa-solid fa-check"></i> Prompt Aplicado!';
    });
    contentEl.appendChild(btn);
  }
}

function downloadAgentZip() {
  if (!state.activeAgentName) return;
  window.location.href = `/api/agents/${state.activeAgentName}/export`;
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

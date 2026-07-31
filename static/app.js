// State Global do Cliente
let state = {
  agents: [],
  activeAgentName: null,
  activeAgentDetails: null,
  copilotOpen: false,
  apiTools: [],
  promptEditMode: false,
  generatedToolCode: "",
  activeProvider: "google"
};

const PROVIDER_MODELS = {
  google: [
    { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash (Rápido & Eficiente)" },
    { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro (Raciocínio Avançado)" },
    { id: "gemini-2.0-flash", name: "Gemini 2.0 Flash" }
  ],
  openai: [
    { id: "gpt-4o", name: "GPT-4o (Flagship Multimodal)" },
    { id: "gpt-4o-mini", name: "GPT-4o Mini (Leve & Econômico)" },
    { id: "o3-mini", name: "o3-mini (Raciocínio Lógico Avançado)" },
    { id: "o1", name: "o1 (Raciocínio Profundo)" }
  ],
  anthropic: [
    { id: "claude-3-7-sonnet", name: "Claude 3.7 Sonnet (Híbrido Raciocínio/Código)" },
    { id: "claude-3-5-sonnet", name: "Claude 3.5 Sonnet (Recomendado para Coding)" },
    { id: "claude-3-5-haiku", name: "Claude 3.5 Haiku (Ultra Rápido)" }
  ],
  groq: [
    { id: "llama-3.3-70b-versatile", name: "Llama 3.3 70B Versatile (Ultra-fast)" },
    { id: "mixtral-8x7b-32768", name: "Mixtral 8x7b Instruct" },
    { id: "deepseek-r1-distill-llama-70b", name: "DeepSeek R1 Distill Llama 70B" }
  ],
  ollama: [
    { id: "llama3.2", name: "Llama 3.2 (Local Ollama)" },
    { id: "qwen2.5-coder", name: "Qwen 2.5 Coder (Local Ollama)" },
    { id: "deepseek-r1", name: "DeepSeek R1 (Local Ollama)" }
  ],
  deepseek: [
    { id: "deepseek-chat", name: "DeepSeek-V3 (Chat & Geral)" },
    { id: "deepseek-reasoner", name: "DeepSeek-R1 (Reasoner Raciocínio)" }
  ]
};

const PYTHON_TEMPLATES = {
  scraper: `import requests
from bs4 import BeautifulSoup

def web_scraper_tool(url: str) -> str:
    '''Extrai texto de uma página web via HTTP GET.
    Use esta ferramenta quando precisar ler o conteúdo HTML de um site especifico.'''
    try:
        resp = requests.get(url, timeout=10, headers={'User-Agent': 'Mozilla/5.0'})
        soup = BeautifulSoup(resp.text, 'html.parser')
        for script in soup(["script", "style"]):
            script.decompose()
        text = soup.get_text(separator=' ')
        lines = (line.strip() for line in text.splitlines())
        chunks = (phrase.strip() for line in lines for phrase in line.split("  "))
        clean_text = ' '.join(chunk for chunk in chunks if chunk)
        return clean_text[:3000]
    except Exception as e:
        return f"Erro ao raspar site: {str(e)}"
`,
  api_fetch: `import urllib.request
import json

def api_fetcher_tool(endpoint_url: str) -> str:
    '''Faz uma requisição HTTP GET para uma API e retorna a resposta formatada em JSON.
    Ideal para buscar dados de APIs públicas.'''
    try:
        req = urllib.request.Request(endpoint_url, headers={'Accept': 'application/json'})
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode('utf-8'))
            return json.dumps(data, indent=2, ensure_ascii=False)[:2500]
    except Exception as e:
        return f"Erro na requisição API: {str(e)}"
`,
  json_proc: `import json

def json_processor_tool(json_string: str, search_key: str) -> str:
    '''Filtra e extrai valores de uma string JSON pela chave fornecida.'''
    try:
        data = json.loads(json_string)
        if isinstance(data, dict) and search_key in data:
            return f"Valor encontrado para '{search_key}': {data[search_key]}"
        return f"Chave '{search_key}' não encontrada no JSON."
    except Exception as e:
        return f"Erro ao processar JSON: {str(e)}"
`
};

document.addEventListener('DOMContentLoaded', () => {
  initApp();
});

function initApp() {
  setupEventListeners();
  setupSubtabs();
  setupProviderChips();
  setupToolsFilter();
  setupRagEvents();
  setupAiToolGenEvents();
  setupWizardEvents();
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

  if (promptPreviewCard) promptPreviewCard.addEventListener('click', () => setPromptEditMode(true));
  if (btnTogglePromptMode) btnTogglePromptMode.addEventListener('click', () => setPromptEditMode(!state.promptEditMode));
  if (btnFinishPromptEdit) btnFinishPromptEdit.addEventListener('click', () => setPromptEditMode(false));

  // Chat Sandbox
  const chatInput = document.getElementById('chat-input');
  const btnSendChat = document.getElementById('btn-send-chat');
  const btnClearChat = document.getElementById('btn-clear-chat');

  if (btnSendChat) btnSendChat.addEventListener('click', sendChatMessage);
  if (chatInput) {
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendChatMessage();
      }
    });
  }

  if (btnClearChat) {
    btnClearChat.addEventListener('click', () => {
      document.getElementById('chat-messages').innerHTML = `
        <div class="welcome-message">
          <i class="fa-solid fa-comments-dollar welcome-icon"></i>
          <h3>Histórico Limpo</h3>
          <p>Envie uma nova mensagem para iniciar a conversa.</p>
        </div>
      `;
    });
  }

  // Editor Actions (Suporte a múltiplos botões .btn-save-agent)
  document.querySelectorAll('.btn-save-agent').forEach(btn => {
    btn.addEventListener('click', saveActiveAgent);
  });
  document.getElementById('btn-optimize-prompt').addEventListener('click', askCopilotToOptimizePrompt);

  // Templates Select em Python Tools
  const selectTemplate = document.getElementById('select-tool-template');
  if (selectTemplate) {
    selectTemplate.addEventListener('change', (e) => {
      const tmplKey = e.target.value;
      if (tmplKey && PYTHON_TEMPLATES[tmplKey]) {
        const editor = document.getElementById('edit-agent-tools-code');
        editor.value = (editor.value.trim() ? editor.value + "\n\n" : "") + PYTHON_TEMPLATES[tmplKey];
        e.target.value = "";
      }
    });
  }

  // Header Actions
  const btnPromote = document.getElementById('btn-promote-agent');
  const btnDelete = document.getElementById('btn-delete-agent');
  const btnHeaderCopilot = document.getElementById('btn-header-copilot');
  const btnOptPrompt = document.getElementById('btn-optimize-prompt');

  if (btnPromote) btnPromote.addEventListener('click', promoteActiveAgent);
  if (btnDelete) btnDelete.addEventListener('click', deleteActiveAgent);
  if (btnHeaderCopilot) btnHeaderCopilot.addEventListener('click', () => toggleCopilot(true));
  if (btnOptPrompt) btnOptPrompt.addEventListener('click', askCopilotToOptimizePrompt);

  // Exportar ZIP
  const btnZip = document.getElementById('btn-download-zip');
  if (btnZip) btnZip.addEventListener('click', downloadAgentZip);

  // Copilot Drawer
  const btnCloseCopilot = document.getElementById('btn-close-copilot');
  if (btnCloseCopilot) btnCloseCopilot.addEventListener('click', () => toggleCopilot(false));
  
  const copilotInput = document.getElementById('copilot-input');
  const btnSendCopilot = document.getElementById('btn-send-copilot');

  if (btnSendCopilot) btnSendCopilot.addEventListener('click', sendCopilotMessage);
  if (copilotInput) {
    copilotInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendCopilotMessage();
      }
    });
  }

  // Modal Novo Agente (Fechamento)
  const modalNewAgent = document.getElementById('modal-new-agent');
  document.querySelectorAll('#btn-close-modal, #btn-cancel-modal').forEach(btn => {
    btn.addEventListener('click', () => {
      if (modalNewAgent) modalNewAgent.classList.remove('open');
    });
  });

  // Modal API Tool
  const modalApiTool = document.getElementById('modal-api-tool');
  const btnAddApi = document.getElementById('btn-add-api-tool');
  const btnCloseApi = document.getElementById('btn-close-api-modal');
  const btnCancelApi = document.getElementById('btn-cancel-api-modal');
  const btnTestApi = document.getElementById('btn-test-api-endpoint');
  const btnSubmitApi = document.getElementById('btn-submit-api-tool');

  if (btnAddApi) btnAddApi.addEventListener('click', () => modalApiTool.classList.add('open'));
  if (btnCloseApi) btnCloseApi.addEventListener('click', () => modalApiTool.classList.remove('open'));
  if (btnCancelApi) btnCancelApi.addEventListener('click', () => modalApiTool.classList.remove('open'));
  if (btnTestApi) btnTestApi.addEventListener('click', testApiEndpoint);
  if (btnSubmitApi) btnSubmitApi.addEventListener('click', addApiToolToList);

  // Modal .env
  const modalEnv = document.getElementById('modal-env');
  const btnOpenEnv = document.getElementById('btn-open-env-modal');
  const btnCloseEnv = document.getElementById('btn-close-env-modal');
  const btnCancelEnv = document.getElementById('btn-cancel-env-modal');
  const btnSaveEnv = document.getElementById('btn-save-env-modal');

  if (btnOpenEnv) btnOpenEnv.addEventListener('click', openEnvModal);
  if (btnCloseEnv) btnCloseEnv.addEventListener('click', () => modalEnv.classList.remove('open'));
  if (btnCancelEnv) btnCancelEnv.addEventListener('click', () => modalEnv.classList.remove('open'));
  if (btnSaveEnv) btnSaveEnv.addEventListener('click', saveEnvVars);

  // Filtro de agentes na sidebar
  const searchInput = document.getElementById('search-agents-input');
  if (searchInput) searchInput.addEventListener('input', (e) => filterAgentsList(e.target.value));
}

// ===== SETUP SUB-ABAS =====
function setupSubtabs() {
  const subtabBtns = document.querySelectorAll('.subtab-btn');
  subtabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-subtab');
      subtabBtns.forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.subtab-content').forEach(c => c.classList.remove('active'));

      btn.classList.add('active');
      const targetContent = document.getElementById(targetId);
      if (targetContent) targetContent.classList.add('active');
    });
  });
}

// ===== SETUP PROVEDOR LLM DROPDOWN =====
function setupProviderChips() {
  const providerSelect = document.getElementById('edit-agent-provider');
  if (providerSelect) {
    providerSelect.addEventListener('change', (e) => {
      const provider = e.target.value;
      state.activeProvider = provider;
      updateModelDropdown(provider);
    });
  }
}

function updateModelDropdown(provider, selectedModelId = null) {
  const select = document.getElementById('edit-agent-model-id');
  select.innerHTML = '';
  const models = PROVIDER_MODELS[provider] || PROVIDER_MODELS.google;
  
  models.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.name;
    if (selectedModelId && m.id === selectedModelId) opt.selected = true;
    select.appendChild(opt);
  });
}

// ===== SETUP FILTROS E BUSCA DE TOOLS NATIVAS (PROGRESSIVE DISCLOSURE) =====
function setupToolsFilter() {
  const searchInput = document.getElementById('tool-search-input');
  const catBtns = document.querySelectorAll('.category-chip');
  const cards = document.querySelectorAll('.tool-checkbox-card');
  const expandWrapper = document.getElementById('tools-expand-wrapper');
  const expandBtn = document.getElementById('btn-expand-tools');
  const countSpan = document.getElementById('hidden-tools-count');

  let activeCategory = 'all';
  let isExpanded = false;
  const INITIAL_LIMIT = 6;

  function filterCards() {
    const q = searchInput ? searchInput.value.toLowerCase().trim() : '';
    let matchingCards = [];

    cards.forEach(card => {
      const cardCat = card.getAttribute('data-category');
      const text = card.textContent.toLowerCase();
      const matchCat = (activeCategory === 'all' || cardCat === activeCategory);
      const matchSearch = (!q || text.includes(q));

      if (matchCat && matchSearch) {
        matchingCards.push(card);
      } else {
        card.classList.add('hidden');
      }
    });

    const totalMatching = matchingCards.length;
    if (isExpanded || q || activeCategory !== 'all' || totalMatching <= INITIAL_LIMIT) {
      matchingCards.forEach(c => c.classList.remove('hidden'));
      if (expandWrapper) expandWrapper.classList.add('hidden');
    } else {
      matchingCards.forEach((c, idx) => {
        if (idx < INITIAL_LIMIT) {
          c.classList.remove('hidden');
        } else {
          c.classList.add('hidden');
        }
      });
      if (expandWrapper) {
        expandWrapper.classList.remove('hidden');
        if (countSpan) countSpan.textContent = totalMatching - INITIAL_LIMIT;
      }
    }
  }

  if (expandBtn) {
    expandBtn.addEventListener('click', () => {
      isExpanded = true;
      filterCards();
    });
  }

  if (searchInput) {
    searchInput.addEventListener('input', () => {
      isExpanded = false;
      filterCards();
    });
  }

  catBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      catBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeCategory = btn.getAttribute('data-category');
      isExpanded = false;
      filterCards();
    });
  });

  filterCards();
}

// ===== SETUP RAG EVENTS & REATIVIDADE =====
function setupRagEvents() {
  const toggleRag = document.getElementById('edit-rag-enabled');
  const ragBody = document.getElementById('rag-body-content');
  const statusBadge = document.getElementById('rag-toggle-status');
  const ragPanel = document.getElementById('rag-module-panel');
  const dropzone = document.getElementById('drag-upload-zone');
  const fileInput = document.getElementById('rag-file-input');
  const btnTestSearch = document.getElementById('btn-test-rag-search');

  function updateRagVisualState(enabled) {
    if (enabled) {
      if (ragBody) ragBody.classList.remove('disabled-view');
      if (statusBadge) {
        statusBadge.textContent = 'Ativado';
        statusBadge.classList.add('active');
      }
      if (ragPanel) ragPanel.classList.remove('disabled');
    } else {
      if (ragBody) ragBody.classList.add('disabled-view');
      if (statusBadge) {
        statusBadge.textContent = 'Desativado';
        statusBadge.classList.remove('active');
      }
      if (ragPanel) ragPanel.classList.add('disabled');
    }
  }

  if (toggleRag) {
    toggleRag.addEventListener('change', (e) => {
      updateRagVisualState(e.target.checked);
    });
  }

  if (dropzone && fileInput) {
    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.style.borderColor = 'var(--accent-indigo)';
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.style.borderColor = 'rgba(99, 102, 241, 0.3)';
    });
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.style.borderColor = 'rgba(99, 102, 241, 0.3)';
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        uploadRagFiles(e.dataTransfer.files);
      }
    });

    fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length > 0) {
        uploadRagFiles(e.target.files);
      }
    });
  }

  if (btnTestSearch) {
    btnTestSearch.addEventListener('click', testRagSearch);
  }
}

async function loadRagDocuments(agentName) {
  const docsList = document.getElementById('rag-docs-list');
  if (!docsList) return;

  try {
    const res = await fetch(`/api/agents/${agentName}/documents`);
    const data = await res.json();
    const docs = data.documents || [];

    if (docs.length === 0) {
      docsList.innerHTML = '<p class="empty-docs-text">Nenhum documento anexado ainda.</p>';
      return;
    }

    docsList.innerHTML = '';
    docs.forEach(doc => {
      const ext = doc.extension.replace('.', '') || 'file';
      const card = document.createElement('div');
      card.className = 'doc-item-card';
      card.innerHTML = `
        <div class="doc-item-info">
          <span class="doc-badge ${escapeHtml(ext)}">${escapeHtml(ext)}</span>
          <div>
            <span class="doc-name">${escapeHtml(doc.filename)}</span>
            <span class="doc-size"> (${(doc.size_bytes / 1024).toFixed(1)} KB)</span>
          </div>
        </div>
        <button class="btn-delete-doc" title="Excluir documento"><i class="fa-solid fa-trash"></i></button>
      `;

      card.querySelector('.btn-delete-doc').addEventListener('click', async () => {
        if (confirm(`Remover documento '${doc.filename}'?`)) {
          await deleteRagDocument(agentName, doc.filename);
        }
      });

      docsList.appendChild(card);
    });
  } catch (err) {
    console.error("Erro ao carregar documentos RAG:", err);
  }
}

async function uploadRagFiles(files) {
  if (!state.activeAgentName) {
    alert("Selecione um agente primeiro.");
    return;
  }

  for (let i = 0; i < files.length; i++) {
    const formData = new FormData();
    formData.append('file', files[i]);

    try {
      const res = await fetch(`/api/agents/${state.activeAgentName}/documents`, {
        method: 'POST',
        body: formData
      });
      if (!res.ok) throw new Error("Falha no upload");
    } catch (err) {
      alert(`Erro ao fazer upload de ${files[i].name}: ${err.message}`);
    }
  }

  await loadRagDocuments(state.activeAgentName);
}

async function deleteRagDocument(agentName, filename) {
  try {
    const res = await fetch(`/api/agents/${agentName}/documents/${encodeURIComponent(filename)}`, {
      method: 'DELETE'
    });
    if (res.ok) {
      await loadRagDocuments(agentName);
    }
  } catch (err) {
    alert(`Erro ao remover documento: ${err.message}`);
  }
}

async function testRagSearch() {
  if (!state.activeAgentName) return;
  const input = document.getElementById('rag-search-input');
  const resultsBox = document.getElementById('rag-search-results');
  const query = input.value.trim();

  if (!query) {
    alert("Digite um termo para pesquisar.");
    return;
  }

  resultsBox.classList.remove('hidden');
  resultsBox.innerHTML = '<p class="empty-docs-text"><i class="fa-solid fa-spinner fa-spin"></i> Pesquisando na base de documentos...</p>';

  try {
    const res = await fetch(`/api/agents/${state.activeAgentName}/rag/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: query })
    });
    const data = await res.json();
    const results = data.results || [];

    if (results.length === 0) {
      resultsBox.innerHTML = '<p class="empty-docs-text">Nenhum trecho relevante encontrado nos documentos.</p>';
      return;
    }

    resultsBox.innerHTML = '';
    results.forEach(item => {
      const card = document.createElement('div');
      card.className = 'rag-chunk-card';
      card.innerHTML = `
        <div class="rag-chunk-meta">
          <span><i class="fa-solid fa-file"></i> ${escapeHtml(item.filename)} (Trecho #${item.chunk_index + 1})</span>
          <span>Relevância: ${(item.relevance_score * 100).toFixed(0)}%</span>
        </div>
        <div class="rag-chunk-snippet">${escapeHtml(item.snippet)}</div>
      `;
      resultsBox.appendChild(card);
    });
  } catch (err) {
    resultsBox.innerHTML = `<p style="color: var(--accent-rose);">Erro na busca semântica: ${escapeHtml(err.message)}</p>`;
  }
}

// ===== SETUP IA TOOL GENERATOR MODAL =====
function setupAiToolGenEvents() {
  const modal = document.getElementById('modal-ai-tool');
  const btnOpen = document.getElementById('btn-open-ai-tool-modal');
  const btnClose = document.getElementById('btn-close-ai-tool-modal');
  const btnCancel = document.getElementById('btn-cancel-ai-tool-modal');
  const btnSubmit = document.getElementById('btn-generate-ai-tool-submit');
  const btnApply = document.getElementById('btn-apply-ai-tool-code');
  const promptInput = document.getElementById('ai-tool-prompt');
  const resultBox = document.getElementById('ai-tool-result-box');
  const generatedCodeEl = document.getElementById('ai-tool-generated-code');

  if (btnOpen) {
    btnOpen.addEventListener('click', () => {
      modal.classList.add('open');
      resultBox.classList.add('hidden');
      btnApply.classList.add('hidden');
      promptInput.value = '';
    });
  }

  const closeModal = () => modal.classList.remove('open');
  if (btnClose) btnClose.addEventListener('click', closeModal);
  if (btnCancel) btnCancel.addEventListener('click', closeModal);

  if (btnSubmit) {
    btnSubmit.addEventListener('click', async () => {
      const promptText = promptInput.value.trim();
      if (!promptText) {
        alert("Descreva a ferramenta que deseja criar.");
        return;
      }

      btnSubmit.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Gerando...';
      btnSubmit.disabled = true;

      try {
        const currentCode = document.getElementById('edit-agent-tools-code').value;
        const res = await fetch('/api/tools/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: promptText,
            current_code: currentCode
          })
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Erro ao gerar tool");

        state.generatedToolCode = data.generated_code;
        generatedCodeEl.textContent = data.generated_code;
        resultBox.classList.remove('hidden');
        btnApply.classList.remove('hidden');

      } catch (err) {
        alert(`Erro: ${err.message}`);
      } finally {
        btnSubmit.innerHTML = '<i class="fa-solid fa-bolt"></i> Gerar com IA';
        btnSubmit.disabled = false;
      }
    });
  }

  if (btnApply) {
    btnApply.addEventListener('click', () => {
      const editor = document.getElementById('edit-agent-tools-code');
      if (state.generatedToolCode) {
        editor.value = (editor.value.trim() ? editor.value + "\n\n" : "") + state.generatedToolCode;
        closeModal();
      }
    });
  }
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
    await loadRagDocuments(agentName);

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

  const provider = details.config.model?.provider || 'google';
  const modelId = details.config.model?.id || 'gemini-2.5-flash';
  document.getElementById('active-agent-model').textContent = `${provider.toUpperCase()} (${modelId})`;

  const memProvider = details.config.memory_config?.provider || 'in_memory';
  const memoryPill = document.getElementById('active-agent-memory-type');
  memoryPill.innerHTML = `<i class="fa-solid fa-database"></i> ${memProvider.toUpperCase()}`;

  document.getElementById('btn-promote-agent').style.display = isDraft ? 'flex' : 'none';
}

function populateEditorUI(details) {
  document.getElementById('edit-agent-name').value = details.name;
  document.getElementById('edit-agent-name').disabled = true;
  document.getElementById('edit-agent-desc').value = details.config.description || '';

  // Provedor LLM e Modelo
  const provider = details.config.model?.provider || 'google';
  const modelId = details.config.model?.id || 'gemini-2.5-flash';
  state.activeProvider = provider;
  const providerSelect = document.getElementById('edit-agent-provider');
  if (providerSelect) providerSelect.value = provider;

  updateModelDropdown(provider, modelId);
  
  // Memória
  const memProvider = details.config.memory_config?.provider || 'in_memory';
  document.getElementById('edit-agent-memory-provider').value = memProvider;

  // System Prompt
  const promptVal = details.prompt || '';
  document.getElementById('edit-agent-prompt').value = promptVal;
  setPromptEditMode(false);

  // RAG Config
  const ragConfig = details.config.rag_config || {};
  const ragEnabled = ragConfig.enabled || false;
  const toggleRag = document.getElementById('edit-rag-enabled');
  const ragBody = document.getElementById('rag-body-content');

  if (toggleRag) {
    toggleRag.checked = ragEnabled;
    toggleRag.dispatchEvent(new Event('change'));
  }

  if (document.getElementById('edit-rag-embedder')) {
    document.getElementById('edit-rag-embedder').value = ragConfig.embedder || 'google';
  }
  if (document.getElementById('edit-rag-vector-db')) {
    document.getElementById('edit-rag-vector-db').value = ragConfig.vector_db || 'in_memory';
  }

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

  const provider = details.config.model?.provider || 'google';
  const modelId = details.config.model?.id || 'gemini-2.5-flash';
  let importStmt = "from agno.models.google import Gemini";
  let modelInst = `Gemini(id="${modelId}")`;
  if (provider === 'openai') {
    importStmt = "from agno.models.openai import OpenAIChat";
    modelInst = `OpenAIChat(id="${modelId}")`;
  } else if (provider === 'anthropic') {
    importStmt = "from agno.models.anthropic import Claude";
    modelInst = `Claude(id="${modelId}")`;
  } else if (provider === 'groq') {
    importStmt = "from agno.models.groq import Groq";
    modelInst = `Groq(id="${modelId}")`;
  } else if (provider === 'ollama') {
    importStmt = "from agno.models.ollama import Ollama";
    modelInst = `Ollama(id="${modelId}")`;
  } else if (provider === 'deepseek') {
    importStmt = "from agno.models.deepseek import DeepSeek";
    modelInst = `DeepSeek(id="${modelId}")`;
  }

  const pureAgnoCode = `# Script Python Autônomo Agno Nativo
from agno.agent import Agent
${importStmt}

agent = Agent(
    name="${details.name}",
    description="${details.config.description || ''}",
    model=${modelInst},
    instructions="""${(details.prompt || '').replace(/"/g, '\\"')}""",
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
  const provider = document.getElementById('edit-agent-provider').value;
  const modelId = document.getElementById('edit-agent-model-id').value;
  const memProvider = document.getElementById('edit-agent-memory-provider').value;
  const prompt = document.getElementById('edit-agent-prompt').value;
  const toolsCode = document.getElementById('edit-agent-tools-code').value;

  const ragEnabled = document.getElementById('edit-rag-enabled').checked;
  const ragEmbedder = document.getElementById('edit-rag-embedder').value;
  const ragVectorDb = document.getElementById('edit-rag-vector-db').value;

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
        provider: provider,
        model_id: modelId,
        prompt: prompt,
        tools: tools,
        api_tools: state.apiTools,
        tools_code: toolsCode,
        memory: true,
        memory_config: { provider: memProvider },
        rag_config: {
          enabled: ragEnabled,
          embedder: ragEmbedder,
          vector_db: ragVectorDb
        }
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

    const requiredKeys = ['GOOGLE_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GROQ_API_KEY', 'DEEPSEEK_API_KEY'];
    requiredKeys.forEach(k => {
      if (!vars[k]) vars[k] = '';
    });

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
        provider: "google",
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
    provider: state.activeProvider,
    model_id: document.getElementById('edit-agent-model-id').value,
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

// ===== MULTI-STEP CREATION WIZARD LOGIC =====
let wizardState = {
  currentStep: 1,
  preset: 'general',
  provider: 'google',
  modelId: 'gemini-2.5-flash'
};

function setupWizardEvents() {
  const modal = document.getElementById('modal-new-agent');
  const btnNewAgent = document.getElementById('btn-new-agent');
  const btnCloseModal = document.getElementById('btn-close-modal');
  const btnCancelModal = document.getElementById('btn-cancel-modal');

  const btnPrev = document.getElementById('btn-wizard-prev');
  const btnNext = document.getElementById('btn-wizard-next');
  const btnSubmit = document.getElementById('btn-wizard-submit');
  const btnAiPrompt = document.getElementById('btn-wizard-ai-prompt');

  const wizardRagToggle = document.getElementById('wizard-rag-enabled');
  const wizardRagOptionsBox = document.getElementById('wizard-rag-options-box');
  const wizardProvider = document.getElementById('wizard-provider');

  // Abrir e Fechar Modal Wizard
  if (btnNewAgent) {
    btnNewAgent.addEventListener('click', () => {
      resetWizard();
      modal.classList.add('open');
    });
  }

  if (btnCloseModal) btnCloseModal.addEventListener('click', () => modal.classList.remove('open'));
  if (btnCancelModal) btnCancelModal.addEventListener('click', () => modal.classList.remove('open'));

  // Clique nos Cards de Presets do Passo 1
  document.querySelectorAll('.wizard-preset-card').forEach(card => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.wizard-preset-card').forEach(c => c.classList.remove('active'));
      card.classList.add('active');
      wizardState.preset = card.getAttribute('data-preset');
      applyPresetDefaults(wizardState.preset);
      updateLiveAssemblyPreview();
    });

    // Suporte para navegação por teclado (Enter e Space)
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        card.click();
      }
    });
  });

  // Inputs em Tempo Real para Live Preview
  const nameInput = document.getElementById('wizard-agent-name');
  if (nameInput) nameInput.addEventListener('input', updateLiveAssemblyPreview);

  // Atualizar Modelo conforme Provedor no Passo 2
  if (wizardProvider) {
    wizardProvider.addEventListener('change', (e) => {
      const provider = e.target.value;
      wizardState.provider = provider;
      updateWizardModelDropdown(provider);
      updateLiveAssemblyPreview();
    });
  }

  const modelIdEl = document.getElementById('wizard-model-id');
  if (modelIdEl) modelIdEl.addEventListener('change', updateLiveAssemblyPreview);

  const memoryEl = document.getElementById('wizard-memory-provider');
  if (memoryEl) memoryEl.addEventListener('change', updateLiveAssemblyPreview);

  // Toggle RAG no Passo 3
  if (wizardRagToggle) {
    wizardRagToggle.addEventListener('change', (e) => {
      if (e.target.checked) {
        if (wizardRagOptionsBox) wizardRagOptionsBox.classList.remove('hidden');
      } else {
        if (wizardRagOptionsBox) wizardRagOptionsBox.classList.add('hidden');
      }
      updateLiveAssemblyPreview();
    });
  }

  // Toggles de Ferramentas no Passo 4
  document.querySelectorAll('.wizard-tool-chk').forEach(chk => {
    chk.addEventListener('change', updateLiveAssemblyPreview);
  });

  // Navegação
  if (btnNext) btnNext.addEventListener('click', () => navigateWizard(1));
  if (btnPrev) btnPrev.addEventListener('click', () => navigateWizard(-1));
  if (btnSubmit) btnSubmit.addEventListener('click', createAgentFromWizard);

  // Sugestão de System Prompt com IA no Passo 5
  if (btnAiPrompt) {
    btnAiPrompt.addEventListener('click', generateWizardAiPrompt);
  }

  // Clique direto na Stepper Bar (Com Acessibilidade via Teclado)
  document.querySelectorAll('.step-item').forEach(item => {
    item.addEventListener('click', () => {
      const targetStep = parseInt(item.getAttribute('data-step'));
      if (targetStep < wizardState.currentStep || validateWizardStep(wizardState.currentStep)) {
        goToWizardStep(targetStep);
      }
    });
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        item.click();
      }
    });
  });
}

function updateLiveAssemblyPreview() {
  const nameInput = document.getElementById('wizard-agent-name');
  const name = (nameInput && nameInput.value.trim()) ? nameInput.value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-') : 'novo-agente';
  const nameEl = document.getElementById('preview-agent-name');
  if (nameEl) nameEl.textContent = name;

  const activePresetCard = document.querySelector('.wizard-preset-card.active');
  const presetTitle = activePresetCard ? activePresetCard.querySelector('strong').textContent : 'Assistente Geral';
  const presetEl = document.getElementById('preview-agent-preset');
  if (presetEl) presetEl.textContent = `Preset: ${presetTitle}`;

  const providerEl = document.getElementById('wizard-provider');
  const modelIdEl = document.getElementById('wizard-model-id');
  const provider = providerEl ? providerEl.value.toUpperCase() : 'GOOGLE';
  const modelId = modelIdEl ? modelIdEl.value : 'gemini-2.5-flash';
  const modelPreviewEl = document.getElementById('preview-agent-model');
  if (modelPreviewEl) modelPreviewEl.textContent = `${provider} (${modelId})`;

  const memoryEl = document.getElementById('wizard-memory-provider');
  const memoryVal = memoryEl ? memoryEl.value : 'in_memory';
  const memoryPreviewEl = document.getElementById('preview-agent-memory');
  if (memoryPreviewEl) memoryPreviewEl.textContent = memoryVal;

  const ragToggle = document.getElementById('wizard-rag-enabled');
  const ragEnabled = ragToggle ? ragToggle.checked : false;
  const ragPreviewEl = document.getElementById('preview-agent-rag');
  if (ragPreviewEl) {
    ragPreviewEl.textContent = ragEnabled ? 'Ativado (Base Ativa)' : 'Desativado';
    ragPreviewEl.style.color = ragEnabled ? '#10b981' : '#94a3b8';
  }

  const checkedToolsCount = document.querySelectorAll('.wizard-tool-chk:checked').length;
  const toolsPreviewEl = document.getElementById('preview-agent-tools');
  if (toolsPreviewEl) toolsPreviewEl.textContent = `${checkedToolsCount} ativada${checkedToolsCount === 1 ? '' : 's'}`;

  const currentStep = wizardState.currentStep || 1;
  const progressFill = document.getElementById('preview-layer-progress');
  if (progressFill) progressFill.style.width = `${currentStep * 20}%`;

  const layerText = document.getElementById('preview-layer-text');
  if (layerText) layerText.textContent = `Camada ${currentStep}/5 Concluída`;

  const mobileSummaryText = document.getElementById('mobile-summary-text');
  if (mobileSummaryText) mobileSummaryText.textContent = `${name} | ${provider} | ${checkedToolsCount} tools | RAG: ${ragEnabled ? 'ON' : 'OFF'}`;
}

function resetWizard() {
  wizardState.currentStep = 1;
  wizardState.preset = 'general';
  
  const nameEl = document.getElementById('wizard-agent-name');
  const descEl = document.getElementById('wizard-agent-desc');
  const promptEl = document.getElementById('wizard-agent-prompt');

  if (nameEl) nameEl.value = '';
  if (descEl) descEl.value = '';
  if (promptEl) promptEl.value = '';
  
  const ragToggle = document.getElementById('wizard-rag-enabled');
  const ragBox = document.getElementById('wizard-rag-options-box');
  if (ragToggle) {
    ragToggle.checked = false;
    if (ragBox) ragBox.classList.add('hidden');
  }

  document.querySelectorAll('.wizard-tool-chk').forEach(c => c.checked = false);
  document.querySelectorAll('.wizard-preset-card').forEach(c => c.classList.remove('active'));
  const firstPreset = document.querySelector('.wizard-preset-card[data-preset="general"]');
  if (firstPreset) firstPreset.classList.add('active');

  goToWizardStep(1);
  updateLiveAssemblyPreview();
}

function applyPresetDefaults(presetKey) {
  const ragToggle = document.getElementById('wizard-rag-enabled');
  const ragOptionsBox = document.getElementById('wizard-rag-options-box');
  const toolChks = document.querySelectorAll('.wizard-tool-chk');

  // Limpa ferramentas
  toolChks.forEach(c => c.checked = false);

  if (presetKey === 'web_researcher') {
    toolChks.forEach(c => {
      if (c.value.includes('duckduckgo') || c.value.includes('google_search')) c.checked = true;
    });
  } else if (presetKey === 'rag_expert') {
    if (ragToggle) {
      ragToggle.checked = true;
      if (ragOptionsBox) ragOptionsBox.classList.remove('hidden');
    }
  } else if (presetKey === 'python_dev') {
    toolChks.forEach(c => {
      if (c.value.includes('python') || c.value.includes('calculator')) c.checked = true;
    });
  }
  updateLiveAssemblyPreview();
}

function updateWizardModelDropdown(provider) {
  const select = document.getElementById('wizard-model-id');
  if (!select) return;
  select.innerHTML = '';
  const models = PROVIDER_MODELS[provider] || PROVIDER_MODELS.google;
  models.forEach(m => {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.name;
    select.appendChild(opt);
  });
  updateLiveAssemblyPreview();
}

function validateWizardStep(step) {
  if (step === 1) {
    const nameInput = document.getElementById('wizard-agent-name');
    if (!nameInput) return true;
    const name = nameInput.value.trim();
    if (!name) {
      nameInput.style.borderColor = '#ef4444';
      nameInput.style.boxShadow = '0 0 12px rgba(239, 68, 68, 0.5)';
      nameInput.placeholder = 'Por favor, informe o nome aqui...';
      nameInput.focus();
      return false;
    }
    nameInput.style.borderColor = '';
    nameInput.style.boxShadow = '';
    // Formata slug amigável
    nameInput.value = name.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
  }
  return true;
}

function navigateWizard(direction) {
  const newStep = wizardState.currentStep + direction;
  if (direction > 0 && !validateWizardStep(wizardState.currentStep)) return;
  if (newStep >= 1 && newStep <= 5) {
    goToWizardStep(newStep);
  }
}

function goToWizardStep(stepNumber) {
  wizardState.currentStep = stepNumber;

  // Atualizar contêineres de etapas
  document.querySelectorAll('.wizard-step-content').forEach(el => el.classList.remove('active'));
  const activeContent = document.getElementById(`wizard-step-${stepNumber}`);
  if (activeContent) activeContent.classList.add('active');

  // Atualizar Stepper Bar
  document.querySelectorAll('.step-item').forEach(item => {
    const itemStep = parseInt(item.getAttribute('data-step'));
    item.classList.remove('active', 'completed');
    if (itemStep === stepNumber) {
      item.classList.add('active');
    } else if (itemStep < stepNumber) {
      item.classList.add('completed');
    }
  });

  // Atualizar Subtítulo
  const subtitles = {
    1: "Camada 1 de 5: Perfil & Identificação",
    2: "Camada 2 de 5: Cérebro (LLM & Storage)",
    3: "Camada 3 de 5: Conhecimento (Base RAG)",
    4: "Camada 4 de 5: Habilidades & Ferramentas",
    5: "Camada 5 de 5: Diretrizes & System Prompt"
  };
  const subEl = document.getElementById('wizard-step-subtitle');
  if (subEl) subEl.textContent = subtitles[stepNumber] || '';

  // Atualizar Botões do Rodapé
  const btnPrev = document.getElementById('btn-wizard-prev');
  const btnNext = document.getElementById('btn-wizard-next');
  const btnSubmit = document.getElementById('btn-wizard-submit');

  if (btnPrev) {
    btnPrev.style.display = (stepNumber === 1) ? 'none' : 'inline-flex';
  }

  if (btnNext && btnSubmit) {
    if (stepNumber === 5) {
      btnNext.classList.add('hidden');
      btnNext.style.display = 'none';
      btnSubmit.classList.remove('hidden');
      btnSubmit.style.display = 'inline-flex';
      // Auto-gerar sugestão de prompt se estiver vazio
      const promptInput = document.getElementById('wizard-agent-prompt');
      if (promptInput && !promptInput.value.trim()) {
        generateWizardAiPrompt();
      }
    } else {
      btnNext.classList.remove('hidden');
      btnNext.style.display = 'inline-flex';
      btnSubmit.classList.add('hidden');
      btnSubmit.style.display = 'none';
    }
  }

  updateLiveAssemblyPreview();
}

function generateWizardAiPrompt() {
  const nameEl = document.getElementById('wizard-agent-name');
  const descEl = document.getElementById('wizard-agent-desc');
  const promptEl = document.getElementById('wizard-agent-prompt');

  const name = nameEl ? nameEl.value.trim() || 'assistente' : 'assistente';
  const desc = descEl ? descEl.value.trim() || 'Auxilia nas tarefas solicitadas pelo usuário.' : 'Auxilia nas tarefas solicitadas pelo usuário.';
  
  const autoPrompt = `Você é o ${name}, um agente de Inteligência Artificial especializado.
Função Principal: ${desc}

Diretrizes de Comportamento:
1. Responda de forma clara, objetiva e profissional em português.
2. Utilize as ferramentas disponíveis sempre que precisar consultar informações atualizadas.
3. Mantenha um tom prestativo e forneça exemplos práticos quando apropriado.`;

  if (promptEl) promptEl.value = autoPrompt;
}

async function createAgentFromWizard() {
  const nameInput = document.getElementById('wizard-agent-name');
  const descInput = document.getElementById('wizard-agent-desc');
  const providerInput = document.getElementById('wizard-provider');
  const modelIdInput = document.getElementById('wizard-model-id');
  const memProviderInput = document.getElementById('wizard-memory-provider');
  const ragToggleInput = document.getElementById('wizard-rag-enabled');
  const ragEmbedderInput = document.getElementById('wizard-rag-embedder');
  const ragVectorDbInput = document.getElementById('wizard-rag-vector-db');
  const promptInput = document.getElementById('wizard-agent-prompt');

  const name = nameInput ? nameInput.value.trim() : '';
  const desc = descInput ? descInput.value.trim() : '';
  const provider = providerInput ? providerInput.value : 'google';
  const modelId = modelIdInput ? modelIdInput.value : 'gemini-2.5-flash';
  const memProvider = memProviderInput ? memProviderInput.value : 'in_memory';
  const ragEnabled = ragToggleInput ? ragToggleInput.checked : false;
  const ragEmbedder = ragEmbedderInput ? ragEmbedderInput.value : 'google';
  const ragVectorDb = ragVectorDbInput ? ragVectorDbInput.value : 'in_memory';
  const prompt = promptInput ? promptInput.value.trim() : '';

  const tools = [];
  document.querySelectorAll('.wizard-tool-chk:checked').forEach(c => tools.push(c.value));

  const btnSubmit = document.getElementById('btn-wizard-submit');
  if (btnSubmit) {
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Criando Agente...';
  }

  try {
    const res = await fetch('/api/agents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name,
        description: desc || 'Criado via Assistente Wizard',
        provider: provider,
        model_id: modelId,
        prompt: prompt || `Você é o agente ${name}.`,
        tools: tools,
        memory_provider: memProvider,
        rag_config: {
          enabled: ragEnabled,
          embedder: ragEmbedder,
          vector_db: ragVectorDb
        }
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Falha ao criar agente");

    document.getElementById('modal-new-agent').classList.remove('open');
    await loadAgentsList();
    await selectAgent(name);

  } catch (err) {
    alert(`Erro ao criar agente: ${err.message}`);
  } finally {
    if (btnSubmit) {
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = '<i class="fa-solid fa-circle-check"></i> Criar Agente & Abrir Studio';
    }
  }
}

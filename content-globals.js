console.log('CMCE BOOSTER - Content script carregado');

// ============================================
// VARIÁVEIS GLOBAIS
// ============================================
// Busca CNS/CPF
let botoesInjetados = false;

// Monitor de elementos
let notificacaoAtual = null;
let timeoutVerificacao = null;
let fechadaManualmente = false;
let mensagemAtual = null;

// Remoção de carregamento
let removerAtivo = false;

// Controle de verificação de histórico
let processandoHistorico = false;
let ultimoItemVerificado = null;
let notificacaoPersistente = false;
let dadosHistoricoBrutos = [];
let ultimoHistoricoTimestamp = 0;

// Controle de Bloqueios (Vila Uruçuba / Cidade / Duplicidade)
let isPacienteVilaUrucuba = false;
let isPacienteCidadeInvalida = false;
let isDuplicidade = false;

// Controle de Pesquisa
window.cidadaosIncompletos = new Set();

// Controle de bloqueio CID → Hipótese/Informação
let cidPrincipalPreenchido = false;
let observerCidAtivo = false;
let codigoCidAtual = '';       // Código CID atualmente confirmado (ex: "A123")
let descricaoCidAtual = '';    // Descrição inserida nos campos (para find/replace)

// Pré Diagnósticos
let prediagnosticosGlobais = [];

// Controle de funcionalidades ativas (todas ativas por padrão)
const FUNCIONALIDADES_PADRAO = {
  botoesSisreg: true,
  monitorRegras: true,
  validacaoDuplicidade: true,
  copiarDadosFaltou: true,
  bloqueioCid: true,
  bloqueioEndereco: true,
  destaqueIncompletos: true,
  destaqueVagas: true,
  botaoContinuar: true,
  preDiagnosticos: true,
  espelhamentoCampos: true,
  autocompleteMedicos: true,
  atalhoSalvar: true,
  customizacaoVisual: true,
  moverBotaoLimpar: true
};

let funcionalidadesAtivas = { ...FUNCIONALIDADES_PADRAO };

function isFuncionalidadeAtiva(chave) {
  return funcionalidadesAtivas[chave] !== false;
}

function aplicarEstadoFuncionalidades() {
  if (typeof removerTelaDeCarregamento === 'function') removerTelaDeCarregamento();
  if (typeof verificarFormulario === 'function') verificarFormulario();
  if (typeof atualizarHeaderSistema === 'function') atualizarHeaderSistema();
  if (typeof substituirFotoCidadao === 'function') substituirFotoCidadao();
  if (typeof destacarCidadaosIncompletos === 'function') destacarCidadaosIncompletos();
  if (typeof verificarTelaDestaqueVagas === 'function') verificarTelaDestaqueVagas();
  if (typeof adicionarBotaoContinuar === 'function') adicionarBotaoContinuar();
  if (typeof reposicionarBotaoLimpar === 'function') reposicionarBotaoLimpar();
  if (typeof verificarPreDiagnosticos === 'function') verificarPreDiagnosticos();

  if (!isFuncionalidadeAtiva('bloqueioCid')) {
    if (typeof desbloquearCamposHipoteseInfo === 'function') desbloquearCamposHipoteseInfo();
  } else if (typeof inicializarBloqueioCid === 'function') {
    inicializarBloqueioCid();
    if (typeof verificarCidPrincipalPreenchido === 'function') verificarCidPrincipalPreenchido();
  }

  if (!isFuncionalidadeAtiva('bloqueioEndereco')) {
    if (typeof desbloquearCamposGlobais === 'function') desbloquearCamposGlobais();
  } else if (typeof verificarBloqueios === 'function') {
    verificarBloqueios(false);
  }

  if (!isFuncionalidadeAtiva('validacaoDuplicidade')) {
    isDuplicidade = false;
  }

  if (!isFuncionalidadeAtiva('copiarDadosFaltou') && typeof removerNotificacaoFaltou === 'function') {
    removerNotificacaoFaltou();
  }

  if (!isFuncionalidadeAtiva('autocompleteMedicos') && window.medicoAutocomplete) {
    window.medicoAutocomplete.hideSuggestions();
  }

  if (typeof verificarTodos === 'function') {
    verificarTodos();
  }
}

// Posições salvas independentes para cada popup
const CHAVE_POSICOES_POPUPS_STORAGE = 'posicoesPopups';
const CHAVE_POSICOES_POPUPS_CACHE = 'cmcePosicoesPopupsCache';

function carregarCachePosicoesPopups() {
  try {
    const bruto = localStorage.getItem(CHAVE_POSICOES_POPUPS_CACHE);
    if (!bruto) return {};
    const parsed = JSON.parse(bruto);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    return {};
  }
}

function sincronizarCachePosicoesPopups(posicoes) {
  try {
    localStorage.setItem(CHAVE_POSICOES_POPUPS_CACHE, JSON.stringify(posicoes || {}));
  } catch (e) {
    // Ignora falhas de localStorage (ex: quota ou modo restrito)
  }
}

let posicoesPopupsGlobais = carregarCachePosicoesPopups();

function obterPosicaoPopup(chave) {
  const pos = posicoesPopupsGlobais && posicoesPopupsGlobais[chave];
  if (!pos || typeof pos.left !== 'number' || typeof pos.top !== 'number') return null;
  if (!Number.isFinite(pos.left) || !Number.isFinite(pos.top)) return null;
  return { left: pos.left, top: pos.top };
}

function salvarPosicaoPopup(chave, left, top) {
  if (!chave || !Number.isFinite(left) || !Number.isFinite(top)) return;
  posicoesPopupsGlobais = {
    ...posicoesPopupsGlobais,
    [chave]: { left: Math.round(left), top: Math.round(top) }
  };
  sincronizarCachePosicoesPopups(posicoesPopupsGlobais);
  try {
    if (chrome && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ [CHAVE_POSICOES_POPUPS_STORAGE]: posicoesPopupsGlobais });
    }
  } catch (e) {
    console.warn('CMCE BOOSTER - Não foi possível salvar posição do popup:', e);
  }
}

function limitarPosicaoNaViewport(el, left, top) {
  const rect = el.getBoundingClientRect();
  const largura = rect.width || el.offsetWidth || 0;
  const altura = rect.height || el.offsetHeight || 0;
  const maxLeft = Math.max(0, window.innerWidth - largura);
  const maxTop = Math.max(0, window.innerHeight - altura);
  return {
    left: Math.round(Math.min(Math.max(0, left), maxLeft)),
    top: Math.round(Math.min(Math.max(0, top), maxTop))
  };
}

function aplicarPosicaoPopup(el, chave) {
  const pos = obterPosicaoPopup(chave);
  if (!el || !pos || el.classList.contains('cmce-arrastando')) return false;
  el.classList.add('cmce-posicao-personalizada');
  el.style.right = 'auto';
  el.style.bottom = 'auto';
  if (
    el.classList.contains('cmce-prediag-modal') ||
    el.classList.contains('monitor-notificacao') ||
    el.classList.contains('cmce-faltou-notificacao')
  ) {
    el.style.transform = 'none';
  }
  const limitada = limitarPosicaoNaViewport(el, pos.left, pos.top);
  el.style.left = `${limitada.left}px`;
  el.style.top = `${limitada.top}px`;
  return true;
}

function reaplicarPosicoesPopups() {
  document.querySelectorAll('[data-cmce-popup-key]').forEach((el) => {
    if (el.classList.contains('cmce-arrastando')) return;
    aplicarPosicaoPopup(el, el.dataset.cmcePopupKey);
  });
}

function criarBotaoArrastarPopup() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cmce-card-arrastar';
  btn.title = 'Arrastar popup';
  btn.draggable = false;
  btn.setAttribute('aria-label', 'Arrastar popup');

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  const caminhos = [
    'M5 9l-3 3 3 3',
    'M9 5l3-3 3 3',
    'M15 19l-3 3-3-3',
    'M19 9l3 3-3 3',
    'M2 12h20',
    'M12 2v20'
  ];
  caminhos.forEach((d) => {
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  });

  btn.appendChild(svg);
  return btn;
}

function anexarBotaoArrastarNoHeader(headerEl, btnArrastar) {
  if (!headerEl) return null;
  const existente = headerEl.querySelector('.cmce-card-arrastar');
  if (existente) return existente;

  const btnFechar = headerEl.querySelector('.cmce-card-fechar, .cmce-faltou-fechar, .monitor-botao-fechar');
  if (btnFechar) {
    if (btnFechar.parentElement && btnFechar.parentElement.classList.contains('cmce-card-header-acoes')) {
      btnFechar.parentElement.insertBefore(btnArrastar, btnFechar);
    } else {
      const acoes = document.createElement('div');
      acoes.className = 'cmce-card-header-acoes';
      headerEl.insertBefore(acoes, btnFechar);
      acoes.appendChild(btnArrastar);
      acoes.appendChild(btnFechar);
    }
  } else {
    headerEl.appendChild(btnArrastar);
  }
  return btnArrastar;
}

function habilitarArrastoPopup(popupEl, headerEl, chavePopup) {
  if (!popupEl || !headerEl || !chavePopup) return;

  popupEl.dataset.cmcePopupKey = chavePopup;
  const btnArrastar = anexarBotaoArrastarNoHeader(headerEl, criarBotaoArrastarPopup());
  if (!btnArrastar) return;

  aplicarPosicaoPopup(popupEl, chavePopup);
  if (popupEl.offsetWidth === 0) {
    requestAnimationFrame(() => aplicarPosicaoPopup(popupEl, chavePopup));
  }

  if (btnArrastar.dataset.cmceDragBound === 'true') return;
  btnArrastar.dataset.cmceDragBound = 'true';

  btnArrastar.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  btnArrastar.addEventListener('dragstart', (e) => {
    e.preventDefault();
  });

  btnArrastar.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const pointerId = e.pointerId;
    if (typeof btnArrastar.setPointerCapture === 'function' && pointerId !== undefined) {
      try {
        btnArrastar.setPointerCapture(pointerId);
      } catch (_) {}
    }

    const rect = popupEl.getBoundingClientRect();
    let currentLeft = rect.left;
    let currentTop = rect.top;
    const startX = e.clientX;
    const startY = e.clientY;
    const startLeft = currentLeft;
    const startTop = currentTop;

    popupEl.classList.add('cmce-posicao-personalizada', 'cmce-arrastando');
    popupEl.style.right = 'auto';
    popupEl.style.bottom = 'auto';
    popupEl.style.transform = 'none';
    popupEl.style.left = `${Math.round(currentLeft)}px`;
    popupEl.style.top = `${Math.round(currentTop)}px`;

    const onPointerMove = (moveEvent) => {
      const limitada = limitarPosicaoNaViewport(
        popupEl,
        startLeft + (moveEvent.clientX - startX),
        startTop + (moveEvent.clientY - startY)
      );
      currentLeft = limitada.left;
      currentTop = limitada.top;
      popupEl.style.left = `${currentLeft}px`;
      popupEl.style.top = `${currentTop}px`;
    };

    const finalizarArrasto = () => {
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', finalizarArrasto, true);
      window.removeEventListener('pointercancel', finalizarArrasto, true);
      if (typeof btnArrastar.releasePointerCapture === 'function' && pointerId !== undefined) {
        try {
          if (btnArrastar.hasPointerCapture && btnArrastar.hasPointerCapture(pointerId)) {
            btnArrastar.releasePointerCapture(pointerId);
          }
        } catch (_) {}
      }
      popupEl.style.left = `${Math.round(currentLeft)}px`;
      popupEl.style.top = `${Math.round(currentTop)}px`;
      popupEl.classList.remove('cmce-arrastando');
      salvarPosicaoPopup(chavePopup, currentLeft, currentTop);
    };

    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', finalizarArrasto, true);
    window.addEventListener('pointercancel', finalizarArrasto, true);
  });
}

let resizePopupsRaf = false;
window.addEventListener('resize', () => {
  if (resizePopupsRaf) return;
  resizePopupsRaf = true;
  requestAnimationFrame(() => {
    resizePopupsRaf = false;
    reaplicarPosicoesPopups();
  });
});

chrome.storage.local.get(['prediagnosticosCustomizados', 'funcionalidadesAtivas', 'removerAtivo', CHAVE_POSICOES_POPUPS_STORAGE], (data) => {
  prediagnosticosGlobais = data.prediagnosticosCustomizados || [];
  if (data.funcionalidadesAtivas) {
    funcionalidadesAtivas = { ...FUNCIONALIDADES_PADRAO, ...data.funcionalidadesAtivas };
  }
  if (data.removerAtivo !== undefined) {
    removerAtivo = data.removerAtivo;
  }
  if (data[CHAVE_POSICOES_POPUPS_STORAGE] && typeof data[CHAVE_POSICOES_POPUPS_STORAGE] === 'object') {
    posicoesPopupsGlobais = data[CHAVE_POSICOES_POPUPS_STORAGE];
    sincronizarCachePosicoesPopups(posicoesPopupsGlobais);
    reaplicarPosicoesPopups();
  }
  aplicarEstadoFuncionalidades();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;

  if (changes.prediagnosticosCustomizados) {
    prediagnosticosGlobais = changes.prediagnosticosCustomizados.newValue || [];
  }
  if (changes.removerAtivo) {
    removerAtivo = changes.removerAtivo.newValue !== false;
    if (typeof removerTelaDeCarregamento === 'function') removerTelaDeCarregamento();
  }
  if (changes.funcionalidadesAtivas) {
    funcionalidadesAtivas = {
      ...FUNCIONALIDADES_PADRAO,
      ...(changes.funcionalidadesAtivas.newValue || {})
    };
    aplicarEstadoFuncionalidades();
  }
  if (changes[CHAVE_POSICOES_POPUPS_STORAGE]) {
    const novasPosicoes = changes[CHAVE_POSICOES_POPUPS_STORAGE].newValue;
    posicoesPopupsGlobais = novasPosicoes && typeof novasPosicoes === 'object' ? novasPosicoes : {};
    sincronizarCachePosicoesPopups(posicoesPopupsGlobais);
    reaplicarPosicoesPopups();
  }
});

// Injeta o interceptor de rede para capturar JSONs do sistema
function injetarInterceptor() {
  try {
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('interceptor.js');
    (document.head || document.documentElement).appendChild(script);
    script.onload = () => script.remove();
  } catch (e) {
    console.error('CMCE BOOSTER - Erro ao injetar interceptor:', e);
  }
}

// Escuta os dados do histórico vindos do interceptor (interceptor.js -> window -> content.js)
window.addEventListener('CMCE_HISTORY_DATA', (event) => {
  dadosHistoricoBrutos = event.detail;
  ultimoHistoricoTimestamp = Date.now();
  console.log('CMCE BOOSTER - Dados brutos do histórico capturados:', Array.isArray(dadosHistoricoBrutos) ? dadosHistoricoBrutos.length : 0, 'itens');
});

window.addEventListener('CMCE_CIDADAO_DATA', (event) => {
  isDuplicidade = false;
  ultimoItemVerificado = null;
  if (typeof removerNotificacaoFaltou === 'function') {
    removerNotificacaoFaltou();
  }
  const dados = event.detail;
  
  if (dados && dados.logradouro && dados.logradouro.toUpperCase().includes('VILA URUÇUBA')) {
    isPacienteVilaUrucuba = true;
  } else {
    isPacienteVilaUrucuba = false;
  }

  let cidade = '';
  if (dados && dados.municipio && dados.municipio.descricaoMunicipio) {
    cidade = dados.municipio.descricaoMunicipio.toUpperCase();
  } else if (dados && dados.cidade) {
    cidade = dados.cidade.toUpperCase();
  }
  
  if (cidade && !cidade.includes('LIMOEIRO')) {
    isPacienteCidadeInvalida = true;
  } else {
    isPacienteCidadeInvalida = false;
  }

  verificarBloqueios(true);
});

window.addEventListener('CMCE_PESQUISA_CIDADAO', (event) => {
  const data = event.detail;
  if (data && data.content && Array.isArray(data.content)) {
    window.cidadaosIncompletos.clear();
    data.content.forEach(c => {
      let isInc = false;
      
      // Regras de incompletude garantidas pelo payload
      if (!c.cpf) isInc = true;
      if (!c.cartaoSus) isInc = true;
      if (!c.tipoLogradouro) isInc = true;
      if (c.logradouro && c.logradouro.toUpperCase().includes('VILA URUÇUBA')) isInc = true;
      if (c.municipio && c.municipio.descricaoMunicipio && !c.municipio.descricaoMunicipio.toUpperCase().includes('LIMOEIRO')) isInc = true;
      
      // Regras dinâmicas (se os campos existirem no JSON)
      if ('raca' in c && !c.raca) isInc = true;
      if ('racaCor' in c && !c.racaCor) isInc = true;
      if ('naturalidade' in c && !c.naturalidade) isInc = true;
      if ('telefoneCelular' in c && !c.telefoneCelular) isInc = true;
      if ('celular' in c && !c.celular) isInc = true;
      
      if (isInc) {
        window.cidadaosIncompletos.add(String(c.id));
      }
    });
  }
});

// Inicializa a injeção
injetarInterceptor();

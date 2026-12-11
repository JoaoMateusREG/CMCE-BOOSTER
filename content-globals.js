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

chrome.storage.local.get(['prediagnosticosCustomizados', 'funcionalidadesAtivas', 'removerAtivo'], (data) => {
  prediagnosticosGlobais = data.prediagnosticosCustomizados || [];
  if (data.funcionalidadesAtivas) {
    funcionalidadesAtivas = { ...FUNCIONALIDADES_PADRAO, ...data.funcionalidadesAtivas };
  }
  if (data.removerAtivo !== undefined) {
    removerAtivo = data.removerAtivo;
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

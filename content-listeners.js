// ============================================
// LISTENERS DE MENSAGENS
// ============================================
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // Busca CNS/CPF
  if (request.action === 'preencherDados') {
    preencherDadosNoFormulario(request.dados);
  } else if (request.action === 'inserirCNS') {
    const cnsInput = typeof encontrarInputPorSeletores === 'function'
      ? encontrarInputPorSeletores(SELETORES_CNS)
      : document.querySelector('p-inputmask[controllabel="CNS"] input');
    if (cnsInput) {
      preencherInputAngular(cnsInput, request.valor);
    }
  } else if (request.action === 'inserirCPF') {
    const cpfInput = typeof encontrarInputPorSeletores === 'function'
      ? encontrarInputPorSeletores(SELETORES_CPF)
      : document.querySelector('p-inputmask[controllabel="CPF"] input');
    if (cpfInput) {
      preencherInputAngular(cpfInput, request.valor);
    }
  }
  
  // Remoção de carregamento
  if (request.ativo !== undefined) {
    removerAtivo = request.ativo;
    console.log('Remoção automática ' + (removerAtivo ? 'ativada' : 'desativada'));
  }
  
  // Adicionar médico
  if (request.action === 'adicionarMedico') {
    const { nome, crm, especialidade } = request.dados;
    
    if (window.medicoAutocomplete) {
      window.medicoAutocomplete.adicionarMedicoRapido(nome, crm, especialidade || '');
    }
  }

  // Adicionar regra personalizada
  if (request.action === 'adicionarRegra') {
    if (typeof adicionarRegra === 'function') {
      adicionarRegra(request.dados);
    }
  }
});

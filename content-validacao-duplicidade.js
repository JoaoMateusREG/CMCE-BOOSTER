// ============================================
// FUNCIONALIDADE 4: VALIDAÇÃO DE DUPLICIDADE E CÓPIA DE FALTOU (CÓD. 10)
// ============================================

function extrairArrayHistorico(dados) {
  if (Array.isArray(dados)) return dados;
  if (dados && Array.isArray(dados.content)) return dados.content;
  return [];
}

function formatarDataIsoParaBr(dataIso) {
  if (!dataIso || typeof dataIso !== 'string') return '';
  const parteData = dataIso.split('T')[0];
  const partes = parteData.split('-');
  if (partes.length !== 3) return '';
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function verificarHistoricoAutomatico() {
  const duplicidadeAtiva = typeof isFuncionalidadeAtiva !== 'function' || isFuncionalidadeAtiva('validacaoDuplicidade');
  const copiarFaltouAtivo = typeof isFuncionalidadeAtiva !== 'function' || isFuncionalidadeAtiva('copiarDadosFaltou');
  if (!duplicidadeAtiva && !copiarFaltouAtivo) {
    return;
  }

  const inputItem = document.querySelector('mvcommons-autocomplete[formcontrolname="itemAgendamento"] input');
  
  if (!inputItem || inputItem.dataset.boosterValidated) return;

  inputItem.dataset.boosterValidated = 'true';
  console.log('CMCE BOOSTER - Monitorando campo de item de agendamento');

  // Monitora quando um item é selecionado ou alterado
  const handler = () => {
    const dupAtiva = typeof isFuncionalidadeAtiva !== 'function' || isFuncionalidadeAtiva('validacaoDuplicidade');
    const faltouAtivo = typeof isFuncionalidadeAtiva !== 'function' || isFuncionalidadeAtiva('copiarDadosFaltou');
    if (!dupAtiva && !faltouAtivo) {
      return;
    }

    const itemSelecionado = inputItem.value.trim().toUpperCase();
    
    if (itemSelecionado.length < 3) {
      ultimoItemVerificado = null;
      removerNotificacaoFaltou();
      return;
    }

    if (itemSelecionado === ultimoItemVerificado) return;
    
    ultimoItemVerificado = itemSelecionado;
    removerNotificacaoFaltou();
    executarBuscaEValidacao(itemSelecionado);
  };

  inputItem.addEventListener('change', handler);
  inputItem.addEventListener('blur', handler);
}

function executarBuscaEValidacao(itemAlvo) {
  const btnPesquisar = document.querySelector('app-historico-solicitacao button[title="Pesquisar"]');
  if (!btnPesquisar) {
    console.log('Botão de pesquisar histórico não encontrado');
    return;
  }

  const timestampAntes = typeof ultimoHistoricoTimestamp === 'number' ? ultimoHistoricoTimestamp : 0;
  console.log('CMCE BOOSTER - Iniciando busca de histórico para:', itemAlvo);
  btnPesquisar.click();

  // Aguarda a tabela e os dados do interceptor atualizarem
  let tentativas = 0;
  const maxTentativas = 10; // 5 segundos (500ms * 10)
  
  const intervalo = setInterval(() => {
    tentativas++;
    const rows = document.querySelectorAll('app-historico-solicitacao p-table .ui-table-tbody tr:not(.empty-row)');
    const historicoAtualizado = typeof ultimoHistoricoTimestamp === 'number' && ultimoHistoricoTimestamp > timestampAntes;
    
    const prontoComDadosNovos = historicoAtualizado && (rows.length > 0 || tentativas >= 2);
    const prontoFallbackDom = rows.length > 0 && tentativas >= 4;

    if (prontoComDadosNovos || prontoFallbackDom || tentativas >= maxTentativas) {
      clearInterval(intervalo);
      validarDuplicidade(itemAlvo, Array.from(rows));
    }
  }, 500);
}

function encontrarSolicitacaoFaltou(itemAlvo, rows) {
  const historico = extrairArrayHistorico(dadosHistoricoBrutos);

  const faltouJson = historico
    .filter(d => {
      const desc = String(d.descricaoItemAgendamento || '').trim().toUpperCase();
      const situacaoBruta = d.situacao ?? d.tipoSituacao;
      const sit = (situacaoBruta !== undefined && situacaoBruta !== null && situacaoBruta !== '') ? Number(situacaoBruta) : NaN;
      const descSit = String(d.descricaoSituacao || '').trim().toUpperCase();
      return desc === itemAlvo && (sit === 10 || descSit.includes('FALTOU'));
    })
    .sort((a, b) => {
      const da = String(a.dataSolicitacao || '');
      const db = String(b.dataSolicitacao || '');
      if (db !== da) return db.localeCompare(da);
      return Number(b.idSolicitacaoProcedimento || b.id || 0) - Number(a.idSolicitacaoProcedimento || a.id || 0);
    });

  if (faltouJson.length > 0) {
    const escolhido = faltouJson[0];
    const id = escolhido.idSolicitacaoProcedimento || escolhido.id;
    if (id) {
      return {
        id: String(id),
        item: itemAlvo,
        data: formatarDataIsoParaBr(escolhido.dataSolicitacao)
      };
    }
  }

  for (const row of rows) {
    const colunas = row.querySelectorAll('td');
    if (colunas.length < 3) continue;

    const dataHistorico = colunas[0].textContent.trim();
    const itemHistorico = colunas[1].textContent.trim().toUpperCase();
    const statusHistorico = colunas[2].textContent.trim().toUpperCase();

    if (itemHistorico === itemAlvo && statusHistorico.includes('FALTOU')) {
      const match = historico.find(d => {
        const desc = String(d.descricaoItemAgendamento || '').trim().toUpperCase();
        return desc === itemHistorico && formatarDataIsoParaBr(d.dataSolicitacao) === dataHistorico;
      });
      const id = match ? (match.idSolicitacaoProcedimento || match.id) : null;
      if (id) {
        return {
          id: String(id),
          item: itemHistorico,
          data: dataHistorico
        };
      }
    }
  }

  return null;
}

function buscarDetalhesSolicitacaoRegulador(solicitacaoId) {
  return new Promise((resolve, reject) => {
    const requestId = `faltou-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    let finalizado = false;

    const timeout = setTimeout(() => {
      if (finalizado) return;
      finalizado = true;
      window.removeEventListener('CMCE_SOLICITACAO_FALTOU_RESPONSE', onResponse);
      reject(new Error('Tempo esgotado ao buscar detalhes da solicitação'));
    }, 10000);

    function onResponse(event) {
      const detail = event.detail || {};
      if (detail.requestId !== requestId) return;

      finalizado = true;
      clearTimeout(timeout);
      window.removeEventListener('CMCE_SOLICITACAO_FALTOU_RESPONSE', onResponse);

      if (detail.ok && detail.data) {
        resolve(detail.data);
      } else {
        reject(new Error(detail.error || `Erro HTTP ${detail.status || 'desconhecido'}`));
      }
    }

    window.addEventListener('CMCE_SOLICITACAO_FALTOU_RESPONSE', onResponse);
    window.dispatchEvent(new CustomEvent('CMCE_FETCH_SOLICITACAO_FALTOU', {
      detail: { requestId, solicitacaoId }
    }));
  });
}

function calcularTopoNotificacaoFaltou() {
  const monitorTemPosicaoCustom = typeof obterPosicaoPopup === 'function' && Boolean(obterPosicaoPopup('monitorNotificacao'));
  if (!monitorTemPosicaoCustom) {
    const notifMonitor = document.querySelector('.monitor-notificacao');
    if (notifMonitor && document.body.contains(notifMonitor)) {
      const rect = notifMonitor.getBoundingClientRect();
      if (rect.height > 0) {
        return `${Math.round(rect.bottom + 12)}px`;
      }
    }
  }
  return '20px';
}

function reposicionarNotificacaoFaltou() {
  const topo = calcularTopoNotificacaoFaltou();
  const card = document.getElementById('cmce-faltou-notificacao');
  const faltouTemPosicaoCustom = typeof obterPosicaoPopup === 'function' && Boolean(obterPosicaoPopup('faltouNotificacao'));
  if (card && !faltouTemPosicaoCustom) {
    card.style.top = topo;
  }
  const toast = document.getElementById('cmce-faltou-toast');
  if (toast) {
    toast.style.top = topo;
  }
}

function removerNotificacaoFaltou() {
  const existente = document.getElementById('cmce-faltou-notificacao');
  if (existente) {
    existente.remove();
  }
}

function exibirToastFaltouCopiado(solicitacaoId) {
  const anterior = document.getElementById('cmce-faltou-toast');
  if (anterior) anterior.remove();

  const toast = document.createElement('div');
  toast.id = 'cmce-faltou-toast';
  toast.className = 'cmce-faltou-toast';
  toast.style.top = calcularTopoNotificacaoFaltou();
  toast.textContent = `✓ CID e Hipótese copiados da solicitação: ${solicitacaoId}`;
  document.body.appendChild(toast);

  setTimeout(() => toast.classList.add('mostrar'), 10);
  setTimeout(() => {
    toast.classList.remove('mostrar');
    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 300);
  }, 3200);
}

function preencherTextareaAngular(textarea, valor) {
  if (!textarea) return;
  const nativeTextAreaValueSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  textarea.focus();
  nativeTextAreaValueSetter.call(textarea, valor);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  textarea.dispatchEvent(new Event('change', { bubbles: true }));
}

function preencherCodigoCidFormulario(codigoCid) {
  const cidInput = document.querySelector('p-inputmask[formcontrolname="codigoCidPrincipal"] input') ||
                   document.querySelector('p-inputmask[controllabel="CID principal"] input');
  if (!cidInput || !codigoCid) return false;

  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  cidInput.focus();
  nativeInputValueSetter.call(cidInput, codigoCid);
  cidInput.dispatchEvent(new Event('input', { bubbles: true }));
  cidInput.dispatchEvent(new Event('change', { bubbles: true }));
  cidInput.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Tab', code: 'Tab', keyCode: 9 }));
  cidInput.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Tab', code: 'Tab', keyCode: 9 }));
  cidInput.blur();
  cidInput.dispatchEvent(new Event('blur', { bubbles: true }));
  return true;
}

function aplicarDadosSolicitacaoFaltou(dadosCopia) {
  const { solicitacaoId, codigoCid, hipotese, observacao } = dadosCopia;

  if (codigoCid) {
    if (typeof prepararCidCopiadoSemAutoDescricao === 'function') {
      prepararCidCopiadoSemAutoDescricao(codigoCid);
    }
    preencherCodigoCidFormulario(codigoCid);
  } else if (typeof desbloquearCamposHipoteseInfo === 'function') {
    desbloquearCamposHipoteseInfo();
  }

  const textareaHipotese = document.querySelector('textarea[controllabel="Hipótese Diagnóstica"]');
  if (textareaHipotese && hipotese) {
    preencherTextareaAngular(textareaHipotese, hipotese);
  }

  // Preenche Informação Complementar depois da Hipótese para não ser sobrescrita pelo espelhamento
  const textareaInfo = document.querySelector('textarea[controllabel="Informação Complementar"]');
  if (textareaInfo) {
    const espelhamentoAtivo = typeof isFuncionalidadeAtiva !== 'function' || isFuncionalidadeAtiva('espelhamentoCampos');
    const textoInfo = observacao || (espelhamentoAtivo ? hipotese : '');
    if (textoInfo) {
      preencherTextareaAngular(textareaInfo, textoInfo);
    }
  }

  if (codigoCid && typeof sincronizarDescricaoCidCopiado === 'function') {
    setTimeout(() => {
      sincronizarDescricaoCidCopiado(hipotese);
    }, 1200);
  }

  removerNotificacaoFaltou();
  exibirToastFaltouCopiado(solicitacaoId);
}

function exibirNotificacaoFaltou(dadosCopia) {
  removerNotificacaoFaltou();

  const card = document.createElement('div');
  card.id = 'cmce-faltou-notificacao';
  card.className = 'cmce-faltou-notificacao';
  card.style.top = calcularTopoNotificacaoFaltou();

  const header = document.createElement('div');
  header.className = 'cmce-faltou-header';

  const tituloWrap = document.createElement('div');
  tituloWrap.className = 'cmce-faltou-titulo-wrap';

  const badge = document.createElement('span');
  badge.className = 'cmce-faltou-badge';
  badge.textContent = 'FALTOU';

  const titulo = document.createElement('strong');
  titulo.textContent = `Solicitação: ${dadosCopia.solicitacaoId}${dadosCopia.data ? ` em ${dadosCopia.data}` : ''}`;

  tituloWrap.appendChild(badge);
  tituloWrap.appendChild(titulo);

  const btnFechar = document.createElement('button');
  btnFechar.type = 'button';
  btnFechar.className = 'cmce-faltou-fechar';
  btnFechar.textContent = '×';
  btnFechar.title = 'Fechar';
  btnFechar.addEventListener('click', () => removerNotificacaoFaltou());

  header.appendChild(tituloWrap);
  header.appendChild(btnFechar);

  const body = document.createElement('div');
  body.className = 'cmce-faltou-body';

  const subtitulo = document.createElement('p');
  subtitulo.className = 'cmce-faltou-subtitulo';
  subtitulo.textContent = 'Deseja recadastrar com o CID e a Hipótese Diagnóstica desta solicitação?';
  body.appendChild(subtitulo);

  const infoCid = document.createElement('div');
  infoCid.className = 'cmce-faltou-campo';
  const labelCid = document.createElement('span');
  labelCid.className = 'cmce-faltou-label';
  labelCid.textContent = 'CID Principal: ';
  const valorCid = document.createElement('span');
  valorCid.textContent = dadosCopia.codigoCid
    ? (dadosCopia.descricaoCid ? `${dadosCopia.codigoCid} - ${dadosCopia.descricaoCid}` : dadosCopia.codigoCid)
    : 'Não informado';
  infoCid.appendChild(labelCid);
  infoCid.appendChild(valorCid);
  body.appendChild(infoCid);

  if (dadosCopia.hipotese) {
    const infoHip = document.createElement('div');
    infoHip.className = 'cmce-faltou-campo';
    const labelHip = document.createElement('div');
    labelHip.className = 'cmce-faltou-label';
    labelHip.textContent = 'Hipótese Diagnóstica:';
    const valorHip = document.createElement('div');
    valorHip.className = 'cmce-faltou-preview';
    valorHip.textContent = dadosCopia.hipotese;
    infoHip.appendChild(labelHip);
    infoHip.appendChild(valorHip);
    body.appendChild(infoHip);
  }

  if (dadosCopia.observacao && dadosCopia.observacao !== dadosCopia.hipotese) {
    const infoObs = document.createElement('div');
    infoObs.className = 'cmce-faltou-campo';
    const labelObs = document.createElement('div');
    labelObs.className = 'cmce-faltou-label';
    labelObs.textContent = 'Informação Complementar:';
    const valorObs = document.createElement('div');
    valorObs.className = 'cmce-faltou-preview';
    valorObs.textContent = dadosCopia.observacao;
    infoObs.appendChild(labelObs);
    infoObs.appendChild(valorObs);
    body.appendChild(infoObs);
  }

  const actions = document.createElement('div');
  actions.className = 'cmce-faltou-acoes';

  const btnCopiar = document.createElement('button');
  btnCopiar.type = 'button';
  btnCopiar.className = 'cmce-faltou-btn-copiar';
  btnCopiar.textContent = 'Recadastrar';
  btnCopiar.addEventListener('click', () => aplicarDadosSolicitacaoFaltou(dadosCopia));

  const btnIgnorar = document.createElement('button');
  btnIgnorar.type = 'button';
  btnIgnorar.className = 'cmce-faltou-btn-ignorar';
  btnIgnorar.textContent = 'Ignorar';
  btnIgnorar.addEventListener('click', () => removerNotificacaoFaltou());

  actions.appendChild(btnCopiar);
  actions.appendChild(btnIgnorar);

  card.appendChild(header);
  card.appendChild(body);
  card.appendChild(actions);

  document.body.appendChild(card);
  if (typeof habilitarArrastoPopup === 'function') {
    habilitarArrastoPopup(card, header, 'faltouNotificacao');
  }
  setTimeout(() => card.classList.add('mostrar'), 10);
}

async function processarSolicitacaoFaltou(solicitacaoFaltou, itemAlvo) {
  try {
    console.log('CMCE BOOSTER - Solicitação FALTOU encontrada, buscando detalhes:', solicitacaoFaltou.id);
    const detalhes = await buscarDetalhesSolicitacaoRegulador(solicitacaoFaltou.id);

    if (typeof isFuncionalidadeAtiva === 'function' && !isFuncionalidadeAtiva('copiarDadosFaltou')) {
      return;
    }

    const inputItem = document.querySelector('mvcommons-autocomplete[formcontrolname="itemAgendamento"] input');
    const itemAtual = inputItem ? inputItem.value.trim().toUpperCase() : '';
    if (!inputItem || itemAtual !== itemAlvo) {
      return;
    }

    const situacaoBruta = detalhes.tipoSituacao ?? detalhes.dto?.situacao;
    if (situacaoBruta !== undefined && situacaoBruta !== null && situacaoBruta !== '' && Number(situacaoBruta) !== 10) {
      return;
    }

    const cidPrincipal = detalhes.cidPrincipal || {};
    const codigoCid = String(cidPrincipal.codigoCid || '').trim();
    const descricaoCid = String(cidPrincipal.descricaoCid || '').trim();
    const hipotese = String(detalhes.descricaoHipoteseDiagnostica ?? detalhes.dto?.descricaoHipoteseDiagnostica ?? '').trim();
    const observacao = String(detalhes.descricaoObservacao ?? detalhes.dto?.descricaoObservacao ?? '').trim();

    if (!codigoCid && !hipotese && !observacao) {
      console.log('CMCE BOOSTER - Solicitação FALTOU sem CID ou Hipótese para copiar.');
      return;
    }

    exibirNotificacaoFaltou({
      solicitacaoId: String(detalhes.id || solicitacaoFaltou.id),
      data: solicitacaoFaltou.data || formatarDataIsoParaBr(detalhes.dataSolicitacao),
      codigoCid,
      descricaoCid,
      hipotese,
      observacao
    });
  } catch (erro) {
    console.error('CMCE BOOSTER - Erro ao buscar detalhes da solicitação FALTOU:', erro);
  }
}

function validarDuplicidade(itemAlvo, rows) {
  const duplicidadeAtiva = typeof isFuncionalidadeAtiva !== 'function' || isFuncionalidadeAtiva('validacaoDuplicidade');
  const copiarFaltouAtivo = typeof isFuncionalidadeAtiva !== 'function' || isFuncionalidadeAtiva('copiarDadosFaltou');
  const statusCriticos = ['AGUARDANDO REGULAÇÃO', 'AUTORIZADO', 'OPINIÃO FORMATIVA', 'MARCADO', 'PENDENTE'];
  const historico = extrairArrayHistorico(dadosHistoricoBrutos);
  let duplicado = null;

  rows.forEach(row => {
    const colunas = row.querySelectorAll('td');
    if (colunas.length >= 3) {
      const itemHistorico = colunas[1].textContent.trim().toUpperCase();
      const statusHistorico = colunas[2].textContent.trim().toUpperCase();
      const dataHistorico = colunas[0].textContent.trim();

      if (itemHistorico === itemAlvo && statusCriticos.some(s => statusHistorico.includes(s))) {
        // Tenta encontrar o ID nos dados brutos capturados pelo interceptor
        let idSolicitacao = 'Não encontrado';
        if (historico.length > 0) {
          const matchingData = historico.find(d => {
            const itemMatch = String(d.descricaoItemAgendamento || '').trim().toUpperCase() === itemHistorico;
            const dateMatch = formatarDataIsoParaBr(d.dataSolicitacao) === dataHistorico;
            return itemMatch && dateMatch;
          });
          if (matchingData) {
            idSolicitacao = matchingData.idSolicitacaoProcedimento;
          }
        }

        duplicado = { 
          item: itemHistorico, 
          status: statusHistorico, 
          data: dataHistorico,
          id: idSolicitacao 
        };
      }
    }
  });

  if (duplicidadeAtiva && duplicado) {
    isDuplicidade = true;
    removerNotificacaoFaltou();
    console.log('Duplicidade encontrada!', duplicado);
    exibirNotificacao(
      `ALERTA DE DUPLICIDADE\n\nEste cidadão já possui uma solicitação para esse item com status "${duplicado.status}" em ${duplicado.data}\n\nID: ${duplicado.id}.`,
      true,
      'aviso'
    );
    verificarBloqueios(false);
    return;
  }

  isDuplicidade = false;
  if (duplicidadeAtiva) {
    console.log('Nenhuma duplicidade crítica encontrada no histórico.');
    // Se era uma notificação de duplicidade, removemos
    if (notificacaoPersistente) {
      removerNotificacao();
    }
  }
  verificarBloqueios(false);

  if (copiarFaltouAtivo) {
    const solicitacaoFaltou = encontrarSolicitacaoFaltou(itemAlvo, rows);
    if (solicitacaoFaltou && solicitacaoFaltou.id) {
      processarSolicitacaoFaltou(solicitacaoFaltou, itemAlvo);
    }
  }
}

function aoPararDeDigitar(evento) {
  if (timeoutVerificacao) {
    clearTimeout(timeoutVerificacao);
  }

  timeoutVerificacao = setTimeout(() => {
    verificarTodos();
  }, 1000);
}

function verificarTodos() {
  const regrasAtivas = typeof isFuncionalidadeAtiva !== 'function' || isFuncionalidadeAtiva('monitorRegras');
  const bloqueioEndAtivo = typeof isFuncionalidadeAtiva !== 'function' || isFuncionalidadeAtiva('bloqueioEndereco');
  const bloqueioCidAtivo = typeof isFuncionalidadeAtiva !== 'function' || isFuncionalidadeAtiva('bloqueioCid');

  let encontrou = false;

  if (regrasAtivas) {
    regras.forEach((regra) => {
      const elementos = document.querySelectorAll(regra.seletor);

      for (const elemento of elementos) {
        if (verificarElemento(elemento)) {
          encontrou = true;
          break;
        }
      }
    });
  }

  const cidadeDom = obterCidadeDoPaciente();
  if (cidadeDom) {
    if (!cidadeDom.includes('LIMOEIRO')) {
      isPacienteCidadeInvalida = true;
    } else {
      isPacienteCidadeInvalida = false;
    }
  } else {
    // Se o cadastro foi limpo (cidade sumiu), não tem cidade inválida nem vila uruçuba
    isPacienteCidadeInvalida = false;
    isPacienteVilaUrucuba = false;
    isDuplicidade = false;
  }

  const inputItem = document.querySelector('mvcommons-autocomplete[formcontrolname="itemAgendamento"] input');
  if (!inputItem || inputItem.value.trim().length < 3) {
    isDuplicidade = false;
    removerNotificacaoFaltou();
  }

  const idade = obterIdadeDoPaciente();
  const isMenor14 = (idade !== null && idade < 14);
  const isInModalCadastro = document.querySelector('app-pesquisa-cadastro-cidadao-dialog') !== null;

  const bloqueadoPorEndereco = bloqueioEndAtivo && (isPacienteVilaUrucuba || isPacienteCidadeInvalida);

  if (!encontrou && !bloqueadoPorEndereco && !isDuplicidade) {
    if (regrasAtivas && isMenor14 && !isInModalCadastro) {
      exibirNotificacao(`IDADE DO PACIENTE: ${idade} anos\n\nATENÇÃO: Paciente é menor de 14 anos.`, false, 'aviso');
    } else {
      removerNotificacao();
    }
  }
  
  verificarBloqueios(false);
  verificarPreDiagnosticos();

  if (bloqueioCidAtivo) {
    if (typeof verificarCidPrincipalPreenchido === 'function') {
      verificarCidPrincipalPreenchido();
    }

    // Garante que os campos de hipótese/informação continuem bloqueados
    // caso o Angular tente re-habilitá-los durante a renderização
    if (!cidPrincipalPreenchido) {
      bloquearCamposHipoteseInfo();
    }
  } else if (typeof desbloquearCamposHipoteseInfo === 'function') {
    desbloquearCamposHipoteseInfo();
  }
}

// ============================================
// REALCE DE VAGAS NA AGENDA DE RECEPÇÃO
// ============================================

const CHAVE_TERMO_VAGAS_STORAGE = 'cmceTermoDestaqueVagas';
const CHAVE_ATENUAR_VAGAS_STORAGE = 'cmceAtenuarOutrasVagas';

let termoDestaqueVagas = sessionStorage.getItem(CHAVE_TERMO_VAGAS_STORAGE) || '';
let atenuarOutrasVagas = sessionStorage.getItem(CHAVE_ATENUAR_VAGAS_STORAGE) !== 'false';
let painelVagasMinimizado = false;
let ultimoTotalBlocosVagas = -1;

function normalizarTextoVaga(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

function obterTermosDestaqueVagas() {
  return termoDestaqueVagas
    .split(',')
    .map(t => normalizarTextoVaga(t.trim()))
    .filter(Boolean);
}

function obterBlocosVagasNaTela() {
  return Array.from(
    document.querySelectorAll('app-agenda-recepcao .schedule-container a.fc-day-grid-event, app-agenda-recepcao .schedule-container a.fc-event')
  );
}

function limparEstilosDestaqueVagas() {
  const blocos = document.querySelectorAll('.cmce-vaga-destacada, .cmce-vaga-atenuada');
  blocos.forEach(bloco => {
    bloco.classList.remove('cmce-vaga-destacada', 'cmce-vaga-atenuada');
  });
}

function removerUIDestaqueVagas() {
  const card = document.getElementById('cmce-destaque-vagas-card');
  if (card) card.remove();

  const pill = document.getElementById('cmce-destaque-vagas-pill');
  if (pill) pill.remove();
}

function aplicarDestaqueVagas() {
  if (typeof isFuncionalidadeAtiva === 'function' && !isFuncionalidadeAtiva('destaqueVagas')) {
    limparEstilosDestaqueVagas();
    removerUIDestaqueVagas();
    return { total: 0, destacadas: 0 };
  }

  const blocos = obterBlocosVagasNaTela();
  const termos = obterTermosDestaqueVagas();
  let destacadas = 0;

  if (termos.length === 0) {
    blocos.forEach(bloco => {
      bloco.classList.remove('cmce-vaga-destacada', 'cmce-vaga-atenuada');
    });
  } else {
    blocos.forEach(bloco => {
      const textoBloco = normalizarTextoVaga(
        `${bloco.textContent || ''} ${bloco.getAttribute('textotolltip') || ''}`
      );
      const corresponde = termos.some(termo => textoBloco.includes(termo));

      if (corresponde) {
        bloco.classList.add('cmce-vaga-destacada');
        bloco.classList.remove('cmce-vaga-atenuada');
        destacadas++;
      } else {
        bloco.classList.remove('cmce-vaga-destacada');
        bloco.classList.toggle('cmce-vaga-atenuada', atenuarOutrasVagas);
      }
    });
  }

  atualizarStatusUIDestaqueVagas(blocos.length, destacadas);
  return { total: blocos.length, destacadas };
}

function atualizarStatusUIDestaqueVagas(totalBlocos, totalDestacadas) {
  const statusEl = document.getElementById('cmce-destaque-vagas-status');
  const termos = obterTermosDestaqueVagas();

  if (statusEl) {
    statusEl.className = 'cmce-vagas-status';
    if (termos.length === 0) {
      statusEl.textContent = totalBlocos > 0
        ? `${totalBlocos} bloco(s) de vaga na semana atual. Digite um termo para realçar.`
        : 'Nenhuma vaga carregada nesta semana.';
    } else if (totalBlocos === 0) {
      statusEl.textContent = `Filtro "${termoDestaqueVagas.trim()}" ativo (aguardando vagas na semana).`;
      statusEl.classList.add('info');
    } else if (totalDestacadas > 0) {
      statusEl.textContent = `${totalDestacadas} de ${totalBlocos} bloco(s) realçado(s) para "${termoDestaqueVagas.trim()}".`;
      statusEl.classList.add('sucesso');
    } else {
      statusEl.textContent = `Nenhuma das ${totalBlocos} vaga(s) desta semana contém "${termoDestaqueVagas.trim()}".`;
      statusEl.classList.add('aviso');
    }
  }

  const pill = document.getElementById('cmce-destaque-vagas-pill');
  const pillTextoEl = pill ? (pill.querySelector('.cmce-vagas-pill-acao') || pill) : null;
  if (pillTextoEl) {
    if (termos.length > 0) {
      pillTextoEl.textContent = `Realçar vagas (${totalDestacadas}/${totalBlocos})`;
    } else if (totalBlocos > 0) {
      pillTextoEl.textContent = `Realçar vagas (${totalBlocos})`;
    } else {
      pillTextoEl.textContent = 'Realçar vagas';
    }
    if (pill && !pill.classList.contains('cmce-arrastando') && typeof aplicarPosicaoPopup === 'function' && pill.dataset.cmcePopupKey) {
      aplicarPosicaoPopup(pill, pill.dataset.cmcePopupKey);
    }
  }
}

function salvarTermoVagas(novoTermo) {
  termoDestaqueVagas = (novoTermo || '').trim();
  if (termoDestaqueVagas) {
    sessionStorage.setItem(CHAVE_TERMO_VAGAS_STORAGE, termoDestaqueVagas);
  } else {
    sessionStorage.removeItem(CHAVE_TERMO_VAGAS_STORAGE);
  }
}

function criarPillDestaqueVagas() {
  if (document.getElementById('cmce-destaque-vagas-pill')) return;

  const pill = document.createElement('div');
  pill.id = 'cmce-destaque-vagas-pill';
  pill.className = 'cmce-vagas-pill';

  const btnAbrir = document.createElement('button');
  btnAbrir.type = 'button';
  btnAbrir.className = 'cmce-vagas-pill-acao';
  btnAbrir.title = 'Abrir realce de vagas';
  btnAbrir.textContent = 'Realçar vagas';
  btnAbrir.addEventListener('click', () => {
    painelVagasMinimizado = false;
    pill.remove();
    criarCardDestaqueVagas();
    aplicarDestaqueVagas();
    const input = document.getElementById('cmce-destaque-vagas-input');
    if (input) input.focus();
  });

  pill.appendChild(btnAbrir);
  document.body.appendChild(pill);

  if (typeof habilitarArrastoPopup === 'function') {
    habilitarArrastoPopup(pill, pill, 'destaqueVagasPill');
  }
}

function criarCardDestaqueVagas() {
  if (document.getElementById('cmce-destaque-vagas-card')) return;

  const card = document.createElement('div');
  card.id = 'cmce-destaque-vagas-card';
  card.className = 'cmce-vagas-card';

  const header = document.createElement('div');
  header.className = 'cmce-card-header';

  const tituloWrap = document.createElement('div');
  tituloWrap.className = 'cmce-card-titulo-wrap';

  const badge = document.createElement('span');
  badge.className = 'cmce-card-badge cmce-badge-info';
  badge.textContent = 'VAGAS';

  const titulo = document.createElement('strong');
  titulo.textContent = 'Realçar Vagas';

  tituloWrap.appendChild(badge);
  tituloWrap.appendChild(titulo);

  const btnFechar = document.createElement('button');
  btnFechar.type = 'button';
  btnFechar.className = 'cmce-card-fechar';
  btnFechar.textContent = '×';
  btnFechar.title = 'Minimizar';
  btnFechar.addEventListener('click', () => {
    painelVagasMinimizado = true;
    card.remove();
    criarPillDestaqueVagas();
    aplicarDestaqueVagas();
  });

  header.appendChild(tituloWrap);
  header.appendChild(btnFechar);

  const body = document.createElement('div');
  body.className = 'cmce-vagas-body';

  const pergunta = document.createElement('p');
  pergunta.className = 'cmce-vagas-pergunta';
  pergunta.textContent = 'Deseja realçar alguma vaga? Informe a sigla, unidade ou profissional (separe múltiplos por vírgula):';

  const input = document.createElement('input');
  input.type = 'text';
  input.id = 'cmce-destaque-vagas-input';
  input.className = 'cmce-vagas-input';
  input.placeholder = 'Ex: HPJP, UPAE, GABRIEL...';
  input.value = termoDestaqueVagas;

  const aplicarDoInput = () => {
    salvarTermoVagas(input.value);
    aplicarDestaqueVagas();
  };

  input.addEventListener('input', aplicarDoInput);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      aplicarDoInput();
    }
  });

  const opcoesLabel = document.createElement('label');
  opcoesLabel.className = 'cmce-vagas-checkbox-label';

  const checkboxAtenuar = document.createElement('input');
  checkboxAtenuar.type = 'checkbox';
  checkboxAtenuar.checked = atenuarOutrasVagas;
  checkboxAtenuar.addEventListener('change', () => {
    atenuarOutrasVagas = checkboxAtenuar.checked;
    sessionStorage.setItem(CHAVE_ATENUAR_VAGAS_STORAGE, String(atenuarOutrasVagas));
    aplicarDestaqueVagas();
  });

  const textoCheck = document.createElement('span');
  textoCheck.textContent = 'Atenuar vagas que não correspondem ao termo';

  opcoesLabel.appendChild(checkboxAtenuar);
  opcoesLabel.appendChild(textoCheck);

  const status = document.createElement('div');
  status.id = 'cmce-destaque-vagas-status';
  status.className = 'cmce-vagas-status';

  body.appendChild(pergunta);
  body.appendChild(input);
  body.appendChild(opcoesLabel);
  body.appendChild(status);

  card.appendChild(header);
  card.appendChild(body);

  document.body.appendChild(card);
  if (typeof habilitarArrastoPopup === 'function') {
    habilitarArrastoPopup(card, header, 'destaqueVagasCard');
  }
}

function temItensNaFilaExpectante() {
  const linhas = document.querySelectorAll('app-fila-expectante p-table .ui-table-tbody tr:not(.empty-row)');
  if (linhas.length > 0) return true;

  const cabecalhoFila = Array.from(document.querySelectorAll('app-fila-expectante p-table th'))
    .find(th => (th.textContent || '').toLowerCase().includes('fila expectante'));
  if (cabecalhoFila) {
    const match = cabecalhoFila.textContent.match(/\((\d+)\)/);
    if (match && Number(match[1]) > 0) return true;
  }

  return false;
}

function verificarTelaDestaqueVagas() {
  const agendaRecepcao = document.querySelector('app-agenda-recepcao');
  const possuiFilaExpectante = temItensNaFilaExpectante();

  if (!agendaRecepcao || !possuiFilaExpectante || (typeof isFuncionalidadeAtiva === 'function' && !isFuncionalidadeAtiva('destaqueVagas'))) {
    limparEstilosDestaqueVagas();
    removerUIDestaqueVagas();
    painelVagasMinimizado = false;
    ultimoTotalBlocosVagas = -1;
    return;
  }

  const blocos = obterBlocosVagasNaTela();

  // Se o usuário minimizou antes de buscar vagas e agora surgiram blocos de vaga, reabre uma vez
  if (painelVagasMinimizado && ultimoTotalBlocosVagas === 0 && blocos.length > 0 && !termoDestaqueVagas) {
    painelVagasMinimizado = false;
    const pill = document.getElementById('cmce-destaque-vagas-pill');
    if (pill) pill.remove();
  }
  ultimoTotalBlocosVagas = blocos.length;

  if (painelVagasMinimizado) {
    if (!document.getElementById('cmce-destaque-vagas-pill')) {
      criarPillDestaqueVagas();
    }
  } else {
    if (!document.getElementById('cmce-destaque-vagas-card')) {
      criarCardDestaqueVagas();
    }
  }

  aplicarDestaqueVagas();
}

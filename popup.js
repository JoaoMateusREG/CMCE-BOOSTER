document.addEventListener('DOMContentLoaded', function() {
  // ============================================
  // TAB NAVIGATION
  // ============================================
  const tabButtons = document.querySelectorAll('.tab-btn');
  const tabContainers = document.querySelectorAll('.tab-container');

  tabButtons.forEach(button => {
    button.addEventListener('click', () => {
      const targetTab = button.getAttribute('data-tab');

      tabButtons.forEach(btn => btn.classList.remove('active'));
      tabContainers.forEach(container => container.classList.remove('active'));

      button.classList.add('active');
      document.getElementById(targetTab).classList.add('active');
    });
  });

  // ============================================
  // TAB 1: GERAL (SISREG & CONFIGURAÇÕES)
  // ============================================
  const cpfCnsInput = document.getElementById('cpf-cns');
  const buscarSisregBtn = document.getElementById('buscarSisreg');
  const toggleRemoverCheckbox = document.getElementById('toggleRemover');
  const okMessage = document.getElementById('ok-message');
  const mostrarAtalhosBtn = document.getElementById('mostrarAtalhos');

  const sisregUsuarioInput = document.getElementById('sisreg-usuario');
  const sisregSenhaInput = document.getElementById('sisreg-senha');
  const btnToggleSisregSenha = document.getElementById('btn-toggle-sisreg-senha');
  const toggleAutoLoginSisreg = document.getElementById('toggleAutoLoginSisreg');
  const btnSalvarSisreg = document.getElementById('btn-salvar-sisreg');
  const btnAbrirSisreg = document.getElementById('btn-abrir-sisreg');
  const btnLimparSisreg = document.getElementById('btn-limpar-sisreg');
  const sisregCredBadge = document.getElementById('sisreg-cred-badge');
  const sisregCredMessage = document.getElementById('sisreg-cred-message');

  let mensagemTimeout;
  function mostrarMensagemOk(mensagem = 'OK!', tempo = 3000, isError = false) {
    okMessage.textContent = mensagem;
    okMessage.classList.toggle('error', isError);
    okMessage.style.display = 'block';
    if (mensagemTimeout) clearTimeout(mensagemTimeout);
    mensagemTimeout = setTimeout(() => {
      okMessage.style.display = 'none';
    }, tempo);
  }

  let credMensagemTimeout;
  function mostrarMensagemCredSisreg(mensagem, tempo = 3000, isError = false) {
    if (!sisregCredMessage) return;
    sisregCredMessage.textContent = mensagem;
    sisregCredMessage.classList.toggle('error', isError);
    sisregCredMessage.style.display = 'block';
    if (credMensagemTimeout) clearTimeout(credMensagemTimeout);
    credMensagemTimeout = setTimeout(() => {
      sisregCredMessage.style.display = 'none';
    }, tempo);
  }

  function atualizarBadgeCredenciais(credenciais) {
    if (!sisregCredBadge) return;
    const configurado = Boolean(credenciais && credenciais.usuario && credenciais.senha);
    sisregCredBadge.textContent = configurado ? 'Credenciais salvas' : 'Não configurado';
    sisregCredBadge.classList.toggle('saved', configurado);
  }

  // Carrega credenciais e opção de auto-login do SISREG
  chrome.storage.local.get(['sisregCredenciais', 'sisregAutoLogin'], function(data) {
    const credenciais = data.sisregCredenciais || null;
    if (credenciais) {
      if (sisregUsuarioInput) sisregUsuarioInput.value = credenciais.usuario || '';
      if (sisregSenhaInput) sisregSenhaInput.value = credenciais.senha || '';
    }
    if (toggleAutoLoginSisreg) {
      toggleAutoLoginSisreg.checked = data.sisregAutoLogin !== false;
    }
    atualizarBadgeCredenciais(credenciais);
  });

  if (btnToggleSisregSenha && sisregSenhaInput) {
    btnToggleSisregSenha.addEventListener('click', function() {
      const mostrando = sisregSenhaInput.type === 'text';
      sisregSenhaInput.type = mostrando ? 'password' : 'text';
      btnToggleSisregSenha.textContent = mostrando ? '👁️' : '🙈';
    });
  }

  if (btnSalvarSisreg) {
    btnSalvarSisreg.addEventListener('click', function() {
      const usuario = sisregUsuarioInput.value.trim();
      const senha = sisregSenhaInput.value;

      if (!usuario || !senha) {
        mostrarMensagemCredSisreg('Preencha o operador e a senha do SISREG.', 3500, true);
        return;
      }

      const sisregCredenciais = { usuario, senha };
      chrome.storage.local.set({ sisregCredenciais }, function() {
        atualizarBadgeCredenciais(sisregCredenciais);
        mostrarMensagemCredSisreg('Credenciais do SISREG salvas!');
      });
    });
  }

  if (btnLimparSisreg) {
    btnLimparSisreg.addEventListener('click', function() {
      if (!confirm('Deseja remover as credenciais salvas do SISREG?')) return;
      chrome.storage.local.remove('sisregCredenciais', function() {
        sisregUsuarioInput.value = '';
        sisregSenhaInput.value = '';
        atualizarBadgeCredenciais(null);
        mostrarMensagemCredSisreg('Credenciais removidas.');
      });
    });
  }

  if (toggleAutoLoginSisreg) {
    toggleAutoLoginSisreg.addEventListener('change', function() {
      chrome.storage.local.set({ sisregAutoLogin: toggleAutoLoginSisreg.checked }, function() {
        mostrarMensagemCredSisreg('Preferência de login automático salva!');
      });
    });
  }

  if (btnAbrirSisreg) {
    btnAbrirSisreg.addEventListener('click', function() {
      btnAbrirSisreg.disabled = true;
      btnAbrirSisreg.textContent = 'Abrindo...';
      chrome.runtime.sendMessage({ action: 'abrirSisreg' }, function(response) {
        btnAbrirSisreg.disabled = false;
        btnAbrirSisreg.textContent = '🌐 Abrir SISREG';
        if (chrome.runtime.lastError) {
          mostrarMensagemCredSisreg('Erro ao comunicar com a extensão.', 4000, true);
          return;
        }
        if (response && response.sucesso) {
          mostrarMensagemCredSisreg('SISREG aberto e pronto!');
        } else {
          mostrarMensagemCredSisreg((response && response.erro) || 'Não foi possível concluir o login no SISREG.', 4500, true);
        }
      });
    });
  }

  // Formatar CPF/CNS enquanto digita
  cpfCnsInput.addEventListener('input', function() {
    let valor = this.value.replace(/\D/g, '');
    if (valor.length === 11) {
      valor = valor.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    } else if (valor.length === 15) {
      valor = valor.replace(/(\d{3})(\d{4})(\d{4})(\d{4})/, '$1 $2 $3 $4');
    }
    this.value = valor;
  });

  // Ação Buscar no SISREG
  buscarSisregBtn.addEventListener('click', function() {
    const valorRaw = cpfCnsInput.value.trim();
    const valor = valorRaw.replace(/\D/g, '');
    
    if (valor.length === 11) {
      enviarBuscaSisreg('buscarCNS', valor);
    } else if (valor.length === 15) {
      enviarBuscaSisreg('buscarCPF', valor);
    } else {
      alert('Digite um CPF (11 números) ou CNS (15 números) válido.');
    }
  });

  function enviarBuscaSisreg(action, valor) {
    try {
      cpfCnsInput.disabled = true;
      buscarSisregBtn.disabled = true;
      buscarSisregBtn.textContent = 'Buscando...';

      chrome.runtime.sendMessage({ action: action, valor: valor }, function(response) {
        cpfCnsInput.disabled = false;
        buscarSisregBtn.disabled = false;
        buscarSisregBtn.textContent = '🔍 Buscar no SISREG';
        if (chrome.runtime.lastError) {
          mostrarMensagemOk('Erro ao comunicar com a extensão.', 4000, true);
          return;
        }
        if (response && response.sucesso === false && response.erro) {
          mostrarMensagemOk(response.erro, 4500, true);
        } else {
          mostrarMensagemOk('Busca concluída!');
        }
      });
    } catch (error) {
      console.log('Erro ao enviar mensagem:', error);
      cpfCnsInput.disabled = false;
      buscarSisregBtn.disabled = false;
      buscarSisregBtn.textContent = '🔍 Buscar no SISREG';
    }
  }

  // Configurações de Remoção de Carregamento e Funcionalidades
  const featuresListEl = document.getElementById('features-list');
  const featuresMessageEl = document.getElementById('features-message');
  const btnAtivarTodas = document.getElementById('btn-ativar-todas');
  const btnDesativarTodas = document.getElementById('btn-desativar-todas');

  const FUNCIONALIDADES_LISTA = [
    {
      chave: 'botoesSisreg',
      titulo: 'Botões flutuantes SISREG',
      descricao: 'Exibe Buscar CNS, Buscar CPF e Preencher Completo no formulário'
    },
    {
      chave: 'monitorRegras',
      titulo: 'Alertas de Procedimentos, CIDs e Idade',
      descricao: 'Mostra avisos de regras configuradas e pacientes menores de 14 anos'
    },
    {
      chave: 'validacaoDuplicidade',
      titulo: 'Validação de duplicidade',
      descricao: 'Pesquisa histórico automático e alerta solicitações duplicadas'
    },
    {
      chave: 'bloqueioCid',
      titulo: 'Bloqueio por CID principal',
      descricao: 'Bloqueia Hipótese/Informação até preencher o CID e insere a descrição'
    },
    {
      chave: 'bloqueioEndereco',
      titulo: 'Bloqueio por cidade/endereço',
      descricao: 'Bloqueia solicitações fora de Limoeiro ou Vila Uruçuba'
    },
    {
      chave: 'destaqueIncompletos',
      titulo: 'Destaque de cadastros incompletos',
      descricao: 'Exibe selo INCOMPLETO e bloqueia duplo clique na pesquisa'
    },
    {
      chave: 'botaoContinuar',
      titulo: 'Botão "Continuar Cadastrando"',
      descricao: 'Permite iniciar nova solicitação direto após salvar'
    },
    {
      chave: 'preDiagnosticos',
      titulo: 'Pré-diagnósticos (botão HD)',
      descricao: 'Exibe sugestões rápidas na Hipótese Diagnóstica'
    },
    {
      chave: 'espelhamentoCampos',
      titulo: 'Espelhar Hipótese → Informação',
      descricao: 'Copia Hipótese Diagnóstica para Informação Complementar'
    },
    {
      chave: 'autocompleteMedicos',
      titulo: 'Autocomplete de médicos',
      descricao: 'Sugere médicos cadastrados ao digitar em campos de texto'
    },
    {
      chave: 'atalhoSalvar',
      titulo: 'Atalho Ctrl+S para salvar',
      descricao: 'Aciona o botão Salvar ao pressionar Ctrl+S'
    },
    {
      chave: 'customizacaoVisual',
      titulo: 'Customização visual (Cabeçalho e Fotos)',
      descricao: 'Personaliza título do sistema e substitui foto padrão do cidadão'
    },
    {
      chave: 'moverBotaoLimpar',
      titulo: 'Reposicionar botão Limpar',
      descricao: 'Move o botão Limpar para a penúltima posição na barra de ações'
    }
  ];

  let featuresMsgTimeout;
  function mostrarMensagemFeatures(mensagem = 'Configuração salva!', tempo = 2500) {
    if (!featuresMessageEl) return;
    featuresMessageEl.textContent = mensagem;
    featuresMessageEl.style.display = 'block';
    if (featuresMsgTimeout) clearTimeout(featuresMsgTimeout);
    featuresMsgTimeout = setTimeout(() => {
      featuresMessageEl.style.display = 'none';
    }, tempo);
  }

  function atualizarRemoverNoMenuEAbas(novoEstado) {
    chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
      if (tabs[0] && tabs[0].url && tabs[0].url.includes('regulador.saude.pe.gov.br')) {
        chrome.tabs.sendMessage(tabs[0].id, { ativo: novoEstado }).catch(() => {});
      }
    });
  }

  let estadoFuncionalidades = {};
  FUNCIONALIDADES_LISTA.forEach(f => {
    estadoFuncionalidades[f.chave] = true;
  });

  function renderizarSwitchesFuncionalidades() {
    if (!featuresListEl) return;
    // Remove apenas os itens dinâmicos mantendo #toggleRemover no topo
    featuresListEl.querySelectorAll('.feature-item-dinamico').forEach(el => el.remove());

    FUNCIONALIDADES_LISTA.forEach(func => {
      const item = document.createElement('div');
      item.className = 'feature-item feature-item-dinamico';

      const info = document.createElement('div');
      info.className = 'feature-info';

      const title = document.createElement('div');
      title.className = 'feature-title';
      title.textContent = func.titulo;

      const desc = document.createElement('div');
      desc.className = 'feature-desc';
      desc.textContent = func.descricao;

      info.appendChild(title);
      info.appendChild(desc);

      const label = document.createElement('label');
      label.className = 'switch';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.featureKey = func.chave;
      checkbox.checked = estadoFuncionalidades[func.chave] !== false;

      const slider = document.createElement('span');
      slider.className = 'slider';

      checkbox.addEventListener('change', () => {
        estadoFuncionalidades[func.chave] = checkbox.checked;
        chrome.storage.local.set({ funcionalidadesAtivas: estadoFuncionalidades }, () => {
          mostrarMensagemFeatures(`${func.titulo}: ${checkbox.checked ? 'ativada' : 'desativada'}.`);
        });
      });

      label.appendChild(checkbox);
      label.appendChild(slider);

      item.appendChild(info);
      item.appendChild(label);
      featuresListEl.appendChild(item);
    });
  }

  chrome.storage.local.get(['removerAtivo', 'funcionalidadesAtivas'], function(data) {
    toggleRemoverCheckbox.checked = data.removerAtivo !== false;
    if (data.funcionalidadesAtivas) {
      estadoFuncionalidades = { ...estadoFuncionalidades, ...data.funcionalidadesAtivas };
    }
    renderizarSwitchesFuncionalidades();
  });

  toggleRemoverCheckbox.addEventListener('change', function() {
    const novoEstado = toggleRemoverCheckbox.checked;
    chrome.storage.local.set({ removerAtivo: novoEstado }, function() {
      atualizarRemoverNoMenuEAbas(novoEstado);
      mostrarMensagemFeatures(`Remover telas de carregamento: ${novoEstado ? 'ativada' : 'desativada'}.`);
    });
  });

  function definirTodasFuncionalidades(ativo) {
    toggleRemoverCheckbox.checked = ativo;
    FUNCIONALIDADES_LISTA.forEach(f => {
      estadoFuncionalidades[f.chave] = ativo;
    });
    if (featuresListEl) {
      featuresListEl.querySelectorAll('input[data-feature-key]').forEach(cb => {
        cb.checked = ativo;
      });
    }
    chrome.storage.local.set({
      removerAtivo: ativo,
      funcionalidadesAtivas: estadoFuncionalidades
    }, function() {
      atualizarRemoverNoMenuEAbas(ativo);
      mostrarMensagemFeatures(ativo ? 'Todas as funcionalidades ativadas!' : 'Todas as funcionalidades desativadas!');
    });
  }

  if (btnAtivarTodas) {
    btnAtivarTodas.addEventListener('click', () => definirTodasFuncionalidades(true));
  }
  if (btnDesativarTodas) {
    btnDesativarTodas.addEventListener('click', () => definirTodasFuncionalidades(false));
  }

  // Mostrar atalhos
  mostrarAtalhosBtn.addEventListener('click', function() {
    alert(`
ATALHOS DISPONÍVEIS:

⌨️ ATALHOS DE TECLADO (Médicos):
• Tab/Enter: Aceitar sugestão de médico
• Setas ↑↓: Navegar nas sugestões
• Esc: Fechar sugestões

🔍 AUTOCOMPLETE DE MÉDICOS:
• Digite "DR" ou "DRA" + nome
• Funciona automaticamente em qualquer campo de texto
• Base de dados atualizada em tempo real!
    `);
  });


  // ============================================
  // TAB 2: MÉDICOS
  // ============================================
  const btnToggleMedico = document.getElementById('btn-toggle-medico');
  const formMedico = document.getElementById('form-medico');
  const listMedicos = document.getElementById('list-medicos');
  const searchMedicos = document.getElementById('search-medicos');
  
  const medicoNome = document.getElementById('medico-nome');
  const medicoCrm = document.getElementById('medico-crm');
  const medicoEsp = document.getElementById('medico-esp');
  const btnSalvarMedico = document.getElementById('btn-salvar-medico');
  const btnCancelarMedico = document.getElementById('btn-cancelar-medico');
  const editMedicoIdx = document.getElementById('edit-medico-idx');

  // Toggle Form Médico
  btnToggleMedico.addEventListener('click', () => {
    formMedico.classList.toggle('open');
    if (formMedico.classList.contains('open')) {
      btnToggleMedico.textContent = 'Fechar';
      btnToggleMedico.className = 'btn btn-danger btn-toggle-form';
      resetFormMedico();
    } else {
      btnToggleMedico.textContent = '+ Novo Médico';
      btnToggleMedico.className = 'btn btn-success btn-toggle-form';
    }
  });

  btnCancelarMedico.addEventListener('click', (e) => {
    e.preventDefault();
    formMedico.classList.remove('open');
    btnToggleMedico.textContent = '+ Novo Médico';
    btnToggleMedico.className = 'btn btn-success btn-toggle-form';
    resetFormMedico();
  });

  function resetFormMedico() {
    medicoNome.value = '';
    medicoCrm.value = '';
    medicoEsp.value = '';
    editMedicoIdx.value = '';
    btnSalvarMedico.textContent = 'Salvar';
  }

  // Carregar e renderizar Médicos
  function renderMedicos() {
    const query = searchMedicos.value.toLowerCase().trim();
    chrome.storage.local.get('medicosCustomizados', (data) => {
      const medicos = data.medicosCustomizados || [];
      listMedicos.innerHTML = '';

      const filtered = medicos.filter(m => 
        m.nome.toLowerCase().includes(query) || 
        m.crm.toLowerCase().includes(query) || 
        (m.especialidade && m.especialidade.toLowerCase().includes(query))
      );

      if (filtered.length === 0) {
        listMedicos.innerHTML = `<div style="text-align:center; padding:20px; font-size:12px; color:#94a3b8;">Nenhum médico encontrado.</div>`;
        return;
      }

      filtered.forEach((medico) => {
        // Encontra o index real no array original
        const origIndex = medicos.findIndex(m => m.nome === medico.nome && m.crm === medico.crm);

        const card = document.createElement('div');
        card.className = 'item-card';
        card.innerHTML = `
          <div class="item-info">
            <h3>${medico.nome}</h3>
            <p>${medico.crm} • ${medico.especialidade || 'SEM ESPECIALIDADE'}</p>
          </div>
          <div class="item-actions">
            <button class="btn-action btn-action-edit" data-idx="${origIndex}" title="Editar">✏️</button>
            <button class="btn-action btn-action-delete" data-idx="${origIndex}" title="Excluir">❌</button>
          </div>
        `;
        listMedicos.appendChild(card);
      });

      // Listeners de Edit e Delete
      listMedicos.querySelectorAll('.btn-action-edit').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = btn.getAttribute('data-idx');
          preencherEditMedico(idx, medicos[idx]);
        });
      });

      listMedicos.querySelectorAll('.btn-action-delete').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = btn.getAttribute('data-idx');
          if (confirm(`Deseja realmente excluir o(a) Dr(a). ${medicos[idx].nome}?`)) {
            excluirMedico(idx, medicos);
          }
        });
      });
    });
  }

  function preencherEditMedico(idx, medico) {
    formMedico.classList.add('open');
    btnToggleMedico.textContent = 'Fechar';
    btnToggleMedico.className = 'btn btn-danger btn-toggle-form';

    medicoNome.value = medico.nome;
    medicoCrm.value = medico.crm;
    medicoEsp.value = medico.especialidade || '';
    editMedicoIdx.value = idx;
    btnSalvarMedico.textContent = 'Salvar Alterações';
  }

  btnSalvarMedico.addEventListener('click', (e) => {
    e.preventDefault();
    const nome = medicoNome.value.trim().toUpperCase();
    const crm = medicoCrm.value.trim().toUpperCase();
    const especialidade = medicoEsp.value.trim().toUpperCase();
    const idx = editMedicoIdx.value;

    if (!nome || !crm) {
      alert('Nome e CRM são obrigatórios.');
      return;
    }

    chrome.storage.local.get('medicosCustomizados', (data) => {
      const medicos = data.medicosCustomizados || [];
      const novoMedico = {
        nome,
        crm,
        especialidade,
        busca: `${nome} ${crm} ${especialidade}`.toUpperCase()
      };

      if (idx === '') {
        // Novo médico
        medicos.push(novoMedico);
      } else {
        // Editar existente
        medicos[idx] = novoMedico;
      }

      chrome.storage.local.set({ medicosCustomizados: medicos }, () => {
        resetFormMedico();
        formMedico.classList.remove('open');
        btnToggleMedico.textContent = '+ Novo Médico';
        btnToggleMedico.className = 'btn btn-success btn-toggle-form';
        renderMedicos();
      });
    });
  });

  function excluirMedico(idx, medicos) {
    medicos.splice(idx, 1);
    chrome.storage.local.set({ medicosCustomizados: medicos }, () => {
      renderMedicos();
    });
  }

  searchMedicos.addEventListener('input', renderMedicos);


  // Helpers compartilhados para limites de idade em itens personalizados
  function lerLimitesIdade(minInput, maxInput) {
    const minStr = minInput ? minInput.value.trim() : '';
    const maxStr = maxInput ? maxInput.value.trim() : '';
    const temMin = minStr !== '';
    const temMax = maxStr !== '';
    const idadeMin = temMin ? parseInt(minStr, 10) : undefined;
    const idadeMax = temMax ? parseInt(maxStr, 10) : undefined;

    if ((temMin && (isNaN(idadeMin) || idadeMin < 0)) || (temMax && (isNaN(idadeMax) || idadeMax < 0))) {
      return { erro: 'Informe idades válidas (números inteiros maiores ou iguais a 0).' };
    }
    if (temMin && temMax && idadeMin > idadeMax) {
      return { erro: 'A idade mínima não pode ser maior que a idade máxima.' };
    }
    return { idadeMin, idadeMax };
  }

  function formatarBadgeIdade(item) {
    const temMin = item.idadeMin !== undefined && item.idadeMin !== null && item.idadeMin !== '';
    const temMax = item.idadeMax !== undefined && item.idadeMax !== null && item.idadeMax !== '';
    if (temMin && temMax) return `${item.idadeMin} a ${item.idadeMax} anos`;
    if (temMin) return `Mín. ${item.idadeMin} anos`;
    if (temMax) return `Máx. ${item.idadeMax} anos`;
    return 'Sem restrição';
  }

  // ============================================
  // TAB 3: PROCEDIMENTOS
  // ============================================
  const btnToggleProc = document.getElementById('btn-toggle-proc');
  const formProc = document.getElementById('form-proc');
  const listProcedimentos = document.getElementById('list-procedimentos');
  const searchProc = document.getElementById('search-proc');

  const procTermo = document.getElementById('proc-termo');
  const procMin = document.getElementById('proc-min');
  const procMax = document.getElementById('proc-max');
  const procExato = document.getElementById('proc-exato');
  const procMsg = document.getElementById('proc-msg');
  const btnSalvarProc = document.getElementById('btn-salvar-proc');
  const btnCancelarProc = document.getElementById('btn-cancelar-proc');
  const editProcIdx = document.getElementById('edit-proc-idx');

  btnToggleProc.addEventListener('click', () => {
    formProc.classList.toggle('open');
    if (formProc.classList.contains('open')) {
      btnToggleProc.textContent = 'Fechar';
      btnToggleProc.className = 'btn btn-danger btn-toggle-form';
      resetFormProc();
    } else {
      btnToggleProc.textContent = '+ Novo Procedimento';
      btnToggleProc.className = 'btn btn-success btn-toggle-form';
    }
  });

  btnCancelarProc.addEventListener('click', (e) => {
    e.preventDefault();
    formProc.classList.remove('open');
    btnToggleProc.textContent = '+ Novo Procedimento';
    btnToggleProc.className = 'btn btn-success btn-toggle-form';
    resetFormProc();
  });

  function resetFormProc() {
    procTermo.value = '';
    procMin.value = '';
    procMax.value = '';
    procExato.checked = false;
    procMsg.value = '';
    editProcIdx.value = '';
    btnSalvarProc.textContent = 'Salvar';
  }

  function renderProcedimentos() {
    const query = searchProc.value.toLowerCase().trim();
    chrome.storage.local.get('procedimentosCustomizados', (data) => {
      const procedimentos = data.procedimentosCustomizados || [];
      listProcedimentos.innerHTML = '';

      const filtered = procedimentos
        .map((proc, origIndex) => ({ proc, origIndex }))
        .filter(({ proc }) =>
          proc.valorEsperado.toLowerCase().includes(query) ||
          (proc.mensagem || '').toLowerCase().includes(query)
        );

      if (filtered.length === 0) {
        listProcedimentos.innerHTML = `<div style="text-align:center; padding:20px; font-size:12px; color:#94a3b8;">Nenhum procedimento encontrado.</div>`;
        return;
      }

      filtered.forEach(({ proc, origIndex }) => {
        const ageLabel = formatarBadgeIdade(proc);
        const msgResumo = (proc.mensagem || '').replace(/\n/g, ' ') || 'Apenas limite de idade';

        const card = document.createElement('div');
        card.className = 'item-card';
        card.innerHTML = `
          <div class="item-info">
            <h3>${proc.valorEsperado}</h3>
            <p>${msgResumo}</p>
            <span class="item-badge">${ageLabel}</span>
            <span class="item-badge item-badge-warning">${proc.correspondenciaExata ? 'Exato' : 'Contém'}</span>
          </div>
          <div class="item-actions">
            <button class="btn-action btn-action-edit" data-idx="${origIndex}" title="Editar">✏️</button>
            <button class="btn-action btn-action-delete" data-idx="${origIndex}" title="Excluir">❌</button>
          </div>
        `;
        listProcedimentos.appendChild(card);
      });

      listProcedimentos.querySelectorAll('.btn-action-edit').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = btn.getAttribute('data-idx');
          preencherEditProc(idx, procedimentos[idx]);
        });
      });

      listProcedimentos.querySelectorAll('.btn-action-delete').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = btn.getAttribute('data-idx');
          if (confirm(`Deseja excluir o procedimento "${procedimentos[idx].valorEsperado}"?`)) {
            excluirProc(idx, procedimentos);
          }
        });
      });
    });
  }

  function preencherEditProc(idx, proc) {
    formProc.classList.add('open');
    btnToggleProc.textContent = 'Fechar';
    btnToggleProc.className = 'btn btn-danger btn-toggle-form';

    procTermo.value = proc.valorEsperado;
    procMin.value = proc.idadeMin !== undefined ? proc.idadeMin : '';
    procMax.value = proc.idadeMax !== undefined ? proc.idadeMax : '';
    procExato.checked = proc.correspondenciaExata === true;
    procMsg.value = proc.mensagem || '';
    editProcIdx.value = idx;
    btnSalvarProc.textContent = 'Salvar Alterações';
  }

  btnSalvarProc.addEventListener('click', (e) => {
    e.preventDefault();
    const termo = procTermo.value.trim().toUpperCase();
    const limites = lerLimitesIdade(procMin, procMax);
    const exato = procExato.checked;
    const mensagem = procMsg.value.trim().toUpperCase();
    const idx = editProcIdx.value;

    if (limites.erro) {
      alert(limites.erro);
      return;
    }

    const temLimiteIdade = limites.idadeMin !== undefined || limites.idadeMax !== undefined;
    if (!termo || (!mensagem && !temLimiteIdade)) {
      alert('Informe o termo do procedimento e a mensagem de aviso (ou um limite de idade).');
      return;
    }

    chrome.storage.local.get('procedimentosCustomizados', (data) => {
      const procedimentos = data.procedimentosCustomizados || [];
      const novoProc = {
        seletor: "select, input, textarea",
        valorEsperado: termo,
        mensagem: mensagem,
        correspondenciaExata: exato
      };

      if (limites.idadeMin !== undefined) novoProc.idadeMin = limites.idadeMin;
      if (limites.idadeMax !== undefined) novoProc.idadeMax = limites.idadeMax;

      if (idx === '') {
        procedimentos.push(novoProc);
      } else {
        procedimentos[idx] = novoProc;
      }

      chrome.storage.local.set({ procedimentosCustomizados: procedimentos }, () => {
        resetFormProc();
        formProc.classList.remove('open');
        btnToggleProc.textContent = '+ Novo Procedimento';
        btnToggleProc.className = 'btn btn-success btn-toggle-form';
        renderProcedimentos();
      });
    });
  });

  function excluirProc(idx, procedimentos) {
    procedimentos.splice(idx, 1);
    chrome.storage.local.set({ procedimentosCustomizados: procedimentos }, () => {
      renderProcedimentos();
    });
  }

  searchProc.addEventListener('input', renderProcedimentos);


  // ============================================
  // TAB 4: PRÉ DIAGNÓSTICOS
  // ============================================
  const btnTogglePrediag = document.getElementById('btn-toggle-prediag');
  const formPrediag = document.getElementById('form-prediag');
  const listPrediag = document.getElementById('list-prediag');
  const searchPrediag = document.getElementById('search-prediag');

  const prediagItem = document.getElementById('prediag-item');
  const prediagMin = document.getElementById('prediag-min');
  const prediagMax = document.getElementById('prediag-max');
  const prediagLista = document.getElementById('prediag-lista');
  const btnSalvarPrediag = document.getElementById('btn-salvar-prediag');
  const btnCancelarPrediag = document.getElementById('btn-cancelar-prediag');
  const editPrediagIdx = document.getElementById('edit-prediag-idx');

  btnTogglePrediag.addEventListener('click', () => {
    formPrediag.classList.toggle('open');
    if (formPrediag.classList.contains('open')) {
      btnTogglePrediag.textContent = 'Fechar';
      btnTogglePrediag.className = 'btn btn-danger btn-toggle-form';
      resetFormPrediag();
    } else {
      btnTogglePrediag.textContent = '+ Novo';
      btnTogglePrediag.className = 'btn btn-success btn-toggle-form';
    }
  });

  btnCancelarPrediag.addEventListener('click', (e) => {
    e.preventDefault();
    formPrediag.classList.remove('open');
    btnTogglePrediag.textContent = '+ Novo';
    btnTogglePrediag.className = 'btn btn-success btn-toggle-form';
    resetFormPrediag();
  });

  function resetFormPrediag() {
    prediagItem.value = '';
    prediagMin.value = '';
    prediagMax.value = '';
    prediagLista.value = '';
    editPrediagIdx.value = '';
    btnSalvarPrediag.textContent = 'Salvar';
  }

  function renderPrediag() {
    const query = searchPrediag.value.toLowerCase().trim();
    chrome.storage.local.get('prediagnosticosCustomizados', (data) => {
      const prediags = data.prediagnosticosCustomizados || [];
      listPrediag.innerHTML = '';

      const filtered = prediags
        .map((prediag, origIndex) => ({ prediag, origIndex }))
        .filter(({ prediag }) =>
          prediag.itemAgendamento.toLowerCase().includes(query) ||
          prediag.diagnosticos.join(' ').toLowerCase().includes(query)
        );

      if (filtered.length === 0) {
        listPrediag.innerHTML = `<div style="text-align:center; padding:20px; font-size:12px; color:#94a3b8;">Nenhum pré diagnóstico encontrado.</div>`;
        return;
      }

      filtered.forEach(({ prediag, origIndex }) => {
        const ageLabel = formatarBadgeIdade(prediag);

        const card = document.createElement('div');
        card.className = 'item-card';
        card.innerHTML = `
          <div class="item-info">
            <h3>${prediag.itemAgendamento}</h3>
            <p>${prediag.diagnosticos.length} diagnóstico(s) listado(s)</p>
            <span class="item-badge">${ageLabel}</span>
          </div>
          <div class="item-actions">
            <button class="btn-action btn-action-edit" data-idx="${origIndex}" title="Editar">✏️</button>
            <button class="btn-action btn-action-delete" data-idx="${origIndex}" title="Excluir">❌</button>
          </div>
        `;
        listPrediag.appendChild(card);
      });

      listPrediag.querySelectorAll('.btn-action-edit').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = btn.getAttribute('data-idx');
          preencherEditPrediag(idx, prediags[idx]);
        });
      });

      listPrediag.querySelectorAll('.btn-action-delete').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = btn.getAttribute('data-idx');
          if (confirm(`Deseja excluir o pré diagnóstico de "${prediags[idx].itemAgendamento}"?`)) {
            excluirPrediag(idx, prediags);
          }
        });
      });
    });
  }

  function preencherEditPrediag(idx, prediag) {
    formPrediag.classList.add('open');
    btnTogglePrediag.textContent = 'Fechar';
    btnTogglePrediag.className = 'btn btn-danger btn-toggle-form';

    prediagItem.value = prediag.itemAgendamento;
    prediagMin.value = prediag.idadeMin !== undefined ? prediag.idadeMin : '';
    prediagMax.value = prediag.idadeMax !== undefined ? prediag.idadeMax : '';
    prediagLista.value = prediag.diagnosticos.join('\n');
    editPrediagIdx.value = idx;
    btnSalvarPrediag.textContent = 'Salvar Alterações';
  }

  btnSalvarPrediag.addEventListener('click', (e) => {
    e.preventDefault();
    const item = prediagItem.value.trim().toUpperCase();
    const limites = lerLimitesIdade(prediagMin, prediagMax);
    const listaText = prediagLista.value.trim();
    const idx = editPrediagIdx.value;

    if (limites.erro) {
      alert(limites.erro);
      return;
    }

    if (!item || !listaText) {
      alert('Item de agendamento e lista de diagnósticos são obrigatórios.');
      return;
    }

    const diagnosticos = listaText.split('\n').map(d => d.trim().toUpperCase()).filter(d => d !== '');

    chrome.storage.local.get('prediagnosticosCustomizados', (data) => {
      const prediags = data.prediagnosticosCustomizados || [];
      const novoPrediag = {
        itemAgendamento: item,
        diagnosticos: diagnosticos
      };

      if (limites.idadeMin !== undefined) novoPrediag.idadeMin = limites.idadeMin;
      if (limites.idadeMax !== undefined) novoPrediag.idadeMax = limites.idadeMax;

      if (idx === '') {
        prediags.push(novoPrediag);
      } else {
        prediags[idx] = novoPrediag;
      }

      chrome.storage.local.set({ prediagnosticosCustomizados: prediags }, () => {
        resetFormPrediag();
        formPrediag.classList.remove('open');
        btnTogglePrediag.textContent = '+ Novo';
        btnTogglePrediag.className = 'btn btn-success btn-toggle-form';
        renderPrediag();
      });
    });
  });

  function excluirPrediag(idx, prediags) {
    prediags.splice(idx, 1);
    chrome.storage.local.set({ prediagnosticosCustomizados: prediags }, () => {
      renderPrediag();
    });
  }

  searchPrediag.addEventListener('input', renderPrediag);


  // ============================================
  // TAB 5: CIDS
  // ============================================
  const btnToggleCid = document.getElementById('btn-toggle-cid');
  const formCid = document.getElementById('form-cid');
  const listCids = document.getElementById('list-cids');
  const searchCid = document.getElementById('search-cid');

  const cidCodigo = document.getElementById('cid-codigo');
  const cidMin = document.getElementById('cid-min');
  const cidMax = document.getElementById('cid-max');
  const cidExato = document.getElementById('cid-exato');
  const cidMsg = document.getElementById('cid-msg');
  const btnSalvarCid = document.getElementById('btn-salvar-cid');
  const btnCancelarCid = document.getElementById('btn-cancelar-cid');
  const editCidIdx = document.getElementById('edit-cid-idx');

  btnToggleCid.addEventListener('click', () => {
    formCid.classList.toggle('open');
    if (formCid.classList.contains('open')) {
      btnToggleCid.textContent = 'Fechar';
      btnToggleCid.className = 'btn btn-danger btn-toggle-form';
      resetFormCid();
    } else {
      btnToggleCid.textContent = '+ Novo CID';
      btnToggleCid.className = 'btn btn-success btn-toggle-form';
    }
  });

  btnCancelarCid.addEventListener('click', (e) => {
    e.preventDefault();
    formCid.classList.remove('open');
    btnToggleCid.textContent = '+ Novo CID';
    btnToggleCid.className = 'btn btn-success btn-toggle-form';
    resetFormCid();
  });

  function resetFormCid() {
    cidCodigo.value = '';
    cidMin.value = '';
    cidMax.value = '';
    cidExato.checked = true;
    cidMsg.value = '';
    editCidIdx.value = '';
    btnSalvarCid.textContent = 'Salvar';
  }

  function renderCIDs() {
    const query = searchCid.value.toLowerCase().trim();
    chrome.storage.local.get('cidsCustomizados', (data) => {
      const cids = data.cidsCustomizados || [];
      listCids.innerHTML = '';

      const filtered = cids
        .map((cid, origIndex) => ({ cid, origIndex }))
        .filter(({ cid }) =>
          cid.valorEsperado.toLowerCase().includes(query) ||
          (cid.mensagem || '').toLowerCase().includes(query)
        );

      if (filtered.length === 0) {
        listCids.innerHTML = `<div style="text-align:center; padding:20px; font-size:12px; color:#94a3b8;">Nenhum CID encontrado.</div>`;
        return;
      }

      filtered.forEach(({ cid, origIndex }) => {
        const ageLabel = formatarBadgeIdade(cid);
        const msgResumo = (cid.mensagem || '').replace(/\n/g, ' ') || 'Apenas limite de idade';

        const card = document.createElement('div');
        card.className = 'item-card';
        card.innerHTML = `
          <div class="item-info">
            <h3>${cid.valorEsperado}</h3>
            <p>${msgResumo}</p>
            <span class="item-badge">${ageLabel}</span>
            <span class="item-badge item-badge-warning">${cid.correspondenciaExata ? 'Exato' : 'Contém'}</span>
          </div>
          <div class="item-actions">
            <button class="btn-action btn-action-edit" data-idx="${origIndex}" title="Editar">✏️</button>
            <button class="btn-action btn-action-delete" data-idx="${origIndex}" title="Excluir">❌</button>
          </div>
        `;
        listCids.appendChild(card);
      });

      listCids.querySelectorAll('.btn-action-edit').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = btn.getAttribute('data-idx');
          preencherEditCid(idx, cids[idx]);
        });
      });

      listCids.querySelectorAll('.btn-action-delete').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = btn.getAttribute('data-idx');
          if (confirm(`Deseja excluir o CID/Regra "${cids[idx].valorEsperado}"?`)) {
            excluirCid(idx, cids);
          }
        });
      });
    });
  }

  function preencherEditCid(idx, cid) {
    formCid.classList.add('open');
    btnToggleCid.textContent = 'Fechar';
    btnToggleCid.className = 'btn btn-danger btn-toggle-form';

    cidCodigo.value = cid.valorEsperado;
    cidMin.value = cid.idadeMin !== undefined ? cid.idadeMin : '';
    cidMax.value = cid.idadeMax !== undefined ? cid.idadeMax : '';
    cidExato.checked = cid.correspondenciaExata === true;
    cidMsg.value = cid.mensagem || '';
    editCidIdx.value = idx;
    btnSalvarCid.textContent = 'Salvar Alterações';
  }

  btnSalvarCid.addEventListener('click', (e) => {
    e.preventDefault();
    const codigo = cidCodigo.value.trim().toUpperCase();
    const limites = lerLimitesIdade(cidMin, cidMax);
    const exato = cidExato.checked;
    const mensagem = cidMsg.value.trim().toUpperCase();
    const idx = editCidIdx.value;

    if (limites.erro) {
      alert(limites.erro);
      return;
    }

    const temLimiteIdade = limites.idadeMin !== undefined || limites.idadeMax !== undefined;
    if (!codigo || (!mensagem && !temLimiteIdade)) {
      alert('Informe o código/termo do CID e a mensagem de aviso (ou um limite de idade).');
      return;
    }

    chrome.storage.local.get('cidsCustomizados', (data) => {
      const cids = data.cidsCustomizados || [];
      const novoCid = {
        seletor: "select, input, textarea",
        valorEsperado: codigo,
        mensagem: mensagem,
        correspondenciaExata: exato
      };

      if (limites.idadeMin !== undefined) novoCid.idadeMin = limites.idadeMin;
      if (limites.idadeMax !== undefined) novoCid.idadeMax = limites.idadeMax;

      if (idx === '') {
        cids.push(novoCid);
      } else {
        cids[idx] = novoCid;
      }

      chrome.storage.local.set({ cidsCustomizados: cids }, () => {
        resetFormCid();
        formCid.classList.remove('open');
        btnToggleCid.textContent = '+ Novo CID';
        btnToggleCid.className = 'btn btn-success btn-toggle-form';
        renderCIDs();
      });
    });
  });

  function excluirCid(idx, cids) {
    cids.splice(idx, 1);
    chrome.storage.local.set({ cidsCustomizados: cids }, () => {
      renderCIDs();
    });
  }

  searchCid.addEventListener('input', renderCIDs);


  // ============================================
  // STORAGE LISTENER & FIRST RENDER
  // ============================================
  if (typeof chrome !== 'undefined' && chrome.storage) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local') {
        if (changes.medicosCustomizados) {
          renderMedicos();
        }
        if (changes.procedimentosCustomizados) {
          renderProcedimentos();
        }
        if (changes.cidsCustomizados) {
          renderCIDs();
        }
        if (changes.prediagnosticosCustomizados) {
          renderPrediag();
        }
      }
    });
  }

  // ============================================
  // IMPORTAÇÃO / EXPORTAÇÃO
  // ============================================
  function exportarDados(dados, nomeArquivo) {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(dados, null, 2));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", nomeArquivo + ".json");
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  }

  function setupImportExport(btnExportId, btnImportId, fileInputId, storageKey, duplicateCheckFn, renderFn) {
    const btnExport = document.getElementById(btnExportId);
    const btnImport = document.getElementById(btnImportId);
    const fileInput = document.getElementById(fileInputId);

    if (!btnExport || !btnImport || !fileInput) return;

    btnExport.addEventListener('click', () => {
      chrome.storage.local.get(storageKey, (data) => {
        const items = data[storageKey] || [];
        exportarDados(items, storageKey);
        mostrarMensagemOk('Exportação concluída!');
      });
    });

    btnImport.addEventListener('click', () => {
      fileInput.click();
    });

    fileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const importedItems = JSON.parse(event.target.result);
          if (!Array.isArray(importedItems)) {
            alert("Formato de arquivo inválido. O arquivo deve conter uma lista (array) de itens.");
            return;
          }

          const substituir = confirm("Deseja SUBSTITUIR a base atual?\n\n[OK] = Substituir toda a base existente\n[Cancelar] = Apenas adicionar/mesclar os itens novos (ignorando duplicatas)");

          chrome.storage.local.get(storageKey, (data) => {
            let currentItems = data[storageKey] || [];
            
            const toUpperRecursive = (obj) => {
              if (typeof obj === 'string') return obj.toUpperCase();
              if (Array.isArray(obj)) return obj.map(toUpperRecursive);
              if (typeof obj === 'object' && obj !== null) {
                const newObj = {};
                for (let key in obj) {
                  newObj[key] = toUpperRecursive(obj[key]);
                }
                return newObj;
              }
              return obj;
            };

            const processedItems = importedItems.map(toUpperRecursive);

            if (substituir) {
              currentItems = processedItems;
            } else {
              processedItems.forEach(importItem => {
                const isDuplicate = currentItems.some(currItem => duplicateCheckFn(currItem, importItem));
                if (!isDuplicate) {
                  currentItems.push(importItem);
                }
              });
            }

            chrome.storage.local.set({ [storageKey]: currentItems }, () => {
              mostrarMensagemOk('Importação concluída com sucesso!');
              renderFn();
            });
          });
        } catch (err) {
          alert("Erro ao ler o arquivo JSON: " + err.message);
        }
        fileInput.value = '';
      };
      reader.readAsText(file);
    });
  }

  // ============================================
  // BACKUP GLOBAL (HEADER)
  // ============================================
  const btnExportGlobal = document.getElementById('btn-export-global');
  if (btnExportGlobal) {
    btnExportGlobal.addEventListener('click', () => {
      chrome.storage.local.get(['medicosCustomizados', 'procedimentosCustomizados', 'cidsCustomizados', 'prediagnosticosCustomizados'], (data) => {
        const payload = {
          medicosCustomizados: data.medicosCustomizados || [],
          procedimentosCustomizados: data.procedimentosCustomizados || [],
          cidsCustomizados: data.cidsCustomizados || [],
          prediagnosticosCustomizados: data.prediagnosticosCustomizados || []
        };
        exportarDados(payload, 'cmce_booster_backup_global');
        mostrarMensagemOk('Backup Global Exportado!');
      });
    });
  }

  const btnImportGlobal = document.getElementById('btn-import-global');
  const fileInputGlobal = document.getElementById('file-import-global');
  if (btnImportGlobal && fileInputGlobal) {
    btnImportGlobal.addEventListener('click', () => fileInputGlobal.click());

    fileInputGlobal.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const importedData = JSON.parse(event.target.result);
          
          if (!importedData.medicosCustomizados && !importedData.procedimentosCustomizados && !importedData.cidsCustomizados && !importedData.prediagnosticosCustomizados) {
            alert("Formato de backup global inválido.");
            return;
          }

          const substituir = confirm("Deseja SUBSTITUIR a base global atual por este backup?\n\n[OK] = Substituir tudo\n[Cancelar] = Mesclar com os dados existentes");

          const toUpperRecursive = (obj) => {
            if (typeof obj === 'string') return obj.toUpperCase();
            if (Array.isArray(obj)) return obj.map(toUpperRecursive);
            if (typeof obj === 'object' && obj !== null) {
              const newObj = {};
              for (let key in obj) {
                newObj[key] = toUpperRecursive(obj[key]);
              }
              return newObj;
            }
            return obj;
          };

          const processedData = toUpperRecursive(importedData);

          chrome.storage.local.get(['medicosCustomizados', 'procedimentosCustomizados', 'cidsCustomizados', 'prediagnosticosCustomizados'], (currentData) => {
            const newData = {};

            const mergeArrays = (key, duplicateCheckFn) => {
              const currentArr = currentData[key] || [];
              const importedArr = processedData[key] || [];

              if (substituir) {
                newData[key] = importedArr;
              } else {
                const merged = [...currentArr];
                importedArr.forEach(importItem => {
                  if (!merged.some(currItem => duplicateCheckFn(currItem, importItem))) {
                    merged.push(importItem);
                  }
                });
                newData[key] = merged;
              }
            };

            const mesmaRegra = (a, b) =>
              a.valorEsperado === b.valorEsperado &&
              (a.mensagem || '') === (b.mensagem || '') &&
              a.idadeMin === b.idadeMin &&
              a.idadeMax === b.idadeMax;

            const mesmoPrediag = (a, b) =>
              a.itemAgendamento === b.itemAgendamento &&
              a.idadeMin === b.idadeMin &&
              a.idadeMax === b.idadeMax;

            mergeArrays('medicosCustomizados', (a, b) => a.nome === b.nome && a.crm === b.crm);
            mergeArrays('procedimentosCustomizados', mesmaRegra);
            mergeArrays('cidsCustomizados', mesmaRegra);
            mergeArrays('prediagnosticosCustomizados', mesmoPrediag);

            chrome.storage.local.set(newData, () => {
              mostrarMensagemOk('Backup Global Importado!');
              renderMedicos();
              renderProcedimentos();
              renderCIDs();
              renderPrediag();
            });
          });

        } catch (err) {
          alert("Erro ao ler o arquivo de backup: " + err.message);
        }
        fileInputGlobal.value = '';
      };
      reader.readAsText(file);
    });
  }

  const mesmoItemRegra = (a, b) =>
    a.valorEsperado === b.valorEsperado &&
    (a.mensagem || '') === (b.mensagem || '') &&
    a.idadeMin === b.idadeMin &&
    a.idadeMax === b.idadeMax;

  setupImportExport('btn-export-medico', 'btn-import-medico', 'file-import-medico', 'medicosCustomizados', 
    (a, b) => a.nome === b.nome && a.crm === b.crm, renderMedicos);
    
  setupImportExport('btn-export-proc', 'btn-import-proc', 'file-import-proc', 'procedimentosCustomizados', 
    mesmoItemRegra, renderProcedimentos);
    
  setupImportExport('btn-export-cid', 'btn-import-cid', 'file-import-cid', 'cidsCustomizados', 
    mesmoItemRegra, renderCIDs);

  setupImportExport('btn-export-prediag', 'btn-import-prediag', 'file-import-prediag', 'prediagnosticosCustomizados', 
    (a, b) => a.itemAgendamento === b.itemAgendamento && a.idadeMin === b.idadeMin && a.idadeMax === b.idadeMax, renderPrediag);

  // Render inicial após pequeno delay para garantir que os scripts de banco inicializaram
  setTimeout(() => {
    renderMedicos();
    renderProcedimentos();
    renderCIDs();
    renderPrediag();
  }, 100);

  // ============================================
  // EXTRATOR IA
  // ============================================
  const extratorPdfInput = document.getElementById('extrator-pdf-input');
  const btnSelecionarPdf = document.getElementById('btn-selecionar-pdf');
  const extratorLoading = document.getElementById('extrator-loading');
  const extratorErro = document.getElementById('extrator-erro');
  const extratorResultados = document.getElementById('extrator-resultados');
  const botoesExtrator = document.getElementById('botoes-extrator');

  // Recupera dados extraídos caso o usuário tenha fechado e aberto o popup
  chrome.storage.local.get('extratorDados', (data) => {
    if (data.extratorDados) {
      renderizarBotoesIA(data.extratorDados);
    }
  });

  if (btnSelecionarPdf && extratorPdfInput) {
    btnSelecionarPdf.addEventListener('click', () => extratorPdfInput.click());

    extratorPdfInput.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      extratorLoading.style.display = 'block';
      extratorErro.style.display = 'none';
      extratorResultados.style.display = 'none';
      botoesExtrator.innerHTML = '';

      const formData = new FormData();
      formData.append('pdf', file);

      try {
        const response = await fetch('http://127.0.0.1:5000/extrair', {
          method: 'POST',
          body: formData
        });

        if (!response.ok) throw new Error('Falha na API: ' + response.statusText);
        const dados = await response.json();

        // Salva os dados localmente para quando o usuário fechar/abrir o popup
        chrome.storage.local.set({ extratorDados: dados }, () => {
          renderizarBotoesIA(dados);
        });
      } catch (err) {
        extratorErro.textContent = 'Erro ao processar: Servidor Python está rodando na porta 5000?';
        extratorErro.style.display = 'block';
      } finally {
        extratorLoading.style.display = 'none';
        extratorPdfInput.value = '';
      }
    });
  }

  function renderizarBotoesIA(dados) {
    extratorResultados.style.display = 'flex';
    
    function criarBotao(label, actionName, valorStr) {
      const btn = document.createElement('button');
      btn.textContent = label;
      btn.style.cssText = `
        padding: 6px 10px;
        background: #f8f9fa;
        color: #333;
        border: 1px solid #ccc;
        border-radius: 4px;
        cursor: pointer;
        font-size: 12px;
        text-align: left;
        transition: background 0.2s;
        margin-bottom: 4px;
        width: 100%;
      `;
      btn.onmouseover = () => btn.style.background = '#e9ecef';
      btn.onmouseout = () => btn.style.background = '#f8f9fa';
      
      btn.onclick = () => {
        chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
          if (tabs[0]) {
            chrome.tabs.sendMessage(tabs[0].id, { action: actionName, valor: valorStr });
            mostrarMensagemOk('Preenchendo...');
          }
        });
      };
      return btn;
    }

    if (dados.cpf_cns) {
      const isCpf = dados.cpf_cns.replace(/\D/g, '').length <= 11;
      const rotulo = isCpf ? 'Inserir CPF: ' : 'Inserir CNS: ';
      botoesExtrator.appendChild(criarBotao(rotulo + dados.cpf_cns, 'inserir_cpf', dados.cpf_cns));
    }
    if (dados.nome_cidadao) {
      botoesExtrator.appendChild(criarBotao('Inserir Nome: ' + dados.nome_cidadao, 'inserir_nome', dados.nome_cidadao));
    }
    if (dados.data_nascimento) {
      botoesExtrator.appendChild(criarBotao('Inserir Nascimento: ' + dados.data_nascimento, 'inserir_data', dados.data_nascimento));
    }
    if (dados.cid10) {
      const codigoCid = dados.cid10.split(' - ')[0].trim();
      botoesExtrator.appendChild(criarBotao('Inserir CID: ' + codigoCid, 'inserir_cid', codigoCid));
    }
    if (dados.profissional) {
      const profTexto = dados.profissional + (dados.crm ? ' - ' + dados.crm : '');
      botoesExtrator.appendChild(criarBotao('Inserir Profissional: ' + profTexto, 'inserir_profissional', {
          nome: dados.profissional,
          crm: dados.crm
      }));
    }
    if (dados.motivo) {
      botoesExtrator.appendChild(criarBotao('Inserir Motivo (Preenche ambos)', 'inserir_motivo', dados.motivo));
    }
  }
});
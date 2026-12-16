// ============================================
// PRÉ DIAGNÓSTICOS
// ============================================
function verificarPreDiagnosticos() {
  if (typeof isFuncionalidadeAtiva === 'function' && !isFuncionalidadeAtiva('preDiagnosticos')) {
    const btnPrediagExistente = document.getElementById('cmce-prediag-btn');
    if (btnPrediagExistente) btnPrediagExistente.remove();
    const modalExistente = document.getElementById('cmce-prediag-modal');
    if (modalExistente) modalExistente.remove();
    return;
  }

  const inputItem = document.querySelector('mvcommons-autocomplete[formcontrolname="itemAgendamento"] input') || 
                    document.querySelector('input[formcontrolname="itemAgendamento"]') ||
                    document.querySelector('p-inputmask[formcontrolname="itemAgendamento"] input');
  
  const hipoteseTextarea = document.querySelector('textarea[controllabel="Hipótese Diagnóstica"]');
  if (!hipoteseTextarea) return;

  let matchPrediag = null;
  if (inputItem && inputItem.value) {
    const valorItem = inputItem.value.trim().toUpperCase();
    if (valorItem.length >= 3) {
      const idadePaciente = typeof obterIdadeDoPaciente === 'function' ? obterIdadeDoPaciente() : null;
      matchPrediag = prediagnosticosGlobais.find(p => {
        const ag = p.itemAgendamento.toUpperCase();
        if (valorItem !== ag) return false;

        const temMin = p.idadeMin !== undefined && p.idadeMin !== null && p.idadeMin !== '';
        const temMax = p.idadeMax !== undefined && p.idadeMax !== null && p.idadeMax !== '';
        if ((temMin || temMax) && idadePaciente !== null) {
          if (temMin && idadePaciente < Number(p.idadeMin)) return false;
          if (temMax && idadePaciente > Number(p.idadeMax)) return false;
        }
        return true;
      });
    }
  }

  let btnPrediag = document.getElementById('cmce-prediag-btn');

  if (matchPrediag) {
    if (!btnPrediag) {
      btnPrediag = document.createElement('div');
      btnPrediag.id = 'cmce-prediag-btn';
      btnPrediag.className = 'cmce-prediag-btn';
      btnPrediag.title = 'Adicionar Pré Diagnóstico';
      btnPrediag.textContent = 'HD';
      const parent = hipoteseTextarea.parentElement;
      if (getComputedStyle(parent).position === 'static') {
        parent.style.position = 'relative';
      }
      parent.appendChild(btnPrediag);
    }

    btnPrediag.onclick = (e) => {
      e.stopPropagation();
      e.preventDefault();
      abrirModalPreDiagnosticos(matchPrediag.diagnosticos);
    };
  } else {
    if (btnPrediag) {
      btnPrediag.remove();
    }
  }
}

function abrirModalPreDiagnosticos(diagnosticos) {
  let modal = document.getElementById('cmce-prediag-modal');
  if (modal) modal.remove();

  modal = document.createElement('div');
  modal.id = 'cmce-prediag-modal';
  modal.className = 'cmce-prediag-modal';

  const header = document.createElement('div');
  header.className = 'cmce-card-header';

  const tituloWrap = document.createElement('div');
  tituloWrap.className = 'cmce-card-titulo-wrap';

  const badge = document.createElement('span');
  badge.className = 'cmce-card-badge cmce-badge-success';
  badge.textContent = 'HD';

  const spanTitle = document.createElement('strong');
  spanTitle.textContent = 'Pré-Diagnósticos';

  tituloWrap.appendChild(badge);
  tituloWrap.appendChild(spanTitle);

  const btnClose = document.createElement('button');
  btnClose.type = 'button';
  btnClose.className = 'cmce-card-fechar';
  btnClose.textContent = '×';
  btnClose.title = 'Fechar';
  btnClose.onclick = () => modal.remove();

  header.appendChild(tituloWrap);
  header.appendChild(btnClose);

  const list = document.createElement('div');
  list.className = 'cmce-prediag-list';

  diagnosticos.forEach(diag => {
    const diagUpper = diag.toUpperCase();
    const item = document.createElement('div');
    item.className = 'cmce-prediag-item';
    item.textContent = diagUpper;
    item.onclick = () => {
      const hipotese = document.querySelector('textarea[controllabel="Hipótese Diagnóstica"]');
      if (hipotese) {
        hipotese.focus();
        const nativeTextAreaValueSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
        const espaco = hipotese.value ? '\n' : '';
        nativeTextAreaValueSetter.call(hipotese, hipotese.value + espaco + diagUpper);
        hipotese.dispatchEvent(new Event('input', { bubbles: true }));
        hipotese.dispatchEvent(new Event('change', { bubbles: true }));
      }
      modal.remove();
    };
    list.appendChild(item);
  });

  modal.appendChild(header);
  modal.appendChild(list);
  document.body.appendChild(modal);
  if (typeof habilitarArrastoPopup === 'function') {
    habilitarArrastoPopup(modal, header, 'prediagModal');
  }
}

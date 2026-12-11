// ============================================
// DETECÇÃO DE SESSÃO EXPIRADA NO SISREG
// ============================================
(function () {
  if (window.__cmceSisregSessionMonitorAtivo) return;
  window.__cmceSisregSessionMonitorAtivo = true;

  const COOLDOWN_MS = 15000;
  const CHAVE_COOLDOWN = 'cmceSisregUltimaReconexao';

  function normalizarTexto(texto) {
    return (texto || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isElementoVisivel(el) {
    if (!el || !el.isConnected) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    return el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0;
  }

  function isTelaLogin(doc) {
    if (!doc) return false;
    const formLogin = doc.querySelector('form[name="formLogin"]');
    const usuarioInput = doc.getElementById('usuario') || doc.querySelector('form[name="formLogin"] input[name="usuario"]');
    const senhaInput = doc.getElementById('senha') || doc.querySelector('form[name="formLogin"] input[name="senha"]');
    const btnEntrar = doc.querySelector('form[name="formLogin"] input[name="entrar"], form[name="formLogin"] input.form-button, form[name="formLogin"] input[type="submit"], form[name="formLogin"] button[type="submit"]');
    return Boolean(formLogin && usuarioInput && senhaInput && btnEntrar);
  }

  function isShellPrincipal(doc) {
    if (!doc) return false;
    const fMain = doc.getElementById('f_main') || doc.querySelector('iframe[name="f_principal"]');
    const menuRapido = doc.getElementById('menuRapido');
    const detalheUsuario = doc.getElementById('detalheUsuario');
    return Boolean(fMain && (menuRapido || detalheUsuario));
  }

  function encontrarBotaoVoltarLogin(doc) {
    if (!doc) return null;
    const candidatos = Array.from(
      doc.querySelectorAll('button, input[type="button"], input[type="submit"], a[href], a[onclick]')
    );
    if (candidatos.length === 0) return null;

    let melhor = null;
    let melhorPontuacao = 0;

    for (const el of candidatos) {
      if (!isElementoVisivel(el)) continue;

      const rotuloBruto = el.tagName === 'INPUT'
        ? (el.value || el.title || el.getAttribute('aria-label') || '')
        : (el.innerText || el.textContent || el.title || el.getAttribute('aria-label') || '');
      const rotulo = normalizarTexto(rotuloBruto);
      const href = (el.getAttribute('href') || '').trim();
      const hrefNorm = href.toLowerCase();
      const onclick = (el.getAttribute('onclick') || '').toLowerCase();

      let pontuacao = 0;

      if (/(pagina\s*inicial|voltar|retornar|login|entrar|reconectar|inicio)/.test(rotulo)) {
        pontuacao += 10;
      } else if (/(ok|continuar|clique\s*aqui|clicar\s*aqui|acessar)/.test(rotulo)) {
        pontuacao += 5;
      }

      if (hrefNorm === '/' || hrefNorm === '/cgi-bin/index' || hrefNorm === '/index.html' || /logout|login/.test(hrefNorm)) {
        pontuacao += 5;
      }

      if (/_top|top\.location|parent\.location|\/cgi-bin\/index|['"]\/['"]|logout/.test(onclick)) {
        pontuacao += 5;
      }

      if (/(contato|suporte|ajuda|api|manual|cancelar)/.test(rotulo) || hrefNorm.startsWith('mailto:') || /^https?:\/\//.test(hrefNorm) && !hrefNorm.includes('sisregiii.saude.gov.br')) {
        pontuacao -= 20;
      }

      if (pontuacao > melhorPontuacao) {
        melhorPontuacao = pontuacao;
        melhor = el;
      }
    }

    if (melhor) return melhor;

    const botoesSimples = candidatos.filter((el) => {
      if (!isElementoVisivel(el)) return false;
      return el.tagName === 'BUTTON' || el.tagName === 'INPUT';
    });
    if (botoesSimples.length === 1) {
      return botoesSimples[0];
    }

    return null;
  }

  function isTelaSessaoExpirada(doc) {
    if (!doc || !doc.body) return false;
    if (isTelaLogin(doc)) return false;
    if (isShellPrincipal(doc)) return false;
    if (doc.querySelector('input[name="nu_cns"]') && doc.querySelector('input[name="btn_pesquisar"]')) {
      return false;
    }

    const texto = normalizarTexto(doc.body.innerText || doc.body.textContent || '');
    if (!texto) return false;

    const matchExpiracao = /(sessao\s+(expirad[ao]|encerrada|finalizada|invalid[ao]|nao\s+encontrada)|tempo\s+(de\s+)?(sessao|inatividade|limite)\s*(expirad|esgotad|excedid)?|por\s+inatividade|usuario\s+nao\s+autenticado|nao\s+esta\s+logado|faca\s+(o\s+)?login\s+novamente|realize\s+(o\s+)?login\s+novamente|efetue\s+(o\s+)?login\s+novamente|efetuar\s+(o\s+)?login\s+novamente|acesso\s+expirado)/.test(texto);
    const matchVoltarLogin = texto.length < 1500 &&
      /(voltar|retornar|clique).{0,45}(pagina\s+inicial|inicio|tela\s+de\s+login|login)/.test(texto) &&
      /(login|sessao|autentic|inativ|expir)/.test(texto);

    if (!matchExpiracao && !matchVoltarLogin) return false;

    return Boolean(encontrarBotaoVoltarLogin(doc));
  }

  function podeTentarReconexaoAgora() {
    try {
      const ultimo = Number(sessionStorage.getItem(CHAVE_COOLDOWN) || '0');
      if (Date.now() - ultimo < COOLDOWN_MS) return false;
      sessionStorage.setItem(CHAVE_COOLDOWN, String(Date.now()));
      return true;
    } catch (e) {
      return true;
    }
  }

  function verificarTelaAtual() {
    // Se a tela de login abriu presa dentro de um iframe, sobe para a janela principal
    if (window !== window.top && isTelaLogin(document)) {
      chrome.storage.local.get(['sisregCredenciais', 'sisregAutoLogin'], (data) => {
        if (data.sisregAutoLogin === false) return;
        if (!data.sisregCredenciais || !data.sisregCredenciais.usuario || !data.sisregCredenciais.senha) return;
        if (!podeTentarReconexaoAgora()) return;
        window.top.location.href = '/';
      });
      return;
    }

    if (!isTelaSessaoExpirada(document)) return;

    chrome.storage.local.get(['sisregCredenciais', 'sisregAutoLogin'], (data) => {
      if (data.sisregAutoLogin === false) return;
      if (!data.sisregCredenciais || !data.sisregCredenciais.usuario || !data.sisregCredenciais.senha) return;

      chrome.runtime.sendMessage({ action: 'verificarOperacaoSisregEmAndamento' }, (resp) => {
        if (chrome.runtime.lastError) return;
        if (resp && resp.emAndamento) return;
        if (!podeTentarReconexaoAgora()) return;

        const botao = encontrarBotaoVoltarLogin(document);
        if (botao) {
          console.log('CMCE BOOSTER - Sessão expirada no SISREG detectada; clicando para voltar ao login.');
          botao.click();
        }
      });
    });
  }

  verificarTelaAtual();

  if (document.body) {
    let debounceTimer = null;
    const observer = new MutationObserver(() => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(verificarTelaAtual, 250);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
})();

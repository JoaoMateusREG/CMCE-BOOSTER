console.log('CMCE BOOSTER - Background script carregado');

// ============================================
// INICIALIZAÇÃO DA EXTENSÃO
// ============================================
chrome.runtime.onInstalled.addListener(() => {
  // Define o estado inicial da remoção de carregamento como ativado
  chrome.storage.local.set({ 'removerAtivo': true }, () => {
    chrome.contextMenus.create({
      id: "toggleRemover",
      title: "Desativar Remoção Automática",
      contexts: ["page"]
    });
  });
});

// ============================================
// MENU DE CONTEXTO PARA REMOÇÃO DE CARREGAMENTO
// ============================================
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "toggleRemover") {
    chrome.storage.local.get('removerAtivo', (data) => {
      const novoEstado = !data.removerAtivo;
      chrome.storage.local.set({ 'removerAtivo': novoEstado }, () => {
        const novoTitulo = novoEstado ? "Desativar Remoção Automática" : "Ativar Remoção Automática";
        chrome.contextMenus.update("toggleRemover", { title: novoTitulo });
        chrome.tabs.sendMessage(tab.id, { ativo: novoEstado });
        console.log('Remoção automática ' + (novoEstado ? 'ativada' : 'desativada') + ' via menu de contexto.');
      });
    });
  }
});

// Atualiza o título do menu de contexto quando a extensão é iniciada
chrome.runtime.onStartup.addListener(() => {
  chrome.storage.local.get('removerAtivo', (data) => {
    const tituloInicial = data.removerAtivo ? "Desativar Remoção Automática" : "Ativar Remoção Automática";
    chrome.contextMenus.update("toggleRemover", { title: tituloInicial });
  });
});

// ============================================
// GERENCIAMENTO DE ABA E LOGIN DO SISREG
// ============================================
const SISREG_URL = 'https://sisregiii.saude.gov.br/';
const SISREG_URL_PATTERN = '*://sisregiii.saude.gov.br/*';
const abasTentativaAutoLogin = new Set();
let sisregOperacaoEmAndamento = null;

async function marcarTentativaLoginAba(tabId) {
  abasTentativaAutoLogin.add(tabId);
  if (chrome.storage && chrome.storage.session) {
    try {
      const data = await chrome.storage.session.get('sisregTentativasLogin');
      const mapa = data.sisregTentativasLogin || {};
      mapa[String(tabId)] = Date.now();
      await chrome.storage.session.set({ sisregTentativasLogin: mapa });
    } catch (e) {}
  }
}

async function limparTentativaLoginAba(tabId) {
  abasTentativaAutoLogin.delete(tabId);
  if (chrome.storage && chrome.storage.session) {
    try {
      const data = await chrome.storage.session.get('sisregTentativasLogin');
      const mapa = data.sisregTentativasLogin || {};
      if (mapa[String(tabId)]) {
        delete mapa[String(tabId)];
        await chrome.storage.session.set({ sisregTentativasLogin: mapa });
      }
    } catch (e) {}
  }
}

async function abaJaTentouLogin(tabId) {
  if (abasTentativaAutoLogin.has(tabId)) return true;
  if (chrome.storage && chrome.storage.session) {
    try {
      const data = await chrome.storage.session.get('sisregTentativasLogin');
      const mapa = data.sisregTentativasLogin || {};
      if (mapa[String(tabId)]) {
        abasTentativaAutoLogin.add(tabId);
        return true;
      }
    } catch (e) {}
  }
  return false;
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  if (changes.sisregCredenciais) {
    abasTentativaAutoLogin.clear();
    if (chrome.storage && chrome.storage.session) {
      chrome.storage.session.remove('sisregTentativasLogin').catch(() => {});
    }
  }
  if (changes.removerAtivo) {
    const ativo = changes.removerAtivo.newValue !== false;
    const novoTitulo = ativo ? "Desativar Remoção Automática" : "Ativar Remoção Automática";
    chrome.contextMenus.update("toggleRemover", { title: novoTitulo }, () => void chrome.runtime.lastError);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  limparTentativaLoginAba(tabId);
});

async function focarAba(tab) {
  if (!tab) return;
  try {
    await chrome.tabs.update(tab.id, { active: true });
    if (tab.windowId !== undefined) {
      await chrome.windows.update(tab.windowId, { focused: true });
    }
  } catch (e) {
    console.warn('Não foi possível focar a aba do SISREG:', e);
  }
}

function aguardarAbaCarregar(tabId, timeoutMs = 30000) {
  return new Promise((resolve) => {
    let finalizado = false;
    let timer = null;

    function concluir(ok) {
      if (finalizado) return;
      finalizado = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
      if (timer) clearTimeout(timer);
      resolve(ok);
    }

    function onUpdated(updatedTabId, changeInfo) {
      if (updatedTabId === tabId && changeInfo.status === 'complete') {
        concluir(true);
      }
    }

    function onRemoved(removedTabId) {
      if (removedTabId === tabId) {
        concluir(false);
      }
    }

    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);
    timer = setTimeout(() => concluir(false), timeoutMs);

    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError || !tab) {
        concluir(false);
        return;
      }
      if (tab.status === 'complete' && tab.url && tab.url.startsWith('http')) {
        concluir(true);
      }
    });
  });
}

async function inspecionarEstadoSisreg(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        function norm(txt) {
          return (txt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
        }
        function docTemLogin(doc) {
          if (!doc) return false;
          const form = doc.querySelector('form[name="formLogin"]');
          const user = doc.getElementById('usuario') || doc.querySelector('form[name="formLogin"] input[name="usuario"]');
          const pass = doc.getElementById('senha') || doc.querySelector('form[name="formLogin"] input[name="senha"]');
          const btn = doc.querySelector('form[name="formLogin"] input[name="entrar"], form[name="formLogin"] input.form-button, form[name="formLogin"] input[type="submit"], form[name="formLogin"] button[type="submit"]');
          return Boolean(form && user && pass && btn);
        }
        function docTemSessaoExpirada(doc) {
          if (!doc || !doc.body) return false;
          if (docTemLogin(doc)) return false;
          if (doc.querySelector('input[name="nu_cns"]') && doc.querySelector('input[name="btn_pesquisar"]')) return false;
          const texto = norm(doc.body.innerText || doc.body.textContent || '');
          if (!texto) return false;
          const matchExp = /(sessao\s+(expirad[ao]|encerrada|finalizada|invalid[ao]|nao\s+encontrada)|tempo\s+(de\s+)?(sessao|inatividade|limite)\s*(expirad|esgotad|excedid)?|por\s+inatividade|usuario\s+nao\s+autenticado|nao\s+esta\s+logado|faca\s+(o\s+)?login\s+novamente|realize\s+(o\s+)?login\s+novamente|efetue\s+(o\s+)?login\s+novamente|efetuar\s+(o\s+)?login\s+novamente|acesso\s+expirado)/.test(texto);
          const matchVoltar = texto.length < 1500 &&
            /(voltar|retornar|clique).{0,45}(pagina\s+inicial|inicio|tela\s+de\s+login|login)/.test(texto) &&
            /(login|sessao|autentic|inativ|expir)/.test(texto);
          if (!matchExp && !matchVoltar) return false;
          return Boolean(doc.querySelector('button, input[type="button"], input[type="submit"], a[href], a[onclick]'));
        }

        const formLogin = document.querySelector('form[name="formLogin"]');
        const logoutInput = document.querySelector('form[name="formLogin"] input[name="logout"]');
        const fMain = document.getElementById('f_main') || document.querySelector('iframe[name="f_principal"]');
        const linkConsultaCns = document.querySelector('a[href="/cgi-bin/cadweb50?standalone=1"]') || document.querySelector('a[href="/cgi-bin/cadweb50?url=/cgi-bin/marcar"]');
        const menuRapido = document.getElementById('menuRapido');
        const detalheUsuario = document.getElementById('detalheUsuario');

        const isLoginPage = docTemLogin(document);
        let iframeDoc = null;
        try {
          iframeDoc = fMain && fMain.contentDocument ? fMain.contentDocument : null;
        } catch (e) {}

        const isLoginInsideIframe = Boolean(iframeDoc && docTemLogin(iframeDoc));
        const isShell = Boolean(fMain && (menuRapido || detalheUsuario));
        const isSessionExpired = Boolean(
          (!isShell && docTemSessaoExpirada(document)) ||
          (iframeDoc && docTemSessaoExpirada(iframeDoc))
        );

        return {
          isLoginPage,
          isLoginInsideIframe,
          isSessionExpired,
          isLogoutPage: Boolean(logoutInput && logoutInput.value),
          isLoggedIn: Boolean(!isSessionExpired && !isLoginInsideIframe && (fMain || linkConsultaCns || (!formLogin && (menuRapido || detalheUsuario)))),
          hasFMain: Boolean(fMain),
          hasLinkMarcar: Boolean(linkConsultaCns),
          loginEnviadoNestaPagina: Boolean(document.documentElement && document.documentElement.dataset.cmceLoginEnviado === '1')
        };
      }
    });
    return (results && results[0] && results[0].result) || null;
  } catch (e) {
    console.warn('Erro ao inspecionar página do SISREG:', e);
    return null;
  }
}

async function acionarBotaoReconexaoSisreg(tabId, forcarNavegacaoTopo = false) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      args: [forcarNavegacaoTopo],
      func: (forcarTopo) => {
        function norm(txt) {
          return (txt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
        }
        function visivel(el) {
          if (!el || !el.isConnected) return false;
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          return el.offsetWidth > 0 || el.offsetHeight > 0 || el.getClientRects().length > 0;
        }
        function buscarBotaoReconexao(doc) {
          if (!doc) return null;
          const lista = Array.from(doc.querySelectorAll('button, input[type="button"], input[type="submit"], a[href], a[onclick]'));
          let melhor = null;
          let melhorPts = 0;
          for (const el of lista) {
            if (!visivel(el)) continue;
            const rotulo = norm(el.tagName === 'INPUT' ? (el.value || el.title || '') : (el.innerText || el.textContent || el.title || ''));
            const href = (el.getAttribute('href') || '').trim().toLowerCase();
            const onclick = (el.getAttribute('onclick') || '').toLowerCase();
            let pts = 0;
            if (/(pagina\s*inicial|voltar|retornar|login|entrar|reconectar|inicio)/.test(rotulo)) pts += 10;
            else if (/(ok|continuar|clique\s*aqui|clicar\s*aqui|acessar)/.test(rotulo)) pts += 5;
            if (href === '/' || href === '/cgi-bin/index' || href === '/index.html' || /logout|login/.test(href)) pts += 5;
            if (/_top|top\.location|parent\.location|\/cgi-bin\/index|['"]\/['"]|logout/.test(onclick)) pts += 5;
            if (/(contato|suporte|ajuda|api|manual|cancelar)/.test(rotulo) || href.startsWith('mailto:')) pts -= 20;
            if (pts > melhorPts) {
              melhorPts = pts;
              melhor = el;
            }
          }
          if (melhor) return melhor;
          const botoes = lista.filter((el) => visivel(el) && (el.tagName === 'BUTTON' || el.tagName === 'INPUT'));
          return botoes.length === 1 ? botoes[0] : null;
        }

        if (!forcarTopo) {
          const fMain = document.getElementById('f_main') || document.querySelector('iframe[name="f_principal"]');
          let iframeDoc = null;
          try {
            iframeDoc = fMain && fMain.contentDocument ? fMain.contentDocument : null;
          } catch (e) {}

          const btnIframe = buscarBotaoReconexao(iframeDoc);
          if (btnIframe) {
            btnIframe.click();
            return { clicado: true, origem: 'iframe' };
          }

          const isShell = Boolean(fMain && (document.getElementById('menuRapido') || document.getElementById('detalheUsuario')));
          if (!isShell) {
            const btnDoc = buscarBotaoReconexao(document);
            if (btnDoc) {
              btnDoc.click();
              return { clicado: true, origem: 'documento' };
            }
          }
        }

        const linkPrincipal = document.querySelector('#menuRapido a.item[href="/"], #menuRapido a.item[href="?logout=1"]');
        if (linkPrincipal) {
          linkPrincipal.click();
          return { clicado: true, origem: 'menu_principal' };
        }

        window.location.href = '/';
        return { clicado: true, origem: 'redirect_raiz' };
      }
    });
    return Boolean(results && results[0] && results[0].result && results[0].result.clicado);
  } catch (e) {
    console.warn('Erro ao acionar botão de reconexão do SISREG:', e);
    return false;
  }
}

async function aguardarTelaLoginSisreg(tabId, timeoutMs = 15000) {
  const inicio = Date.now();
  let tentouFallbackTopo = false;

  while (Date.now() - inicio < timeoutMs) {
    await new Promise((r) => setTimeout(r, 400));

    let tab;
    try {
      tab = await chrome.tabs.get(tabId);
    } catch (e) {
      return false;
    }
    if (!tab || tab.status !== 'complete') continue;

    const estado = await inspecionarEstadoSisreg(tabId);
    if (!estado) continue;

    if (estado.isLoginPage) {
      return true;
    }

    if (!tentouFallbackTopo && Date.now() - inicio >= 2500 && (estado.isLoginInsideIframe || estado.isSessionExpired || estado.hasFMain)) {
      tentouFallbackTopo = true;
      await acionarBotaoReconexaoSisreg(tabId, true);
    }
  }

  return false;
}

async function submeterLoginSisreg(tabId, usuario, senha) {
  await marcarTentativaLoginAba(tabId);
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: (user, pass) => {
      const usuarioInput = document.getElementById('usuario') || document.querySelector('form[name="formLogin"] input[name="usuario"]');
      const senhaInput = document.getElementById('senha') || document.querySelector('form[name="formLogin"] input[name="senha"]');
      const btnEntrar = document.querySelector('form[name="formLogin"] input[name="entrar"], form[name="formLogin"] input.form-button, form[name="formLogin"] input[type="submit"], form[name="formLogin"] button[type="submit"]');
      if (!usuarioInput || !senhaInput || !btnEntrar) return false;

      document.documentElement.dataset.cmceLoginEnviado = '1';

      usuarioInput.focus();
      usuarioInput.value = user;
      usuarioInput.dispatchEvent(new Event('input', { bubbles: true }));
      usuarioInput.dispatchEvent(new Event('change', { bubbles: true }));

      senhaInput.focus();
      senhaInput.value = pass;
      senhaInput.dispatchEvent(new Event('input', { bubbles: true }));
      senhaInput.dispatchEvent(new Event('change', { bubbles: true }));

      btnEntrar.click();
      return true;
    },
    args: [usuario, senha]
  });
  return Boolean(results && results[0] && results[0].result);
}

async function aguardarPosLoginSisreg(tabId, timeoutMs = 30000) {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    await new Promise((r) => setTimeout(r, 400));

    let tab;
    try {
      tab = await chrome.tabs.get(tabId);
    } catch (e) {
      return { ok: false, erro: 'Aba do SISREG foi fechada durante o login.' };
    }

    if (!tab || tab.status !== 'complete') {
      continue;
    }

    const estado = await inspecionarEstadoSisreg(tabId);
    if (!estado) {
      continue;
    }

    // Ainda está na mesma página de antes do submit terminar de navegar
    if (estado.loginEnviadoNestaPagina) {
      continue;
    }

    if (estado.isLoginPage) {
      return { ok: false, motivo: 'LOGIN_FALHOU', erro: 'Falha no login do SISREG. Verifique operador e senha na aba do SISREG.' };
    }

    if (estado.hasFMain || estado.hasLinkMarcar || estado.isLoggedIn) {
      await limparTentativaLoginAba(tabId);
      return { ok: true, tabId };
    }
  }

  return { ok: false, motivo: 'TIMEOUT', erro: 'Tempo esgotado aguardando resposta de login do SISREG.' };
}

function garantirSisregLogado({ abrirEmPrimeiroPlano = false, forcarReconexao = false } = {}) {
  if (sisregOperacaoEmAndamento) {
    return sisregOperacaoEmAndamento;
  }

  sisregOperacaoEmAndamento = (async () => {
    try {
      const storageData = await chrome.storage.local.get('sisregCredenciais');
      const credenciais = storageData.sisregCredenciais || null;
      const temCredenciais = Boolean(credenciais && credenciais.usuario && credenciais.senha);

      let tabs = await chrome.tabs.query({ url: SISREG_URL_PATTERN });
      let tab = tabs.length > 0 ? tabs[0] : null;

      if (!tab) {
        tab = await chrome.tabs.create({
          url: SISREG_URL,
          active: abrirEmPrimeiroPlano || !temCredenciais
        });
        const carregou = await aguardarAbaCarregar(tab.id, 30000);
        if (!carregou) {
          return { ok: false, erro: 'Não foi possível carregar a página do SISREG.' };
        }
        tab = await chrome.tabs.get(tab.id);
      } else {
        if (abrirEmPrimeiroPlano) {
          await focarAba(tab);
        }
        if (tab.status !== 'complete') {
          await aguardarAbaCarregar(tab.id, 30000);
          tab = await chrome.tabs.get(tab.id);
        }
      }

      let estado = await inspecionarEstadoSisreg(tab.id);
      if (!estado) {
        return { ok: false, erro: 'Não foi possível acessar a página do SISREG.' };
      }

      if (estado.isSessionExpired || estado.isLoginInsideIframe || (forcarReconexao && !estado.isLoginPage)) {
        if (!temCredenciais) {
          await focarAba(tab);
          return { ok: false, erro: 'Sessão do SISREG expirada e credenciais não configuradas. Salve seu operador e senha na extensão.' };
        }

        const clicado = await acionarBotaoReconexaoSisreg(tab.id, false);
        if (!clicado) {
          await focarAba(tab);
          return { ok: false, erro: 'Sessão do SISREG expirada. Não foi possível voltar à tela de login.' };
        }

        const chegouNoLogin = await aguardarTelaLoginSisreg(tab.id, 15000);
        if (!chegouNoLogin) {
          await focarAba(tab);
          return { ok: false, erro: 'Tempo esgotado aguardando a tela de login do SISREG.' };
        }

        estado = await inspecionarEstadoSisreg(tab.id);
        if (!estado) {
          return { ok: false, erro: 'Não foi possível acessar a página de login do SISREG.' };
        }
      }

      if (estado.isLoginPage) {
        if (!temCredenciais) {
          await focarAba(tab);
          return { ok: false, erro: 'Credenciais do SISREG não configuradas. Salve seu operador e senha na extensão.' };
        }

        const submetido = await submeterLoginSisreg(tab.id, credenciais.usuario, credenciais.senha);
        if (!submetido) {
          await focarAba(tab);
          return { ok: false, erro: 'Campos de login do SISREG não encontrados.' };
        }

        const resultadoLogin = await aguardarPosLoginSisreg(tab.id, 30000);
        if (!resultadoLogin.ok) {
          await focarAba(tab);
        }
        return resultadoLogin;
      }

      await limparTentativaLoginAba(tab.id);
      return { ok: true, tabId: tab.id };
    } catch (e) {
      return { ok: false, erro: e.message || 'Erro inesperado ao abrir/logar no SISREG.' };
    } finally {
      sisregOperacaoEmAndamento = null;
    }
  })();

  return sisregOperacaoEmAndamento;
}

// Login automático quando o usuário abre ou navega manualmente para a página de login do SISREG
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') return;
  if (!tab || !tab.url || !tab.url.startsWith(SISREG_URL)) return;
  if (sisregOperacaoEmAndamento) return;

  try {
    const data = await chrome.storage.local.get(['sisregCredenciais', 'sisregAutoLogin']);
    if (data.sisregAutoLogin === false) return;

    const credenciais = data.sisregCredenciais;
    if (!credenciais || !credenciais.usuario || !credenciais.senha) return;

    const estado = await inspecionarEstadoSisreg(tabId);
    if (!estado) return;

    if (!estado.isLoginPage) {
      await limparTentativaLoginAba(tabId);
      return;
    }

    if (estado.isLogoutPage || estado.loginEnviadoNestaPagina) return;
    if (await abaJaTentouLogin(tabId)) return;

    await submeterLoginSisreg(tabId, credenciais.usuario, credenciais.senha);
  } catch (e) {
    console.warn('Erro no login automático do SISREG:', e);
  }
});

// ============================================
// FUNCIONALIDADES DE BUSCA CNS/CPF
// ============================================
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request && request.target === 'offscreen') {
    return false;
  }

  if (request && request.action === 'verificarOperacaoSisregEmAndamento') {
    sendResponse({ emAndamento: Boolean(sisregOperacaoEmAndamento) });
    return false;
  }

  (async () => {
    try {
      if (request.action === 'abrirSisreg') {
        const sisreg = await garantirSisregLogado({ abrirEmPrimeiroPlano: true });
        sendResponse({ sucesso: sisreg.ok, erro: sisreg.erro || null });
        return;
      }

      let tabId = sender.tab ? sender.tab.id : null;
      if (!tabId) {
        const tabs = await chrome.tabs.query({ url: "*://regulador.saude.pe.gov.br/*" });
        if (tabs.length > 0) {
          tabId = tabs[0].id;
        }
      }
      
      if (!tabId) {
        console.error("Nenhuma aba do CMCE encontrada para receber o resultado.");
        sendResponse({ sucesso: false, erro: "Aba do CMCE não encontrada" });
        return;
      }
      
      if (request.action === 'buscarCNS') {
        const busca = await buscarNoSisregAsync(request.valor, 'cns', tabId);
        sendResponse({ sucesso: busca.sucesso, resultado: busca.resultado, erro: busca.erro || null });
      } else if (request.action === 'buscarCPF') {
        const busca = await buscarNoSisregAsync(request.valor, 'cpf', tabId);
        sendResponse({ sucesso: busca.sucesso, resultado: busca.resultado, erro: busca.erro || null });
      } else if (request.action === 'preencherCompleto') {
        const busca = await buscarDadosCompletos(request.valor, tabId);
        sendResponse({ sucesso: busca.sucesso, erro: busca.erro || null });
      } else {
        sendResponse({ sucesso: false });
      }
    } catch (e) {
      sendResponse({ sucesso: false, erro: e.message });
    }
  })();
  
  return true; // Mantém o canal de mensagem aberto
});

async function buscarNoSisregAsync(valor, tipo, tabCmceId, tentativa = 0) {
  const sisreg = await garantirSisregLogado({ abrirEmPrimeiroPlano: false });
  if (!sisreg.ok) {
    console.error('SISREG indisponível:', sisreg.erro);
    return { sucesso: false, resultado: null, erro: sisreg.erro };
  }

  const tabSisregId = sisreg.tabId;

  const results = await chrome.scripting.executeScript({
    target: { tabId: tabSisregId },
    func: (valor, tipoBusca) => {
      return new Promise((resolve) => {
        function norm(txt) {
          return (txt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
        }
        function docSessaoExpirada(doc) {
          if (!doc || !doc.body) return false;
          if (doc.querySelector('form[name="formLogin"] input[name="usuario"]')) return true;
          if (doc.querySelector('input[name="nu_cns"]') && doc.querySelector('input[name="btn_pesquisar"]')) return false;
          const texto = norm(doc.body.innerText || doc.body.textContent || '');
          if (!texto) return false;
          return /(sessao\s+(expirad[ao]|encerrada|finalizada|invalid[ao]|nao\s+encontrada)|tempo\s+(de\s+)?(sessao|inatividade|limite)\s*(expirad|esgotad|excedid)?|por\s+inatividade|usuario\s+nao\s+autenticado|nao\s+esta\s+logado|faca\s+(o\s+)?login\s+novamente|realize\s+(o\s+)?login\s+novamente|efetue\s+(o\s+)?login\s+novamente|efetuar\s+(o\s+)?login\s+novamente|acesso\s+expirado)/.test(texto) ||
            (texto.length < 1500 && /(voltar|retornar|clique).{0,45}(pagina\s+inicial|inicio|tela\s+de\s+login|login)/.test(texto) && /(login|sessao|autentic|inativ|expir)/.test(texto));
        }

        const iframe = document.getElementById('f_main') || document.querySelector('iframe[name="f_principal"]');
        const link = document.querySelector('a[href="/cgi-bin/cadweb50?standalone=1"]') || document.querySelector('a[href="/cgi-bin/cadweb50?url=/cgi-bin/marcar"]');

        if (link && iframe) {
          link.click();
          iframe.onload = function() {
            executarBusca();
            iframe.onload = null;
          };
        } else {
          executarBusca();
        }

        function executarBusca() {
          if (iframe && iframe.contentDocument) {
            const input = iframe.contentDocument.querySelector('input[name="nu_cns"]');
            const botao = iframe.contentDocument.querySelector('input[name="btn_pesquisar"]');

            if (input && botao) {
              input.value = valor;
              botao.click();

              let tentativas = 0;
              const maxTentativas = 40; // 20 segundos para conexões lentas do SISREG
              const intervalo = setInterval(() => {
                tentativas++;
                let docAtual = null;
                try {
                  docAtual = iframe.contentDocument;
                } catch (e) {}

                if (docAtual && docSessaoExpirada(docAtual)) {
                  clearInterval(intervalo);
                  resolve({ __sessaoExpirada: true });
                  return;
                }

                let texto = '';

                if (tipoBusca === 'cns') {
                  const resultado = iframe.contentDocument.evaluate(
                    '/html/body/div[2]/form/center[1]/table/tbody/tr[3]/td/font/b',
                    iframe.contentDocument,
                    null,
                    XPathResult.FIRST_ORDERED_NODE_TYPE,
                    null
                  ).singleNodeValue;
                  if (resultado) {
                    texto = resultado.textContent.trim().replace(/\D/g, '');
                  }
                } else if (tipoBusca === 'cpf') {
                  const bodyText = iframe.contentDocument.body.innerText || "";
                  const matchRegex = bodyText.match(/CPF[\s:\-]*(\d{3}\.?\d{3}\.?\d{3}-?\d{2})/i);

                  if (matchRegex) {
                    texto = matchRegex[1].replace(/\D/g, '');
                  } else {
                    const cpfLabel = iframe.contentDocument.evaluate(
                      "//b[contains(text(),'CPF')]",
                      iframe.contentDocument,
                      null,
                      XPathResult.FIRST_ORDERED_NODE_TYPE,
                      null
                    ).singleNodeValue;
                    if (cpfLabel) {
                      const tr = cpfLabel.closest('tr');
                      if (tr && tr.nextElementSibling) {
                        const td = tr.nextElementSibling.querySelector('td');
                        if (td) {
                          texto = td.textContent.trim().replace(/\D/g, '');
                        }
                      }
                    }
                  }
                }

                if (texto) {
                  clearInterval(intervalo);
                  resolve(texto);
                } else if (tentativas >= maxTentativas) {
                  clearInterval(intervalo);
                  resolve(null);
                }
              }, 500);
            } else if (docSessaoExpirada(iframe.contentDocument)) {
              resolve({ __sessaoExpirada: true });
            } else {
              resolve(null);
            }
          } else if (docSessaoExpirada(document)) {
            resolve({ __sessaoExpirada: true });
          } else {
            resolve(null);
          }
        }
      });
    },
    args: [valor, tipo]
  });

  const retorno = results && results[0] && results[0].result;
  if (retorno && typeof retorno === 'object' && retorno.__sessaoExpirada) {
    if (tentativa === 0) {
      const reconexao = await garantirSisregLogado({ abrirEmPrimeiroPlano: false, forcarReconexao: true });
      if (!reconexao.ok) {
        return { sucesso: false, resultado: null, erro: reconexao.erro };
      }
      return buscarNoSisregAsync(valor, tipo, tabCmceId, 1);
    }
    return { sucesso: false, resultado: null, erro: 'Sessão do SISREG expirada. Tente novamente.' };
  }

  const textoEncontrado = retorno;
  if (textoEncontrado) {
    copiarParaClipboardSeguro(textoEncontrado);

    if (tipo === 'cns') {
      chrome.tabs.sendMessage(tabCmceId, { action: 'inserirCNS', valor: textoEncontrado }).catch(() => {});
    } else if (tipo === 'cpf') {
      chrome.tabs.sendMessage(tabCmceId, { action: 'inserirCPF', valor: textoEncontrado }).catch(() => {});
    }
  }
  return { sucesso: true, resultado: textoEncontrado };
}

async function buscarDadosCompletos(valor, tabCmceId, tentativa = 0) {
  const sisreg = await garantirSisregLogado({ abrirEmPrimeiroPlano: false });
  if (!sisreg.ok) {
    console.error('SISREG indisponível:', sisreg.erro);
    return { sucesso: false, erro: sisreg.erro };
  }

  const tabSisregId = sisreg.tabId;

  const results = await chrome.scripting.executeScript({
    target: { tabId: tabSisregId },
    func: (valor) => {
      return new Promise((resolve) => {
        function norm(txt) {
          return (txt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
        }
        function docSessaoExpirada(doc) {
          if (!doc || !doc.body) return false;
          if (doc.querySelector('form[name="formLogin"] input[name="usuario"]')) return true;
          if (doc.querySelector('input[name="nu_cns"]') && doc.querySelector('input[name="btn_pesquisar"]')) return false;
          const texto = norm(doc.body.innerText || doc.body.textContent || '');
          if (!texto) return false;
          return /(sessao\s+(expirad[ao]|encerrada|finalizada|invalid[ao]|nao\s+encontrada)|tempo\s+(de\s+)?(sessao|inatividade|limite)\s*(expirad|esgotad|excedid)?|por\s+inatividade|usuario\s+nao\s+autenticado|nao\s+esta\s+logado|faca\s+(o\s+)?login\s+novamente|realize\s+(o\s+)?login\s+novamente|efetue\s+(o\s+)?login\s+novamente|efetuar\s+(o\s+)?login\s+novamente|acesso\s+expirado)/.test(texto) ||
            (texto.length < 1500 && /(voltar|retornar|clique).{0,45}(pagina\s+inicial|inicio|tela\s+de\s+login|login)/.test(texto) && /(login|sessao|autentic|inativ|expir)/.test(texto));
        }

        const iframe = document.getElementById('f_main') || document.querySelector('iframe[name="f_principal"]');
        const link = document.querySelector('a[href="/cgi-bin/cadweb50?standalone=1"]') || document.querySelector('a[href="/cgi-bin/cadweb50?url=/cgi-bin/marcar"]');

        if (link && iframe) {
          link.click();
          iframe.onload = function() {
            executarBusca();
            iframe.onload = null;
          };
        } else {
          executarBusca();
        }

        function executarBusca() {
          if (iframe && iframe.contentDocument) {
            const input = iframe.contentDocument.querySelector('input[name="nu_cns"]');
            const botao = iframe.contentDocument.querySelector('input[name="btn_pesquisar"]');

            if (input && botao) {
              input.value = valor;
              botao.click();

              let tentativas = 0;
              const maxTentativas = 20;
              const intervalo = setInterval(() => {
                tentativas++;
                let docAtual = null;
                try {
                  docAtual = iframe.contentDocument;
                } catch (e) {}

                if (docAtual && docSessaoExpirada(docAtual)) {
                  clearInterval(intervalo);
                  resolve({ __sessaoExpirada: true });
                  return;
                }

                const dados = {};

                // CNS
                const cnsNode = iframe.contentDocument.evaluate(
                  '/html/body/div[2]/form/center[1]/table/tbody/tr[3]/td/font/b',
                  iframe.contentDocument,
                  null,
                  XPathResult.FIRST_ORDERED_NODE_TYPE,
                  null
                ).singleNodeValue;
                if (cnsNode) dados.cns = cnsNode.textContent.trim();

                // CPF
                const bodyText = iframe.contentDocument.body.innerText || "";
                const matchRegex = bodyText.match(/CPF[\s:\-]*(\d{3}\.?\d{3}\.?\d{3}-?\d{2})/i);

                if (matchRegex) {
                  dados.cpf = matchRegex[1].replace(/\D/g, '');
                } else {
                  const cpfLabel = iframe.contentDocument.evaluate(
                    "//b[contains(text(),'CPF')]",
                    iframe.contentDocument,
                    null,
                    XPathResult.FIRST_ORDERED_NODE_TYPE,
                    null
                  ).singleNodeValue;
                  if (cpfLabel) {
                    const tr = cpfLabel.closest('tr');
                    if (tr && tr.nextElementSibling) {
                      const td = tr.nextElementSibling.querySelector('td');
                      if (td) dados.cpf = td.textContent.trim().replace(/\D/g, '');
                    }
                  }
                }

                // Nome
                const nomeLabel = iframe.contentDocument.evaluate(
                  "//b[text()='Nome:']",
                  iframe.contentDocument,
                  null,
                  XPathResult.FIRST_ORDERED_NODE_TYPE,
                  null
                ).singleNodeValue;
                if (nomeLabel) {
                  const tr = nomeLabel.closest('tr');
                  if (tr && tr.nextElementSibling) {
                    const td = tr.nextElementSibling.querySelector('td');
                    if (td) dados.nome = td.textContent.trim();
                  }
                }

                // Nome da Mãe
                const nomeMaeLabel = iframe.contentDocument.evaluate(
                  "//b[text()='Nome da Mãe:']",
                  iframe.contentDocument,
                  null,
                  XPathResult.FIRST_ORDERED_NODE_TYPE,
                  null
                ).singleNodeValue;
                if (nomeMaeLabel) {
                  const tr = nomeMaeLabel.closest('tr');
                  if (tr && tr.nextElementSibling) {
                    const td = tr.nextElementSibling.querySelector('td');
                    if (td) dados.nomeMae = td.textContent.trim();
                  }
                }

                // Data de Nascimento
                const dataNascLabel = iframe.contentDocument.evaluate(
                  "//b[text()='Data de Nascimento:']",
                  iframe.contentDocument,
                  null,
                  XPathResult.FIRST_ORDERED_NODE_TYPE,
                  null
                ).singleNodeValue;
                if (dataNascLabel) {
                  const tr = dataNascLabel.closest('tr');
                  if (tr && tr.nextElementSibling) {
                    const td = tr.nextElementSibling.querySelector('td');
                    if (td) {
                      const texto = td.textContent.trim();
                      const match = texto.match(/(\d{2}\/\d{2}\/\d{4})/);
                      if (match) dados.dataNascimento = match[1];
                    }
                  }
                }

                // Sexo
                const sexoLabel = iframe.contentDocument.evaluate(
                  "//b[text()='Sexo:']",
                  iframe.contentDocument,
                  null,
                  XPathResult.FIRST_ORDERED_NODE_TYPE,
                  null
                ).singleNodeValue;
                if (sexoLabel) {
                  const tr = sexoLabel.closest('tr');
                  if (tr && tr.nextElementSibling) {
                    const td = tr.nextElementSibling.querySelector('td');
                    if (td) dados.sexo = td.textContent.trim();
                  }
                }

                if (dados.nome && dados.dataNascimento) {
                  clearInterval(intervalo);
                  resolve(dados);
                } else if (tentativas >= maxTentativas) {
                  clearInterval(intervalo);
                  resolve(null);
                }
              }, 500);
            } else if (docSessaoExpirada(iframe.contentDocument)) {
              resolve({ __sessaoExpirada: true });
            } else {
              resolve(null);
            }
          } else if (docSessaoExpirada(document)) {
            resolve({ __sessaoExpirada: true });
          } else {
            resolve(null);
          }
        }
      });
    },
    args: [valor]
  });

  const dadosCompletos = results && results[0] && results[0].result;
  if (dadosCompletos && dadosCompletos.__sessaoExpirada) {
    if (tentativa === 0) {
      const reconexao = await garantirSisregLogado({ abrirEmPrimeiroPlano: false, forcarReconexao: true });
      if (!reconexao.ok) {
        return { sucesso: false, erro: reconexao.erro };
      }
      return buscarDadosCompletos(valor, tabCmceId, 1);
    }
    return { sucesso: false, erro: 'Sessão do SISREG expirada. Tente novamente.' };
  }

  if (dadosCompletos) {
    chrome.tabs.sendMessage(tabCmceId, { action: 'preencherDados', dados: dadosCompletos });
  }
  return { sucesso: true };
}

// ============================================
// CÓPIA CONFIÁVEL PARA ÁREA DE TRANSFERÊNCIA
// ============================================
async function copiarParaClipboardSeguro(texto) {
  try {
    // Tenta criar o documento offscreen (pode já existir)
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['CLIPBOARD'],
      justification: 'Copiar CNS/CPF para área de transferência'
    });
  } catch (e) {
    // Ignora erro se o documento já estiver aberto
    if (!e.message.includes('Only a single offscreen document')) {
      console.error('Erro ao criar offscreen document:', e);
    }
  }
  
  // Envia a mensagem para o offscreen document realizar a cópia
  chrome.runtime.sendMessage({
    type: 'copy-to-clipboard',
    target: 'offscreen',
    data: texto
  });
}
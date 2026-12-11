(function() {
  const XHR = XMLHttpRequest.prototype;
  const send = XHR.send;
  const open = XHR.open;
  const setRequestHeader = XHR.setRequestHeader;
  const capturedApiHeaders = {};

  const FORBIDDEN_HEADERS = new Set([
    'accept-charset', 'accept-encoding', 'access-control-request-headers',
    'access-control-request-method', 'connection', 'content-length', 'cookie',
    'cookie2', 'date', 'dnt', 'expect', 'host', 'keep-alive', 'origin',
    'referer', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'via'
  ]);

  function capturarHeaderApi(url, header, value) {
    if (!url || !header || value === undefined || value === null) return;
    const urlStr = typeof url === 'string' ? url : String(url);
    if (!urlStr.includes('/consultas-exames/api/') && !urlStr.includes('regulador.saude.pe.gov.br/consultas-exames/')) {
      return;
    }
    const lower = String(header).toLowerCase();
    if (FORBIDDEN_HEADERS.has(lower) || lower.startsWith('sec-') || lower.startsWith('proxy-')) {
      return;
    }
    capturedApiHeaders[header] = String(value);
  }

  XHR.open = function(method, url) {
    this._method = method;
    this._url = url;
    return open.apply(this, arguments);
  };

  XHR.setRequestHeader = function(header, value) {
    capturarHeaderApi(this._url, header, value);
    return setRequestHeader.apply(this, arguments);
  };

  XHR.send = function() {
    this.addEventListener('load', function() {
      if (this._url && this._url.includes('list-solicitacao-procedimento-dependente-por-cidadaos')) {
        try {
          const response = JSON.parse(this.responseText);
          window.dispatchEvent(new CustomEvent('CMCE_HISTORY_DATA', { 
            detail: response 
          }));
        } catch (e) {
          console.error('CMCE BOOSTER - Erro ao capturar JSON de histórico:', e);
        }
      }
      
      if (this._url && this._url.includes('cidadao-completo-com-validacao-dados-sensiveis')) {
        try {
          const response = JSON.parse(this.responseText);
          window.dispatchEvent(new CustomEvent('CMCE_CIDADAO_DATA', { 
            detail: response 
          }));
        } catch (e) {
          console.error('CMCE BOOSTER - Erro ao capturar JSON de cidadao:', e);
        }
      }

      if (this._url && this._url.includes('getAllCidadaoCompletePageable')) {
        try {
          const response = JSON.parse(this.responseText);
          window.dispatchEvent(new CustomEvent('CMCE_PESQUISA_CIDADAO', { 
            detail: response 
          }));
        } catch (e) {
          console.error('CMCE BOOSTER - Erro ao capturar pesquisa de cidadao:', e);
        }
      }
    });
    return send.apply(this, arguments);
  };
  
  const originalFetch = window.fetch;
  window.fetch = async function() {
    try {
      const req = arguments[0];
      const init = arguments[1] || {};
      const url = req instanceof Request ? req.url : req;
      const headers = init.headers || (req instanceof Request ? req.headers : null);
      if (headers && url) {
        if (headers instanceof Headers) {
          headers.forEach((v, k) => capturarHeaderApi(url, k, v));
        } else if (Array.isArray(headers)) {
          headers.forEach(([k, v]) => capturarHeaderApi(url, k, v));
        } else if (typeof headers === 'object') {
          Object.keys(headers).forEach((k) => capturarHeaderApi(url, k, headers[k]));
        }
      }
    } catch (e) {}

    const response = await originalFetch.apply(this, arguments);
    try {
      const url = arguments[0] instanceof Request ? arguments[0].url : arguments[0];
      if (url && typeof url === 'string' && url.includes('getAllCidadaoCompletePageable')) {
        response.clone().json().then(data => {
          window.dispatchEvent(new CustomEvent('CMCE_PESQUISA_CIDADAO', { detail: data }));
        }).catch(e => console.error('CMCE BOOSTER - Erro parse fetch:', e));
      }
    } catch (e) {
      console.error('CMCE BOOSTER - Erro intercept fetch:', e);
    }
    return response;
  };

  window.addEventListener('CMCE_FETCH_SOLICITACAO_FALTOU', function(event) {
    const detail = event.detail || {};
    const requestId = detail.requestId;
    const solicitacaoId = detail.solicitacaoId;
    if (!requestId || !solicitacaoId) return;

    const url = `${window.location.origin}/consultas-exames/api/solicitacao-procedimento/regulador/${encodeURIComponent(solicitacaoId)}`;
    const xhr = new XMLHttpRequest();
    open.call(xhr, 'GET', url, true);
    xhr.withCredentials = true;

    let hasAccept = false;
    Object.keys(capturedApiHeaders).forEach((header) => {
      const lower = header.toLowerCase();
      if (lower === 'content-type') return;
      if (lower === 'accept') hasAccept = true;
      try {
        setRequestHeader.call(xhr, header, capturedApiHeaders[header]);
      } catch (e) {}
    });

    if (!hasAccept) {
      try {
        setRequestHeader.call(xhr, 'Accept', 'application/json, text/plain, */*');
      } catch (e) {}
    }

    xhr.onload = function() {
      let data = null;
      let parseError = null;
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          data = JSON.parse(xhr.responseText);
        } catch (e) {
          parseError = e.message;
        }
      }
      window.dispatchEvent(new CustomEvent('CMCE_SOLICITACAO_FALTOU_RESPONSE', {
        detail: {
          requestId,
          solicitacaoId,
          ok: xhr.status >= 200 && xhr.status < 300 && !parseError && data !== null,
          status: xhr.status,
          data,
          error: parseError || (xhr.status >= 200 && xhr.status < 300 ? null : `HTTP ${xhr.status}`)
        }
      }));
    };

    xhr.onerror = function() {
      window.dispatchEvent(new CustomEvent('CMCE_SOLICITACAO_FALTOU_RESPONSE', {
        detail: {
          requestId,
          solicitacaoId,
          ok: false,
          status: xhr.status || 0,
          data: null,
          error: 'Erro de rede ao buscar solicitação'
        }
      }));
    };

    send.call(xhr);
  });

  console.log('CMCE BOOSTER - Interceptor de rede ativado');
})();

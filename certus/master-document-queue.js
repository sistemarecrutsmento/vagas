/* CERTUS Master — fila de pendências de assinatura/documentos por empresa.
   Contingência manual: baixar o PDF gerado, assinar fora do servidor
   (e-CPF nos atestados; e-CNPJ em nuvem no contrato) e subir o PDF
   assinado. A API valida a assinatura PAdES antes de liberar à empresa. */
(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const apiBase = 'https://certus-api.onrender.com';
  const date = v => (v ? new Date(v).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '');

  function token() { return sessionStorage.getItem('certus_token') || ''; }

  async function api(path, options = {}) {
    const response = await fetch(`${apiBase}${path}`, {
      ...options,
      headers: { Authorization: `Bearer ${token()}`, Accept: 'application/json', ...(options.headers || {}) },
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Não foi possível concluir a operação.');
    return data;
  }

  function renderQueue({ items, automatic_signing_configured }) {
    const rows = items.map(item => '<article class="card" style="margin:8px 0;padding:12px">'
      + `<strong>${esc(item.employer_legal_name || item.company_name || '')}</strong> · ${esc(item.title)}<br>`
      + `<span>Status: ${esc(item.status_label)} · desde ${esc(date(item.generated_at))}`
      + `${item.signing_attempts ? ` · tentativas automáticas: ${esc(item.signing_attempts)}` : ''}</span>`
      + (item.last_error ? `<br><span>Motivo da pendência manual: ${esc(item.last_error)}</span>` : '')
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">'
      + `<button type="button" data-doc-download data-id="${esc(item.id)}">Baixar PDF gerado</button>`
      + (item.kind !== 'contrato'
        ? `<button type="button" data-doc-retry data-id="${esc(item.id)}">Tentar assinatura automática</button>` : '')
      + `<label>Subir PDF assinado<input type="file" accept="application/pdf" hidden data-doc-upload data-id="${esc(item.id)}"></label>`
      + '</div></article>').join('');
    return '<section id="master-document-queue" style="margin:16px">'
      + '<h2>Documentos — fila de assinatura</h2>'
      + `<p>Assinatura automática dos atestados (e-CPF A1 no servidor): <strong>${automatic_signing_configured ? 'configurada' : 'não configurada — pendências seguem manuais'}</strong>.</p>`
      + (items.length ? rows : '<p>Nenhuma pendência de assinatura.</p>')
      + '<p data-doc-queue-message role="status"></p></section>';
  }

  async function refresh(root) {
    if (!token()) { root.innerHTML = ''; return; }
    try {
      const data = await api('/api/master/document-signing-queue');
      root.innerHTML = renderQueue(data);
      bind(root);
    } catch (error) {
      root.innerHTML = `<section style="margin:16px"><h2>Documentos — fila de assinatura</h2><p>${esc(error.message)}</p></section>`;
    }
  }

  function bind(root) {
    const message = text => {
      const box = root.querySelector('[data-doc-queue-message]');
      if (box) box.textContent = text;
    };
    root.querySelectorAll('[data-doc-download]').forEach(button => {
      button.onclick = async () => {
        if (!uuid.test(button.dataset.id)) return;
        button.disabled = true;
        try {
          const response = await fetch(`${apiBase}/api/master/documents/${encodeURIComponent(button.dataset.id)}/pdf`, {
            headers: { Authorization: `Bearer ${token()}`, Accept: 'application/pdf' }, cache: 'no-store',
          });
          if (!response.ok) throw new Error('PDF indisponível.');
          const blob = await response.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = 'documento-certus.pdf';
          document.body.append(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
        } catch (error) { message(error.message); } finally { button.disabled = false; }
      };
    });
    root.querySelectorAll('[data-doc-retry]').forEach(button => {
      button.onclick = async () => {
        if (!uuid.test(button.dataset.id)) return;
        button.disabled = true;
        try {
          const data = await api(`/api/master/documents/${encodeURIComponent(button.dataset.id)}/retry-signing`, { method: 'POST' });
          message(data.item?.outcome === 'assinado_e_disponivel'
            ? 'Assinado e liberado para a empresa.'
            : `Continua pendente manual: ${data.item?.message || data.item?.outcome || ''}`);
          await refresh(root);
        } catch (error) { message(error.message); button.disabled = false; }
      };
    });
    root.querySelectorAll('[data-doc-upload]').forEach(input => {
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file || !uuid.test(input.dataset.id)) return;
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          let binary = '';
          bytes.forEach(byte => { binary += String.fromCharCode(byte); });
          await api(`/api/master/documents/${encodeURIComponent(input.dataset.id)}/upload-signed`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pdf_base64: btoa(binary) }),
          });
          message('PDF assinado validado e liberado para a empresa.');
          await refresh(root);
        } catch (error) { message(error.message); }
      };
    });
  }

  function mount() {
    if (document.getElementById('master-document-queue-root')) return;
    const root = document.createElement('div');
    root.id = 'master-document-queue-root';
    document.body.append(root);
    refresh(root);
    // A fila aparece depois do login do Master sem recarregar a página.
    setInterval(() => { if (token() && !root.innerHTML) refresh(root); }, 5000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();

  window.CertusMasterDocumentQueue = Object.freeze({ renderQueue, refresh });
})();

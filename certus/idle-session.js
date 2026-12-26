'use strict';
/* Pausa por inatividade (auditoria 2026-12-25, item 23).
   Master e sessão de suporte: 15 min. Gestão e contabilidade: 30 min.
   Colaborador: 2 h. Terminal: nunca pausa nem avisa (este arquivo não é
   carregado no terminal e, por segurança, também se recusa a agir lá).
   Avisa 1 min antes; ao pausar, limpa a sessão deste aparelho (inclusive
   o refresh persistente) e volta para a tela de acesso do mesmo portal. */
(function (global) {
  var IDLE_MINUTES = { master: 15, support: 15, management: 30, accounting: 30, employee: 120 };
  var WARN_SECONDS = 60;
  var SESSION_KEYS = ['certus_token', 'certus_user', 'certus_master_session', 'certus_master_return'];
  var PERSISTENT_KEY = 'certus_persistent_session';
  var ACTIVITY_KEY = 'certus_last_activity';

  function portalFromPath(pathname) {
    var p = String(pathname || '');
    if (/terminal\.html$/.test(p)) return 'terminal';
    if (/master\.html$/.test(p)) return 'master';
    if (/contabilidade\.html$/.test(p)) return 'accounting';
    if (/partner\.html$/.test(p) || /cadastro\.html$/.test(p)) return 'partner';
    return 'gestao';
  }

  function idleMinutesFor(portal, user) {
    if (portal === 'terminal' || portal === 'partner') return null;
    if (portal === 'master') return IDLE_MINUTES.master;
    if (portal === 'accounting') return IDLE_MINUTES.accounting;
    if (user && (user.support_session === true || user.actor_is_support === true)) {
      return IDLE_MINUTES.support;
    }
    if (user && Number.isFinite(Number(user.idle_minutes)) && Number(user.idle_minutes) > 0) {
      return Number(user.idle_minutes);
    }
    if (user && user.role === 'employee') return IDLE_MINUTES.employee;
    if (user && user.role === 'accounting') return IDLE_MINUTES.accounting;
    return IDLE_MINUTES.management;
  }

  var api = { IDLE_MINUTES: IDLE_MINUTES, portalFromPath: portalFromPath, idleMinutesFor: idleMinutesFor };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  global.CertusIdleSession = api;

  var portal = portalFromPath(global.location && global.location.pathname);
  if (portal === 'terminal' || portal === 'partner') return;

  var lastActivity = Date.now();
  var warned = false;
  var banner = null;
  var lastSharedWrite = 0;

  function readUser() {
    try { return JSON.parse(sessionStorage.getItem('certus_user') || 'null'); }
    catch (e) { return null; }
  }
  function hasSession() {
    try {
      return Boolean(sessionStorage.getItem('certus_token')
        || sessionStorage.getItem('certus_master_session'));
    } catch (e) { return false; }
  }
  function hideBanner() { if (banner) { banner.remove(); banner = null; } warned = false; }
  function showBanner(text, actionLabel, onAction) {
    hideBanner();
    banner = document.createElement('div');
    banner.id = 'certus-idle-banner';
    banner.setAttribute('role', 'alert');
    banner.style.cssText = 'position:fixed;left:16px;right:16px;bottom:16px;z-index:10001;'
      + 'display:flex;gap:12px;align-items:center;justify-content:space-between;'
      + 'padding:14px 16px;border-radius:16px;background:#191316;color:#FFFFFF;'
      + 'font:600 14px system-ui;box-shadow:0 8px 24px rgba(25,19,22,.35)';
    var span = document.createElement('span'); span.textContent = text;
    banner.appendChild(span);
    if (actionLabel) {
      var btn = document.createElement('button');
      btn.type = 'button'; btn.textContent = actionLabel;
      btn.style.cssText = 'border:0;border-radius:999px;padding:10px 16px;cursor:pointer;'
        + 'background:#7B0636;color:#FFFFFF;font:700 14px system-ui;white-space:nowrap';
      btn.addEventListener('click', onAction);
      banner.appendChild(btn);
    }
    document.body.appendChild(banner);
  }
  function markActivity() {
    lastActivity = Date.now();
    if (warned) hideBanner();
    if (lastActivity - lastSharedWrite > 5000) {
      lastSharedWrite = lastActivity;
      try { localStorage.setItem(ACTIVITY_KEY, String(lastActivity)); } catch (e) {}
    }
  }
  function expire() {
    try {
      SESSION_KEYS.forEach(function (k) { sessionStorage.removeItem(k); });
      localStorage.removeItem(PERSISTENT_KEY);
      localStorage.removeItem(ACTIVITY_KEY);
      sessionStorage.setItem('certus_idle_notice', '1');
    } catch (e) {}
    global.location.replace(global.location.pathname);
  }
  function tick() {
    if (!hasSession()) {
      try {
        if (sessionStorage.getItem('certus_idle_notice') === '1') {
          sessionStorage.removeItem('certus_idle_notice');
          showBanner('Sessão pausada por inatividade. Entre novamente para continuar.', 'Entendi', hideBanner);
        }
      } catch (e) {}
      lastActivity = Date.now();
      return;
    }
    // Atividade em outra aba do mesmo aparelho também conta.
    try {
      var shared = Number(localStorage.getItem(ACTIVITY_KEY) || 0);
      if (shared > lastActivity) lastActivity = shared;
    } catch (e) {}
    var minutes = idleMinutesFor(portal, readUser());
    if (!minutes) return;
    var idleSeconds = (Date.now() - lastActivity) / 1000;
    var limitSeconds = minutes * 60;
    if (idleSeconds >= limitSeconds) { expire(); return; }
    if (idleSeconds >= limitSeconds - WARN_SECONDS && !warned) {
      warned = true;
      showBanner('Sua sessão será pausada em 1 minuto por inatividade.',
        'Continuar conectado', markActivity);
    }
  }

  ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach(function (name) {
    global.addEventListener(name, markActivity, { passive: true });
  });
  markActivity();
  global.setInterval(tick, 15000);
  // Cache por portal (item 24): registra o SW e pede só o shell deste
  // portal. A contabilidade não carrega pwa.js, então o pedido nasce aqui.
  if ('serviceWorker' in navigator && global.location.protocol === 'https:') {
    var cachePortal = portal === 'accounting' ? 'contabilidade' : portal;
    navigator.serviceWorker.register('./service-worker.js', { updateViaCache: 'none' })
      .then(function (reg) {
        var ask = function () {
          var target = reg.active || navigator.serviceWorker.controller;
          if (target) target.postMessage({ type: 'certus-precache', portal: cachePortal });
        };
        ask(); navigator.serviceWorker.ready.then(ask);
      }).catch(function () {});
  }
})(typeof window !== 'undefined' ? window : globalThis);

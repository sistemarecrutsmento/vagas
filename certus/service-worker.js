/* Cache por portal (auditoria 2026-12-25, item 24).
   Cada portal precacheia SOMENTE o próprio shell (gerado a partir dos
   HTMLs; service-worker-shell.test.cjs confere a consistência de
   versões). Colaborador/Gestão não baixa Master, parceiro, contabilidade
   nem terminal. Instalação não baixa nada em massa: quem pede o precache
   é a página do portal (mensagem certus-precache). */
const VERSION='certus-static-v243-rep-p-initialize-20261225-v1';
const FACE_ASSET_CACHE='certus-face-assets-v1.7.15-verified-v1';
const FACE_INTEGRITY=Object.freeze({"dist/face-api.js":"sha384-M5nePoB6/w/a9JhtegEibSLGiJy/+QMZZMfvcxjWVCQW/HPwrQ7i21V/Px/8AyVA","model/face_landmark_68_model-weights_manifest.json":"sha384-jyeQciMhD4TgOdqkrLOmOuIU9PB8iWFiJnK+FXAu91aMTak51qDiuU+B7yYl8MOK","model/face_landmark_68_model.bin":"sha384-oX0nknyg2Op36WlwAOun3YsSgFLNplrl/uJbo9A1b4jKez4oin2i1NkzULnkmL+Z","model/face_recognition_model-weights_manifest.json":"sha384-0/BxZ0200/qGz3ORL6RPhCi2+3YNPcL8q2IUqGPKdicLd6GPLOeyz2mGFFWhdcbD","model/face_recognition_model.bin":"sha384-pbcnzam7/sfrZVQx0ivS+lBKJzy/MRGQuIKoj8N4DlRG6xYmS+CGeDCo6DL1/XS/","model/ssd_mobilenetv1_model-weights_manifest.json":"sha384-fmysjuNDnSIM5gqRwPVEGA1/0w5Ok0SqyKNnnaNTWojtlqAtwqDRz/44hF3HkhRr","model/ssd_mobilenetv1_model.bin":"sha384-2spbycjYagJihJ9ctoisEt/ALI+VrSvaIRMKYUAa7dQITarhWrP8n9lmrUkw7UIW","model/face_landmark_68_tiny_model-weights_manifest.json":"sha384-MtQdnr2Fcod58dKj0iG+aNRquON7JZlakARtrjBHWHhqbUFejSaGpqboQu57qf56","model/face_landmark_68_tiny_model.bin":"sha384-77QCQg5OGsZrGkvauI7Sh3vx0nfyZ222U1f4LRXt9Nza+OGkp3FMAaw/BWdydcbd","model/tiny_face_detector_model-weights_manifest.json":"sha384-pv5O6FHygbu0YHC1SE1HT8UoirI7XZHizelMsZEuqwx05LlqXklbPC09P3kSOXyH","model/tiny_face_detector_model.bin":"sha384-bHZoLhI+HSjugOsPHIOQJgnKxzpbiKzHS+l6eXbGRgm6mLboHYtWWuvNpVwriT2V"});
async function faceResponseValid(response,url){if(!response||!response.ok||response.type==='opaque')return false;const key=url.pathname.slice(FACE_ASSET_PREFIX.length),expected=FACE_INTEGRITY[key];if(!expected)return false;const bytes=await response.clone().arrayBuffer();const digest=new Uint8Array(await crypto.subtle.digest('SHA-384',bytes));return 'sha384-'+btoa(String.fromCharCode(...digest))===expected;}
const FACE_ASSET_PREFIX='/npm/@vladmandic/face-api@1.7.15/';
function isFaceAsset(url){return url.origin==='https://cdn.jsdelivr.net'&&url.pathname.startsWith(FACE_ASSET_PREFIX)&&(/^\/npm\/@vladmandic\/face-api@1\.7\.15\/dist\/face-api\.js$/.test(url.pathname)||/^\/npm\/@vladmandic\/face-api@1\.7\.15\/model\/(?:ssd_mobilenetv1|face_landmark_68|face_recognition|face_landmark_68_tiny|tiny_face_detector)_model(?:-weights_manifest\.json|\.bin)$/.test(url.pathname))}


const PORTAL_SHELLS={"gestao": ["./manifest.json?v=white-icons-20261104", "./certus-icon-white-192.png", "./operacao.css?v=alerta-escala-20261225-v1&offline-mark-symbol-20261125&employee-actions=nowrap-v1&employee-bank-self-service=20261128-v1&cycle-history-pagination=20261128-v1&dashboard-absence-filters=20261128-v1&central-notifications=20261128-v1&calendar-event-pagination=20261128-v1&dashboard-resilience=20261128-v1&employee-directory-filters=20261128-v1&schedule-change-notifications=20261128-v1&schedule-history-pagination=20261128-v1&request-period-filter=20261128-v1&offline-review-pagination=20261128-v1&employee-timesheet-readable=20261128-v3&employee-timesheet-mark-order=20261128-v1&regularization-idempotency=20261129-v1&employee-name-compact=20261213-v1&historical-schedule-regularization=20261128-v1&dashboard-360=20261129-v4&notification-center=20261129-v2&management-maintenance=20261201-0122-v2&management-visual-polish=20261129-v1&management-adjustments=20261129-v1&management-employees=20261129-v2&records-reform=20261129-v3&schedule-catalog=20261129-v5&legal-documents=20261130-v1&login-totp-inline=20261204-v1&fractional-timesheet-minutes=20261204-v1&time-display-hhmm=20261204-v1&employment-cutoff=20261204-v1&bank-settlement-ui=20261206-v1&canonical-summary=20261207-v3&timesheet-parity=20261207-v3&homologation-ui=20261207-v1&employee-name-compact=20261213-v1&espelho-simbolos-20261225-v1&rep-p-cpf-privacidade-20261225-v1&fechamento-simples=20261225-v1&rep-p-initialize=20261225-v1", "./academy.css?v=academy-clarity-v3-20261126", "./operacao-mobile.css?v=visual-audit-20261126", "./login-premium.css?v=login-tom-oficial-20261222-v1", "./login-support.css?v=certus-login-vector-mobile-support-20261126-7", "./management-visual-polish.css?v=20261129-pro-header-icons-v1", "./management-adjustments-polish.css?v=20261129-pro-adjustments-v1", "./management-employees-polish.css?v=20261129-pro-employees-v2", "./records-reform.css?v=records-reform-20261130-v4&math-diagnostic=20261130-v4", "./management-announcement.css?v=redesign-notice-20261204-v1", "./mercadopago-checkout.css?v=20261210-v1", "./ux-p0.css?v=ux-p0-20261222-v1", "./holerites.css?v=holerites-20261224-v6", "./mobile.css?v=mobile-20261224-v5", "./certus-dialog.js?v=dialogos-certus-20261222-v1", "./academy-content.js?v=academy-guias-novos-20261225-v1&lote-f=20261225-v1", "./legal-documents-v2.js?v=legal-final-20261224-v3-item3", "./company-documents.js?v=company-documents-20261224-v8-item3", "./holerites.js?v=holerites-20261225-v9-manual-motivo&lote-d=20261225-v1", "./premiacoes.js?v=premiacoes-20261225-v10-taxa-pix-cartao&lote-d=20261225-v1", "./totp-qr.js?v=totp-qr-20261222-v1", "./mercadopago-checkout.js?v=20261210-v1&mercadopago-only=20261224-v1", "./operacao-schedules-v2.js?v=alerta-escala-uso-20261225-v2&legacy-regularization-20261210-v1&company-capabilities=20261217-v1&academy-tenant-detail=20261216-v1&academy-help-categories=20261210-v1&records-summary=20261130-v1&math-diagnostic=20261130-v4&native-order-integration=20261128-v2&automation=bank-hours-automation-settings-20261128-v1&consolidation=official-assignment-diagnostics-20261128-v1&bank-calendar=canonical-movements-20261128-v1&employee-pagination=20261128-v1&employee-bank-self-service=20261128-v1&cycle-history-pagination=20261128-v1&dashboard-absence-filters=20261128-v1&central-notifications=20261128-v1&calendar-event-pagination=20261128-v1&dashboard-resilience=20261128-v1&employee-directory-filters=20261128-v1&schedule-change-notifications=20261128-v1&schedule-history-pagination=20261128-v1&request-period-filter=20261128-v1&offline-review-pagination=20261128-v1&employee-timesheet-readable=20261128-v3&employee-timesheet-mark-order=20261128-v1&regularization-idempotency=20261129-v1&navigation-read-cache=20261129-v1&dashboard-360=20261129-v4&notification-center=20261129-v2&management-maintenance=20261201-0122-v2&management-visual-polish=20261129-v1&management-adjustments=20261129-v1&management-employees=20261129-v2&records-reform=20261129-v3&schedule-catalog=20261129-v5&attendance-parity-20261130-v1&dashboard-journey-state-20261201-v1&closure-readiness=20261130-v1&closure-readiness-fail-closed=20261130-v1&management-announcement=20261204-v2&extra-summary-values=20261130-classified-v4&absence-diagnostics=20261130-v2&current-day-status=20261130-v1&table-status=20261130-v1&overtime-precision=20261130-v1&closure-revision=20261201-v1&time-display-hhmm=20261204-v1&employment-cutoff=20261204-v1&login-totp-inline=20261204-v1&fractional-timesheet-minutes=20261204-v1&time-display-hhmm=20261204-v1&employment-cutoff=20261204-v1&bank-hours-config-no-review=20261204-v1&bank-authorization-period=20261204-v1&bank-reconciliation-control=20261204-v1&bank-reconciliation-handler=20261204-v1&bank-reconciliation-progress=20261204-v1&bank-agreement-scope-cutoff=20261204-v1&closure-blocker-details=20261204-v1&weekly-total-pending=20261204-v1&schedule-assignment-cleanup=20261206-v1&bank-settlement-ui=20261206-v1&canonical-summary=20261207-v3&timesheet-parity=20261207-v3&homologation-ui=20261207-v1&management-mfa=20261207-v1&legal-documents-menu=20261224-v2&legal-final=20261210-v1&mercadopago=20261210-v2&academy-company-scope=20261216-v5&academy-company-guides=20261217-v1&escala-5x2-fase1=20261217-v1&conformidade-rep-p=20261217-v1&employee-billing-exempt=20261222-v2&manual-payment=20261222-v2&force-update=20261222-v1&master-announcements=20261222-v1&totp-qr=20261222-v1&atestado-assinado=20261222-v1&melhorias-p0=20261222-v1&holerites=20261224-v4&contabilidade-login=20261224-v1&item3-documentos-legais=20261224-v1&premiacoes=20261224-v2&mercadopago-only=20261224-v1&lote-b=20261225-v1&lote-c=20261225-v1&espelho-simbolos-20261225-v1&rep-p-cpf-privacidade-20261225-v1&fechamento-simples=20261225-v1&rep-p-initialize=20261225-v1", "./ux-p0.js?v=ux-p0-20261222-v1", "./idle-session.js?v=idle-20261225-v1&lote-c=20261225-v1&lote-e=20261225-v1", "./pwa.js?v=sem-reload-20261225-v2", "./", "./index.html", "./certus-logo-color.png", "./certus-logo-white.png", "./login-office-bg.webp", "./login-face.svg", "./icon-192.png", "./icon-512.png", "./cartilha.html", "./cartilha-colaborador.html", "./assets/academy/gestao-desktop.png", "./assets/academy/tour-acessos.png", "./assets/academy/tour-ajuda.png", "./assets/academy/tour-ajustes.png", "./assets/academy/tour-assinatura.png", "./assets/academy/tour-banco-de-horas.png", "./assets/academy/tour-configuracoes.png", "./assets/academy/tour-filiais.png", "./assets/academy/tour-funcionarios.png", "./assets/academy/tour-inconsistencias.png", "./assets/academy/tour-jornadas.png", "./assets/academy/tour-portal-colaborador.png", "./assets/academy/tour-registros-de-ponto.png", "./assets/academy/tour-relatorios.png", "./assets/academy/tour-seguranca.png", "./assets/academy/tour-terminais.png", "./assets/academy/tour-terminal-compartilhado.png"], "master": ["./certus-icon-white-192.png", "./master-partners.css?v=partner-portal-20261222-v7", "./master-agenda.css?v=agenda-20261222-v2", "./master-coletivo.css?v=coletivo-20261225-v1", "./ux-p0.css?v=ux-p0-20261222-v1", "./mobile.css?v=mobile-20261224-v5", "./certus-dialog.js?v=dialogos-certus-20261222-v1", "./master-partners.js?v=partner-portal-20261225-v9-css-escape-fix&melhorias-p0=20261222-v1", "./totp-qr.js?v=totp-qr-20261222-v1", "./master-agenda.js?v=agenda-20261222-v2", "./master-premiacoes.js?v=premiacoes-20261225-v7-css-escape-fix&lote-d=20261225-v1", "./master-coletivo.js?v=coletivo-20261225-v1", "./master-runtime.js?v=master-session-20261222-v4&coletivo=20261225-v1&totp-qr=20261222-v1&melhorias-p0=20261222-v1&agenda=20261222-v1&item3-documentos-legais=20261224-v1&premiacoes=20261224-v2&mercadopago-only=20261224-v1", "./master-document-queue.js?v=master-document-queue-20261224-v6", "./ux-p0.js?v=ux-p0-20261222-v1", "./idle-session.js?v=idle-20261225-v1&lote-c=20261225-v1&lote-e=20261225-v1", "./pwa.js?v=sem-reload-20261225-v2", "./master.html", "./certus-logo-color.png", "./certus-logo-white.png", "./icon-192.png", "./icon-512.png"], "partner": ["./certus-icon-white-192.png", "./partner.css?v=partner-portal-20261222-v7", "./mobile.css?v=mobile-20261224-v5", "./certus-dialog.js?v=dialogos-certus-20261222-v1", "./partner.js?v=partner-portal-20261225-v2-css-escape-fix&dialogos-certus=20261222-v1", "./pwa.js?v=sem-reload-20261225-v2", "./cadastro.js?v=partner-portal-20261222-v7", "./partner.html", "./cadastro.html", "./certus-logo-color.png", "./certus-logo-white.png", "./icon-192.png", "./icon-512.png"], "contabilidade": ["./certus-icon-white-192.png", "./contabilidade.css?v=contabilidade-20261224-v3", "./certus-logo-white.png", "./totp-qr.js?v=totp-qr-20261222-v1", "./contabilidade.js?v=contabilidade-20261224-v4", "./idle-session.js?v=idle-20261225-v1&lote-c=20261225-v1&lote-e=20261225-v1", "./contabilidade.html", "./certus-logo-color.png", "./icon-192.png", "./icon-512.png"], "terminal": ["./terminal-manifest.json?v=20261112-related-apps-v1", "./icon-192.png", "./terminal-audit.css?v=20261126-terminal-header-contrast-v1", "./certus-dialog.js?v=dialogos-certus-20261222-v1", "./terminal-vault.js?v=20261222-vault-v1", "./terminal.js?v=20261222-terminal-vault-v2&dialogos-certus=20261222-v1", "./mobile.css?v=mobile-20261224-v5", "./terminal-pwa.js?v=cache-portal-20261225-v1", "./terminal.html", "./certus-logo-color.png", "./certus-logo-white.png", "./icon-512.png"]};
const PORTAL_HTML={gestao:'./index.html',master:'./master.html',partner:'./partner.html',contabilidade:'./contabilidade.html',terminal:'./terminal.html'};
function portalFromPathname(pathname){
  const p=String(pathname||'');
  if(/master\.html$/.test(p))return'master';
  if(/contabilidade\.html$/.test(p))return'contabilidade';
  if(/terminal\.html$/.test(p))return'terminal';
  if(/(partner|cadastro)\.html$/.test(p))return'partner';
  return'gestao';
}
function cacheName(portal){return VERSION+'-'+portal}
function shellPathnames(portal){
  return new Set((PORTAL_SHELLS[portal]||[]).map(u=>new URL(u,self.registration.scope).pathname));
}
async function precachePortal(portal){
  if(!PORTAL_SHELLS[portal])return;
  const cache=await caches.open(cacheName(portal));
  await Promise.all(PORTAL_SHELLS[portal].map(u=>cache.add(u).catch(()=>null)));
}
self.addEventListener('install',event=>{event.waitUntil(self.skipWaiting())});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith('certus-static-')&&!key.startsWith(VERSION+'-')).map(key=>caches.delete(key)));
  await self.clients.claim();
  /* Sem navegar/recarregar janelas abertas: atualização não pode interromper formulário em uso. */
})())});
self.addEventListener('message',event=>{
  if(event.data&&event.data.type==='certus-precache'){
    event.waitUntil(precachePortal(String(event.data.portal||'')));
  }
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(isFaceAsset(url)){event.respondWith((async()=>{const cache=await caches.open(FACE_ASSET_CACHE);try{const response=await fetch(request);if(!await faceResponseValid(response,url))throw Error('Face asset integrity check failed');await cache.put(request,response.clone());return response}catch{const cached=await cache.match(request);if(await faceResponseValid(cached,url))return cached;await cache.delete(request);return Response.error()}})());return}
  if(url.origin!==self.location.origin||url.pathname.includes('/api/'))return;
  const isShell=url.pathname===new URL('./',self.registration.scope).pathname||/\.(?:html|css|js|png|webp|svg|webmanifest|json)$/.test(url.pathname);
  if(!isShell)return;
  if(request.mode==='navigate'){
    const portal=portalFromPathname(url.pathname);
    event.respondWith(fetch(request,{cache:'no-store'}).then(response=>{
      if(response.ok){const copy=response.clone();caches.open(cacheName(portal)).then(cache=>cache.put(request,copy))}
      return response;
    }).catch(async()=>{
      const cache=await caches.open(cacheName(portal));
      return await cache.match(request)||await cache.match(new Request(url.origin+url.pathname))||await cache.match(PORTAL_HTML[portal])||Response.error();
    }));
    return;
  }
  /* Asset só entra no cache do portal que o pediu (referrer) e se fizer
     parte do shell daquele portal: código de outro portal nunca é
     baixado nem guardado no aparelho do colaborador. */
  let referrerPath='';
  try{referrerPath=new URL(request.referrer).pathname}catch{}
  const portal=portalFromPathname(referrerPath);
  if(!shellPathnames(portal).has(url.pathname))return;
  event.respondWith(fetch(request,{cache:'no-store'}).then(response=>{
    if(response.ok)caches.open(cacheName(portal)).then(cache=>cache.put(request,response.clone()));
    return response;
  }).catch(async()=>{
    const cache=await caches.open(cacheName(portal));
    return await cache.match(request)||await cache.match(request,{ignoreSearch:true})||Response.error();
  }));
});

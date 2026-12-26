/* Portal do colaborador — camada visual 2026-12-26.
   Não cria rota nem regra: cada botão aciona o botão existente do menu,
   preservando permissões, capability de benefícios, idle e notificações. */
(() => {
  'use strict';
  const ICONS = {
    worker: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    timesheet: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    myPayslips: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v5h5M10 13h5M10 17h5"/>',
    myBenefits: '<rect x="3" y="8" width="18" height="4"/><path d="M5 12v9h14v-9M12 8v13M12 8H7.5a2.5 2.5 0 1 1 2.5-2.5V8Zm0 0h4.5A2.5 2.5 0 1 0 14 5.5V8Z"/>',
    password: '<path d="M12 3l7 3v5c0 4.6-2.9 8-7 10-4.1-2-7-5.4-7-10V6z"/><path d="M9.5 12l2 2 3.5-4"/>',
    entryMark: '<path d="M14 4h5v16h-5"/><path d="M3 12h11m-4-4 4 4-4 4"/>',
    breakMark: '<path d="M8 6v12M16 6v12"/>',
    exitMark: '<path d="M10 4H5v16h5"/><path d="M21 12H10m4-4-4 4 4 4"/>',
    more: '<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
    adjust: '<path d="M12 5v14M5 12h14"/>',
    requests: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6M9 10h6M9 14h4"/>'
  };
  const ITEMS = [
    ['worker', 'Ponto'], ['timesheet', 'Espelho'], ['myPayslips', 'Holerites'],
    ['myBenefits', 'Benefícios'], ['more', 'Mais']
  ];
  const TITLE_VIEW = {
    'Meu ponto': 'worker', 'Espelho de ponto': 'timesheet',
    'Meus holerites': 'myPayslips', 'Meus benefícios': 'myBenefits',
    'Segurança': 'more', 'Notificações': 'more'
  };
  const icon = (name) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>';
  let activeView = 'worker';

  function layout() { return document.querySelector('.layout.employee-layout'); }
  function sourceButton(root, view) {
    return Array.from(root.querySelectorAll('.side [data-view]'))
      .find((button) => button.getAttribute('data-view') === view) || null;
  }
  function setActive(root, view) {
    activeView = view;
    root.querySelectorAll('.employee-bottom-nav button').forEach((button) => {
      if (button.dataset.employeeNav === view) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }
  function closeMore(root) { root.classList.remove('employee-more-open'); }
  function go(root, view) {
    if (view === 'more') {
      root.classList.add('employee-more-open');
      setActive(root, 'more');
      const close = root.querySelector('.side .close-menu');
      if (close) close.focus({ preventScroll: true });
      return;
    }
    const source = sourceButton(root, view);
    if (!source) return;
    closeMore(root);
    setActive(root, view);
    source.click();
  }
  function ensureHeader(root) {
    const header = root.querySelector('.main > header');
    if (!header || header.querySelector('.employee-brand-logo')) return;
    const logo = document.createElement('img');
    logo.className = 'employee-brand-logo';
    logo.src = './certus-logo-color.png';
    logo.alt = 'Certus by VagasIO';
    header.prepend(logo);
    const sideLogo = root.querySelector('.side .brand-logo');
    if (sideLogo) sideLogo.src = './certus-logo-color.png';
  }
  function ensureBottomNav(root) {
    if (root.querySelector('.employee-bottom-nav')) return;
    const nav = document.createElement('nav');
    nav.className = 'employee-bottom-nav';
    nav.setAttribute('aria-label', 'Navegação do colaborador');
    ITEMS.forEach(([view, label]) => {
      if (view !== 'more' && !sourceButton(root, view)) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.employeeNav = view;
      button.innerHTML = icon(view) + '<span>' + label + '</span>';
      button.addEventListener('click', () => go(root, view));
      nav.appendChild(button);
    });
    root.appendChild(nav);
    setActive(root, activeView);
  }
  function ensureTimelineIcons(root) {
    const markers = root.querySelectorAll('.worker-timeline .worker-time-dot');
    const names = ['entryMark', 'breakMark', 'exitMark'];
    markers.forEach((marker, index) => {
      if (marker.querySelector('svg') || !ICONS[names[index]]) return;
      marker.innerHTML = icon(names[index]);
      marker.setAttribute('aria-hidden', 'true');
    });
  }
  function ensureMenuIcons(root) {
    root.querySelectorAll('.side [data-view]').forEach((button) => {
      if (button.querySelector('.employee-menu-icon')) return;
      const view = button.getAttribute('data-view');
      if (!ICONS[view]) return;
      const holder = document.createElement('span');
      holder.className = 'employee-menu-icon';
      holder.setAttribute('aria-hidden', 'true');
      holder.innerHTML = icon(view);
      button.prepend(holder);
    });
  }
  /* Menu Mais sem duplicados (2026-12-26): Ponto/Espelho/Holerites/Benefícios
     já estão na navegação de baixo, então não repetem no Mais. No lugar,
     junto de Segurança, entra Solicitar ajuste. Os botões originais ficam
     no DOM (escondidos por CSS) porque a navegação de baixo os aciona. */
  function openAdjust(root) {
    closeMore(root);
    const existing = document.querySelector('#new-adjustment');
    if (existing) { existing.click(); return; }
    go(root, 'worker');
    let tries = 0;
    const timer = setInterval(() => {
      const button = document.querySelector('#new-adjustment');
      if (button) { clearInterval(timer); button.click(); }
      else if (++tries > 80) clearInterval(timer);
    }, 100);
  }
  function moreButton(className, iconName, label, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    const holder = document.createElement('span');
    holder.className = 'employee-menu-icon';
    holder.setAttribute('aria-hidden', 'true');
    holder.innerHTML = icon(iconName);
    button.append(holder, document.createTextNode(label));
    button.addEventListener('click', onClick);
    return button;
  }
  function ensureMoreAdjust(root) {
    const account = root.querySelector('.side .account-menu');
    if (!account || account.querySelector('.employee-more-adjust')) return;
    account.prepend(moreButton('employee-more-adjust', 'adjust', 'Solicitar ajuste', () => openAdjust(root)));
  }
  /* Minhas solicitações DENTRO do Mais (2026-12-26, correção do Fábio):
     não é botão que leva pra tela Ponto e rola — é a mesma seção
     ACOMPANHAMENTO · Minhas solicitações, movida pra dentro do Mais.
     Move o nó real renderizado pela tela Ponto (lista, status e o
     botão Editar e reenviar seguem os existentes, com os handlers).
     A cada nova renderização do Ponto, a seção nova substitui a
     anterior no Mais; navegando pra outra tela, ela continua no Mais. */
  function requestsSectionIn(scope) {
    return Array.from(scope.querySelectorAll('.worker-section'))
      .find((el) => {
        const title = el.querySelector('h2');
        return title && title.textContent.trim() === 'Minhas solicitações';
      }) || null;
  }
  /* Minhas solicitações recolhida (2026-12-26, pedido do Fábio): a lista
     inteira aberta deixava o Mais enorme pra quem tem muitas. Agora é um
     botão/cartão fechado; tocando, abre com escolha do mês (mês atual
     como padrão) e mostra só as daquele mês; tocando de novo, minimiza.
     Pendentes aparecem no contador do botão fechado. Datas sempre em
     formato brasileiro. Nenhuma regra de solicitação muda. */
  const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function requestMonthKey(card) {
    const small = card.querySelector('summary small');
    const text = small ? small.textContent : '';
    let match = text.match(/(\d{4})-(\d{2})-\d{2}/);
    if (match) return match[1] + '-' + match[2];
    match = text.match(/\d{2}\/(\d{2})\/(\d{4})/);
    if (match) return match[2] + '-' + match[1];
    return '';
  }
  function normalizeRequestDates(section) {
    section.querySelectorAll('.worker-request-card summary small').forEach((small) => {
      small.textContent = small.textContent.replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3/$2/$1');
    });
  }
  function ensureRequestsCollapsed(section) {
    if (!section || section.dataset.requestsCollapsed) return;
    const list = section.querySelector('.worker-request-list');
    if (!list) return;
    section.dataset.requestsCollapsed = '1';
    normalizeRequestDates(section);
    const cards = Array.from(list.querySelectorAll('.worker-request-card'));
    cards.forEach((card) => { card.dataset.requestMonth = requestMonthKey(card); });
    const pending = cards.filter((card) => {
      const chip = card.querySelector('.worker-status-chip');
      return chip && /^(Pendente|Revisar)$/.test(chip.textContent.trim());
    }).length;
    const now = new Date();
    const currentMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    const months = Array.from(new Set(cards.map((card) => card.dataset.requestMonth).filter(Boolean)));
    if (!months.includes(currentMonth)) months.push(currentMonth);
    months.sort().reverse();

    const head = section.querySelector('.worker-section-head');
    if (head) head.hidden = true;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'employee-requests-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    const holder = document.createElement('span');
    holder.className = 'employee-menu-icon';
    holder.setAttribute('aria-hidden', 'true');
    holder.innerHTML = icon('requests');
    const texts = document.createElement('span');
    texts.className = 'employee-requests-toggle-texts';
    const title = document.createElement('b');
    title.textContent = 'Minhas solicitações';
    const subtitle = document.createElement('small');
    subtitle.textContent = pending
      ? pending + (pending === 1 ? ' aguardando resposta' : ' aguardando resposta')
      : cards.length
        ? 'Toque para ver por mês'
        : 'Você ainda não tem solicitações';
    texts.append(title, subtitle);
    const chevron = document.createElement('span');
    chevron.className = 'employee-requests-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = '›';
    toggle.append(holder, texts);
    if (pending) {
      const badge = document.createElement('span');
      badge.className = 'employee-requests-badge';
      badge.textContent = String(pending);
      toggle.appendChild(badge);
    }
    toggle.appendChild(chevron);

    const body = document.createElement('div');
    body.className = 'employee-requests-body';
    body.hidden = true;
    const filterLabel = document.createElement('label');
    filterLabel.className = 'employee-requests-filter';
    const filterText = document.createElement('span');
    filterText.textContent = 'Mês';
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Escolher o mês das solicitações');
    months.forEach((key) => {
      const option = document.createElement('option');
      option.value = key;
      const [year, month] = key.split('-');
      const label = MONTH_NAMES[Number(month) - 1] + ' de ' + year;
      option.textContent = label.charAt(0).toUpperCase() + label.slice(1);
      select.appendChild(option);
    });
    const allOption = document.createElement('option');
    allOption.value = 'todos';
    allOption.textContent = 'Todos os meses';
    select.appendChild(allOption);
    select.value = currentMonth;
    filterLabel.append(filterText, select);
    const empty = document.createElement('article');
    empty.className = 'worker-empty employee-requests-empty';
    empty.hidden = true;
    body.append(filterLabel, list, empty);
    section.append(toggle, body);

    function applyMonth() {
      let visible = 0;
      cards.forEach((card) => {
        const show = select.value === 'todos' || card.dataset.requestMonth === select.value;
        card.hidden = !show;
        if (show) visible += 1;
      });
      const originalEmpty = list.querySelector('.worker-empty');
      if (originalEmpty) originalEmpty.hidden = cards.length > 0;
      if (!cards.length) {
        empty.textContent = 'Você ainda não tem solicitações.';
        empty.hidden = false;
      } else if (!visible) {
        empty.textContent = pending
          ? 'Nenhuma solicitação neste mês. Você tem ' + pending +
            (pending === 1 ? ' aguardando resposta' : ' aguardando resposta') +
            ' em outro mês — troque o mês acima para ver.'
          : 'Nenhuma solicitação neste mês.';
        empty.hidden = false;
      } else {
        empty.hidden = true;
      }
    }
    select.addEventListener('change', applyMonth);
    toggle.addEventListener('click', () => {
      const opening = body.hidden;
      body.hidden = !opening;
      toggle.setAttribute('aria-expanded', String(opening));
      section.classList.toggle('employee-requests-open', opening);
      if (opening) { select.value = currentMonth; applyMonth(); }
    });
    applyMonth();
  }
  function ensureRequestsInMore(root) {
    const side = root.querySelector('.side');
    const main = root.querySelector('.main');
    if (!side || !main) return;
    const fresh = requestsSectionIn(main);
    if (!fresh) return;
    const previous = requestsSectionIn(side);
    fresh.classList.add('employee-more-requests-section');
    ensureRequestsCollapsed(fresh);
    if (previous && previous !== fresh) previous.replaceWith(fresh);
    else if (!previous) {
      const account = side.querySelector('.account-menu');
      if (account) account.after(fresh);
      else side.appendChild(fresh);
    }
  }
  function syncTitle(root) {
    const title = root.querySelector('#title');
    const view = title && TITLE_VIEW[String(title.textContent || '').trim()];
    if (view && !root.classList.contains('employee-more-open')) setActive(root, view);
  }
  function enhance() {
    const root = layout();
    if (!root) return;
    ensureHeader(root);
    ensureBottomNav(root);
    ensureTimelineIcons(root);
    ensureMenuIcons(root);
    ensureMoreAdjust(root);
    ensureRequestsInMore(root);
    root.querySelectorAll('.employee-shortcuts').forEach((el) => el.remove());
    syncTitle(root);
    const close = root.querySelector('.side .close-menu');
    if (close && !close.dataset.employeeVisualBound) {
      close.dataset.employeeVisualBound = '1';
      close.addEventListener('click', () => { closeMore(root); syncTitle(root); });
    }
    root.querySelectorAll('.side [data-view]').forEach((button) => {
      if (button.dataset.employeeVisualBound) return;
      button.dataset.employeeVisualBound = '1';
      button.addEventListener('click', () => {
        closeMore(root);
        const view = button.getAttribute('data-view');
        setActive(root, TITLE_VIEW[button.textContent.trim()] || view || 'more');
      });
    });
  }
  const observer = new MutationObserver(enhance);
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  document.addEventListener('keydown', (event) => {
    const root = layout();
    if (event.key === 'Escape' && root && root.classList.contains('employee-more-open')) {
      closeMore(root); syncTitle(root);
    }
  });
  enhance();
})();

'use strict';
/* UX P0 (2026-12-22): rotula cada célula com o título da coluna (data-label),
   como no Portal do Parceiro, para a tabela virar cartão no celular
   (ux-p0.css). Não altera dados, valores nem fluxo: só anota o DOM já
   renderizado. Tabelas novas (SPA) são anotadas via MutationObserver. */
(function () {
  var WRAPS = '.table-wrap, .demo-table-wrap, .timesheet-document-table';

  function labelTable(table) {
    var headRow = table.querySelector('thead tr');
    if (!headRow) return;
    var headers = Array.prototype.map.call(headRow.children, function (th) {
      return (th.textContent || '').replace(/\s+/g, ' ').trim();
    });
    if (!headers.length) return;
    var rows = table.querySelectorAll('tbody tr, tfoot tr');
    Array.prototype.forEach.call(rows, function (row) {
      var col = 0;
      Array.prototype.forEach.call(row.children, function (cell) {
        if (cell.tagName !== 'TD' && cell.tagName !== 'TH') return;
        var span = parseInt(cell.getAttribute('colspan') || '1', 10) || 1;
        if (span > 1) {
          cell.classList.add('ux-colspan');
          if (!cell.hasAttribute('data-label')) cell.setAttribute('data-label', '');
        } else if (!cell.hasAttribute('data-label')) {
          cell.setAttribute('data-label', headers[col] || '');
        }
        col += span;
      });
    });
  }

  function labelAll(root) {
    var scope = root && root.querySelectorAll ? root : document;
    Array.prototype.forEach.call(scope.querySelectorAll(WRAPS), function (wrap) {
      var label = wrap.getAttribute('aria-label');
      if (label && /deslize horizontalmente/i.test(label)) {
        wrap.setAttribute('aria-label', label.replace(/;?\s*deslize horizontalmente[^;]*/i, ''));
      }
      Array.prototype.forEach.call(wrap.querySelectorAll('table'), labelTable);
    });
    if (scope.tagName === 'TABLE') labelTable(scope);
  }

  function start() {
    labelAll(document);
    var pending = false;
    var observer = new MutationObserver(function () {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () {
        pending = false;
        labelAll(document);
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();

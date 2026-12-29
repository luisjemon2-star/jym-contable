/* ---------- Dispositivo: Android, iPhone o computador ---------- */
var MOVIL = window.matchMedia('(max-width:900px),(max-height:500px) and (pointer:coarse)');
(function () {
  var u = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1);
  document.documentElement.classList.add(ios ? 'so-ios' : /Android/.test(u) ? 'so-android' : 'so-pc');
  if (MOVIL.addEventListener) MOVIL.addEventListener('change', function () { if (S.d) pintar(); });
})();
/* Prepara las tablas para el celular: pone a cada celda el nombre de su columna; el PYG muestra un mes a la vez. */
function etiquetar(html) {
  if (html.indexOf('<table') < 0) return html;
  var t = document.createElement('template');
  t.innerHTML = html;
  Array.prototype.forEach.call(t.content.querySelectorAll('table'), function (tb) {
    var nom = Array.prototype.map.call(tb.querySelectorAll('thead th'), function (h) { return h.textContent; });
    var caja = tb.parentNode, ult = nom.length - 1;
    if (tb.querySelector('td.lbl')) {
      if (!MOVIL.matches) return;
      if (!S.mes) S.mes = new Date().getMonth() + 1;
      caja.classList.add('pg');
      Array.prototype.forEach.call(tb.rows, function (f) {
        if (f.cells.length < 3) { f.cells[1].colSpan = 2; return; }
        for (var i = ult - 1; i > 0; i--) if (i !== S.mes) f.deleteCell(i);
      });
      var m = document.createElement('div');
      m.className = 'mesp';
      m.innerHTML = '<label class="l" for="mesp">Mes que quieres ver</label><select id="mesp" onchange="S.mes=+this.value;var y=window.scrollY;pintar();window.scrollTo(0,y)">' +
        nom.slice(1, ult).map(function (n, i) { return '<option value="' + (i + 1) + '"' + (i + 1 === S.mes ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select>';
      caja.parentNode.insertBefore(m, caja);
      return;
    }
    caja.classList.add('tj');
    Array.prototype.forEach.call(tb.tBodies[0].rows, function (f) {
      Array.prototype.forEach.call(f.cells, function (c, i) {
        if (c.colSpan > 1 || !nom[i]) c.classList.add('todo');
        else if (!c.innerHTML.trim()) c.classList.add('nada');
        else {
          c.setAttribute('data-l', nom[i]);
          if (/\S{21,}/.test(c.innerText || c.textContent)) c.classList.add('todo');
        }
      });
    });
  });
  return t.innerHTML;
}


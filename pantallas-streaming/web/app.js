/* Contenedor de la tienda: descarga la página publicada en Apps Script, la muestra
   y conecta sus llamadas (google.script.run) con doPost. No guarda contraseñas. */
(function () {
  var URL_TIENDA = window.URL_TIENDA_PRUEBA || 'https://script.google.com/macros/s/AKfycbz-9ttfZhIIRlxjEOsSkJk6lf-avoLy1Y5tzus00uS8KKTiqLVNVHpm8vfrF1xAxdqK-g/exec';
  var tocado = false;
  function leer(a, k) { try { return a.getItem(k) || ''; } catch (e) { return ''; } }
  function poner(a, k, v) { try { if (v) a.setItem(k, v); else a.removeItem(k); } catch (e) {} }

  /* Nunca reintenta sola: una compra repetida costaría dinero. */
  function llamar(fn, args) {
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, 120000);
    return fetch(URL_TIENDA, { method: 'POST', body: JSON.stringify({ fn: fn, args: args || [] }), credentials: 'omit', signal: c.signal })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }
  /* La sesión dura lo que diga el servidor (6 horas); se conserva al cerrar la app. */
  function guardarSesion() { poner(localStorage, 'tk', leer(sessionStorage, 'tk')); }
  function corredor(bien, mal) {
    return new Proxy({}, { get: function (_, n) {
      if (n === 'withSuccessHandler') return function (f) { return corredor(f, mal); };
      if (n === 'withFailureHandler') return function (f) { return corredor(bien, f); };
      return function () {
        llamar(n, Array.prototype.slice.call(arguments)).then(function (r) { try { if (bien) bien(r); } finally { guardarSesion(); } }, function (e) { if (mal) mal(e); });
      };
    } });
  }
  window.google = { script: { run: corredor(null, null) } };

  /* Botón Atrás de Android: devuelve true si la tienda lo usó. */
  window.atras = function () {
    try {
      var m = document.getElementById('modal'), S = window.S;
      if (m && m.classList.contains('on')) { window.cerrarModal(); return true; }
      if (!S) return false;
      if (S.menu) { S.menu = false; window.pintar(); return true; }
      if (!S.d) { if (['reg', 'ver', 'olvido', 'nueva'].indexOf(S.vista) < 0) return false; window.ir('login'); return true; }
      var p = (S.d.admin ? window.SECCIONES_ADMIN : window.SECCIONES)[0];
      if (S.vista === p[0]) return false;
      if (p[3]) window[p[3]]('', p[0]); else window.ir(p[0]);
      return true;
    } catch (e) { return false; }
  };

  function mostrar(html) {
    if (!leer(sessionStorage, 'tk')) poner(sessionStorage, 'tk', leer(localStorage, 'tk'));
    var extra = Array.prototype.map.call(document.head.querySelectorAll('meta[name],link[rel]'), function (x) { return x.outerHTML; }).join('') + '<title>' + document.title + '</title>';
    var i = html.search(/<head[^>]*>/i);
    if (i >= 0) { i = html.indexOf('>', i) + 1; html = html.slice(0, i) + extra + html.slice(i); }
    document.open(); document.write(html); document.close();
    ['pointerdown', 'keydown'].forEach(function (x) { document.addEventListener(x, function () { tocado = true; }, true); });
  }
  function valida(r) { return r && r.ok && typeof r.html === 'string' && r.html.indexOf('google.script.run') > 0; }

  function iniciar() {
    var guardada = leer(localStorage, 'pagina');
    if (guardada) {
      mostrar(guardada);
      llamar('pagina').then(function (r) {
        if (!valida(r) || r.html === guardada) return;
        poner(localStorage, 'pagina', r.html);
        // Versión nueva: se muestra ya si nadie ha tocado nada; si no, al abrir de nuevo.
        if (!tocado && !leer(sessionStorage, 'recargada')) { poner(sessionStorage, 'recargada', '1'); location.reload(); }
      }, function () {});
      return;
    }
    var txt = document.getElementById('txt'), carga = document.getElementById('carga'), otra = document.getElementById('otra');
    txt.textContent = 'Abriendo la tienda'; carga.hidden = false; otra.hidden = true;
    llamar('pagina').then(function (r) {
      if (!valida(r)) throw new Error('respuesta');
      poner(localStorage, 'pagina', r.html); mostrar(r.html);
    }).catch(function () {
      txt.textContent = 'No pudimos abrir la tienda. Revisa tu conexión a internet.';
      carga.hidden = true; otra.hidden = false; otra.onclick = iniciar;
    });
  }
  /* Hay que esperar a que esta página termine de cargar: antes de eso document.open() no la reemplaza
     y la tienda queda dentro de la pantalla de carga, con sus estilos. */
  function listo() { setTimeout(iniciar, 0); }
  if (document.readyState === 'complete') listo(); else window.addEventListener('load', listo);
})();

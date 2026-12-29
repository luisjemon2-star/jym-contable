"""Cambios de la versión 2.9 sobre Index.html 2.8. Cada texto buscado debe existir las veces indicadas."""
LIMPIAR = """<body>
<script>
/* La app de Android 1.0.0 escribe la tienda dentro de su pantalla de carga: aquí se quitan esa pantalla y sus estilos. */
(function () {
  if (!document.getElementById('carga')) return;
  Array.prototype.forEach.call(document.head.querySelectorAll('style'), function (x) { x.remove(); });
  Array.prototype.forEach.call(document.querySelectorAll('#txt,#carga,#otra,body>img[src="icon-192.png"]'), function (x) { x.remove(); });
})();
</script>"""
CAMBIOS = [
    ("<body>", LIMPIAR, 1),
    ("pantallas-v1.0.0/Pantallas-Streaming-1.0.0.apk", "pantallas-v1.0.1/Pantallas-Streaming-1.0.1.apk", 1),
    ("var VERSION_PAGINA = '2.8';", "var VERSION_PAGINA = '2.9';", 1),
]
def aplicar(h):
    malos = [(h.count(v), n, v[:110]) for v, _, n in CAMBIOS if h.count(v) != n]
    if malos: raise AssertionError(malos)
    for viejo, nuevo, n in CAMBIOS: h = h.replace(viejo, nuevo)
    return h

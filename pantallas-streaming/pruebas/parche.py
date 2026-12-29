"""Cambios de la versión 2.8 sobre Index.html 2.7. Cada texto buscado debe existir las veces indicadas."""
import os
D = os.path.dirname(os.path.abspath(__file__))
leer = lambda n: open(os.path.join(D, n), encoding='utf-8').read()
EDITAR = "'<button class=\"mini\" onclick=\"S.edit=\\'' + esc(p.id) + '\\';pintar()\">Editar</button>"
CAMBIOS = [
    ("</style>", leer('estilo.css') + "</style>", 1),
    ("function vacio(t) {", leer('funciones.js') + "function vacio(t) {", 1),
    ("  grafico: '<path", "  descarga: '<path d=\"M12 3v11m0 0 4.5-4.5M12 14 7.5 9.5M4 20h16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>',\n  grafico: '<path", 1),
    ("['guia', 'Cómo comprar', 'play', '', 'Cómo comprar']]", "['guia', 'Cómo comprar', 'play', '', 'Cómo comprar'], ['app', 'Instalar app', 'descarga', '', 'Instalar la app']]", 1),
    ("'abrirSistema', 'Sistema y capacidad']]", "'abrirSistema', 'Sistema y capacidad'], ['app', 'Instalar app', 'descarga', '', 'Instalar la app']]", 1),
    ("} else if (S.vista === 'sistema') {", "} else if (S.vista === 'app') {\n    a.innerHTML = app(vistaApp());\n  } else if (S.vista === 'sistema') {", 1),
    ("if (d) recordarVista(S.vista);", "if (d) recordarVista(S.vista);\n  if (S.ult !== S.vista) { S.ult = S.vista; window.scrollTo(0, 0); }", 1),
    ("h += graficos(I.resumen) + '<div style=\"height:14px\"></div>';", "if (!MOVIL.matches) h += graficos(I.resumen) + '<div style=\"height:14px\"></div>';", 1),
    ("'<div class=\"filtros\"><select onchange=\"S.fi.plat", "'<div class=\"filtros finv\"><select onchange=\"S.fi.plat", 1),
    ("h += '<p class=\"mut\" style=\"margin:0 0 8px\">' + lista.length + ' perfil'",
     "if (MOVIL.matches) h += '<details class=\"glass card grafs\"><summary>Ver gráficos del inventario</summary>' + graficos(I.resumen) + '</details>' +\n    (Object.keys(S.sel).length ? '<button class=\"pri flota\" onclick=\"abrirRecordatorios()\">' + ico('wa') + 'Enviar WhatsApp (' + Object.keys(S.sel).length + ')</button>' : '');\n  h += '<p class=\"mut\" style=\"margin:0 0 8px\">' + lista.length + ' perfil'", 1),
    (EDITAR, "(avisable(p) && waNumero(p.telefono) ? '<button class=\"mini' + (S.enviados[p.id] ? '' : ' pri') + '\" onclick=\"enviarAviso(\\'' + esc(p.id) + '\\',\\'' + grupoAviso(p) + '\\',this)\">' + (S.enviados[p.id] ? 'Enviado ✓' : ico('wa') + 'Avisar') + '</button> ' : '') +\n        " + EDITAR, 1),
    ("'<button class=\"pri\" onclick=\"S.edit=\\'nueva\\';pintar()\">+ Agregar cuenta</button></div>';", "'<button class=\"pri' + (S.edit ? '' : ' flota') + '\" onclick=\"S.edit=\\'nueva\\';pintar();window.scrollTo(0,0)\">+ Agregar cuenta</button></div>';", 1),
    ("h += '<div class=\"grid\">' + I.cuentas.map(function (c) {",
     "var qc = (S.qcta || '').toLowerCase(), lc = I.cuentas.filter(function (c) {\n    return !qc || [c.id, c.plataforma, c.correo, c.nota].join(' ').toLowerCase().indexOf(qc) >= 0 || I.perfiles.some(function (p) { return p.correo === c.correo && p.plataforma === c.plataforma && (p.cliente + ' ' + p.telefono).toLowerCase().indexOf(qc) >= 0; });\n  });\n" +
     "  h += '<input id=\"fq\" class=\"busca\" style=\"margin-bottom:14px\" placeholder=\"Buscar cuenta, correo o cliente\" aria-label=\"Buscar cuenta\" value=\"' + esc(S.qcta || '') + '\" oninput=\"S.qcta=this.value;filtrarDespues()\">' + (lc.length ? '' : vacio('No hay cuentas con esa búsqueda.'));\n  h += '<div class=\"grid\">' + lc.map(function (c) {", 1),
    ("var VERSION_PAGINA = '2.7';", "var VERSION_PAGINA = '2.8';", 1),
]
def aplicar(h):
    malos = [(h.count(v), n, v[:110]) for v, _, n in CAMBIOS if h.count(v) != n]
    if malos: raise AssertionError(malos)
    for viejo, nuevo, n in CAMBIOS: h = h.replace(viejo, nuevo)
    return h

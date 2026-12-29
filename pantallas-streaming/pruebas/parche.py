"""Cambios de la versión 2.7 sobre Index.html. Cada texto buscado debe existir las veces indicadas."""
import os
D = os.path.dirname(os.path.abspath(__file__))
leer = lambda n: open(os.path.join(D, n), encoding='utf-8').read()
CAMBIOS = [
    ("@media (max-width:900px){", "@media (max-width:900px),(max-height:500px) and (pointer:coarse){", 2),
    ("</style>", leer('estilo.css') + "</style>", 1),
    ("/* ---------- Pantallas de acceso ---------- */", leer('funciones.js') + "/* ---------- Pantallas de acceso ---------- */", 1),
    ("var d = S.d, adm = d && d.admin, tabs = adm ? SECCIONES_ADMIN : SECCIONES;", "var d = S.d, adm = d && d.admin, tabs = adm ? SECCIONES_ADMIN : SECCIONES;\n  cuerpo = etiquetar(cuerpo);", 1),
    ('onclick="S.menu=true;pintar()">\' + ico(\'menu\') + \'<span>Más', 'onclick="S.menu=!S.menu;pintar()">\' + ico(\'menu\') + \'<span>Más', 1),
    ("var VERSION_PAGINA = '2.6';", "var VERSION_PAGINA = '2.7';", 1),
]
def aplicar(h):
    for viejo, nuevo, n in CAMBIOS:
        assert h.count(viejo) == n, (h.count(viejo), viejo)
        h = h.replace(viejo, nuevo)
    return h

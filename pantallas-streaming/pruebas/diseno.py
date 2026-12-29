"""Recorre todas las secciones con datos inventados en Android, iPhone y computador."""
import json, sys, os
from playwright.sync_api import sync_playwright
from parche import aplicar
base = json.load(open('p.json'))['html']
paginas = {'antes': base, 'despues': aplicar(base)} if "VERSION_PAGINA = '2.8'" in base else {'despues': base}
os.makedirs('capturas', exist_ok=True)
largo = 'cuenta.compartida.familia2026@correoejemplo.com'
perf = lambda i, e: dict(id='N%03d' % i, plataforma='Netflix' if i % 2 else 'Disney+', correo=largo, perfil='Cliente de Prueba %d' % i, perfilCuenta='Perfil %d' % (i % 5 + 1), pin='1234', estado=e, cliente='' if e == 'Libre' else 'Cliente de Prueba', telefono='' if e == 'Libre' else '3000000000', vence='05/01/2027', dias=8, precio=15000, compra='2026-12-05', renovacion='')
MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
def fila(c, v):
    n = [v] * 12 + [v * 12]
    return dict(concepto=c, nums=n, textos=['$' + format(x, ',').replace(',', '.') for x in n])
res = [dict(plataforma='Netflix', libres=12, activos=30, porVencer=4, vencidos=3), dict(plataforma='Disney+', libres=8, activos=14, porVencer=2, vencidos=1)]
clis = [dict(nombre='Cliente de Prueba %d' % i, usuario='clienteprueba%d' % i, whatsapp='573000000000', correo=largo, saldo=25000, tipo='Cliente', verificado=i % 2) for i in range(6)]
ped = [dict(numero='PS-10%02d' % i, fecha='28/12/2026 10:15', cliente='Cliente de Prueba', usuario='clienteprueba', whatsapp='573000000000', plataforma='Netflix', correo=largo, perfil='Perfil 3', idPerfil='N003', vence='27/01/2027', activo=True, estado='Activo', valor=15000, tipo='COMPRA', original='', historial='') for i in range(5)]
comunes = dict(ok=True, version='2.9', nombre='Usuario de Prueba', tienda='https://ejemplo.com/tienda', whatsapp='573000000000')
R = {
 'cliente': {'panel': dict(comunes, admin=False, tipo='Distribuidor', saldo=1250000, recargaMin=5000, soporteMaxMb=5, pago='Datos de pago de ejemplo', recargaAuto=None, llaves=[dict(banco='Bancolombia', llave='@ejemplo', titular='Titular de Ejemplo')],
    ofertas=[dict(plataforma=p, disponibles=d, precio=15000) for p, d in [('Netflix', 8), ('Disney+', 2), ('Netflix Privado', 4)]],
    pantallas=[dict(perf(1, 'Activo'), pedido='PS-1001', clave='ejemplo123', venceFecha='05/01/2027', renovarHasta='04/02/2027', meses=1, atraso=0, renovarBloqueada=False), dict(perf(2, 'Vencido'), pedido='PS-1002', clave='ejemplo123', venceFecha='05/11/2026', renovarHasta='', meses=2, atraso=62, renovarBloqueada=True)],
    solicitudes=[dict(id='R-1', fecha='28/12/2026 9:00', valor=50000, estado='Aprobada', tipo='RECARGA AUTO')], movimientos=[dict(tipo='COMPRA', fecha='28/12/2026 9:00', valor=-15000, saldo=1, pedido=dict(numero='PS-1001', plataforma='Netflix', cambios=[])), dict(tipo='RECARGA', fecha='28/12/2026 9:00', valor=50000, saldo=1)],
    prov=dict(propio='Mi tienda', nombre='Más plataformas', productos=[dict(id=i, titulo=t, cat='Cuenta completa', stock=9, precio=32000) for i, t in enumerate(['HBO Max Platino pantalla', 'Prime Video', 'Spotify Premium 3 meses'])], compras=[dict(numero='PV-1', producto='Prime Video', estado='Entregado', fecha='28/12/2026 9:00', precio=9000, datos='Correo: ' + largo + '\nClave: ejemplo')])),
  'codigos': dict(ok=True, minutos=30, cuentas=[dict(plataforma='Netflix', correo=largo)], codigos=[dict(plataforma='Netflix', correo=largo, fecha='28/12/2026 10:00', asunto='Tu código de inicio de sesión', codigo='482913', botones=[]), dict(plataforma='Netflix', correo=largo, fecha='28/12/2026 10:00', asunto='Actualizar hogar', codigo='', botones=[dict(url='https://ejemplo.com', texto='Sí, la envié yo')])])},
 'admin': {'panel': dict(comunes, admin=True, tipo='', saldo=0),
  'adminPanel': dict(ok=True, resumen=res, enCurso=[dict(nombre='Cliente de Prueba', usuario='clienteprueba', fecha='28/12/2026 10:15', detalle='Titular: Cliente de Prueba', valor=50013)], clientes=clis, pagos=[dict(id='g1', banco='Bancolombia', estado='Nombre distinto', valor=20007, pagador='Persona de Ejemplo', fecha='28/12/2026', solicitud='R-2', usuario='clienteprueba1')], pendientes=[dict(id='R-3', nombre='Cliente de Prueba', usuario='clienteprueba', valor=30000, fecha='28/12/2026', nota='', soporte='https://ejemplo.com/x')]),
  'adminPedidos': dict(ok=True, pedidos=ped, libres=[]),
  'adminInventario': dict(ok=True, resumen=res, tienda='', clientes=clis, perfiles=[perf(i, e) for i, e in enumerate(['Libre', 'Activo', 'Vence pronto', 'Vencido', 'Activo', 'Libre'] * 10)], cuentas=[dict(id='C0%d' % i, plataforma='Netflix', correo=largo, clave='ejemplo123', tipo='Compartida', estado='Activa', costo=45000, enUso=3, perfiles=5, max=5, madre='', nota='') for i in range(12)]),
  'adminClientes': dict(ok=True, tipos=['Cliente', 'Distribuidor', 'Mayorista'], precios=[dict(plataforma=p, Cliente=15000, Distribuidor=13000, Mayorista=12000) for p in ['Netflix', 'Disney+']], clientes=clis),
  'adminPyg': dict(ok=True, titulo='PYG 2026', meses=MES, categorias=[dict(id='PUBLICIDAD', nombre='Publicidad')], gastos=[dict(concepto='Publicidad', fecha='01/12/2026', detalle='Anuncios', valor=50000)], filas=[dict(seccion=True, concepto='INGRESOS'), fila('Ventas de pantallas', 2450000), dict(seccion=True, concepto='COSTOS'), fila('Costo de cuentas', 900000), fila('Total gastos financieros', 20000), fila('Total otros gastos', 80000), fila('UTILIDAD NETA', 1450000)]),
  'adminProveedor': dict(ok=True, configurado=True, activador=True, url='https://ejemplo.com', saldo=125000, sync='28/12/2026 10:00', propio='Mi tienda', nombre='Más plataformas', catalogo=[dict(id=i, titulo=t, cat='Cuenta completa', stock=i * 3, costo=9000, precio=14000 if i else 0, mostrar=bool(i)) for i, t in enumerate(['HBO Max Platino pantalla', 'Prime Video', 'Spotify Premium 3 meses', 'Crunchyroll'])], compras=[dict(numero='PV-1', fecha='28/12/2026', cliente='Cliente de Prueba', usuario='clienteprueba', producto='Prime Video', costo=9000, precio=14000, estado='Entregado')]),
  'adminSistema': dict(ok=True, version='2.9', clientes=120, verificados=110, perfiles=74, correosRestantes=88, celdas=123456, buzon=True, activadorPagos=True)}}
FALSO = "sessionStorage.setItem('tk','x');var RR=%s;function _c(b){return new Proxy({},{get:function(_,n){if(n=='withSuccessHandler')return _c;if(n=='withFailureHandler')return function(){return _c(b)};return function(){var r=RR[n]?JSON.parse(JSON.stringify(RR[n])):{ok:false,error:'x '+n};setTimeout(function(){b&&b(r)},20)}}})}window.google={script:{run:_c()}};"
def recorrido(g, cual, eq):
    """Usa la barra como una persona: baja, cambia de sección y mira si los controles están en pantalla."""
    n = 0
    def ok(t, c):
        nonlocal n
        print('OK   ' if c else 'FALLA', cual, eq, 'recorrido:', t); n += (cual == 'despues' and not c)
    ver = lambda sel: g.evaluate("s=>{var e=[...document.querySelectorAll(s)].find(x=>x.getBoundingClientRect().height);if(!e)return false;var r=e.getBoundingClientRect(),b=document.querySelector('.barra-inf').getBoundingClientRect().top;if(r.top<0||r.bottom>b+1)return false;var q=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return e.contains(q)||e===q}", sel)
    def tocar(t):
        g.evaluate("scrollTo(0,99999)"); g.wait_for_timeout(150)
        g.locator('.barra-inf button', has_text=t).tap(); g.wait_for_timeout(500)
    try:
        g.evaluate("S.menu=false;S.edit='';pintar()")
        for ida in ('Inventario', 'Cuentas', 'Inventario'):
            tocar(ida); y = g.evaluate('scrollY'); ok(ida + ' abre arriba (scroll %d)' % y, y < 5)
            if ida == 'Inventario': ok('se ve el buscador al entrar', ver('#fq') or eq == 'iphone-horizontal'); ok('se ven los filtros', ver('select[aria-label=Estado]'))
            else: ok('se ve Agregar cuenta al entrar', ver('button.pri'))
        ok('se ve recordatorios por WhatsApp al entrar', ver('button[onclick^=marcarTodos]') or eq in ('iphone-horizontal', 'android-pequeno'))
        g.evaluate("scrollTo(0,4000)"); g.wait_for_timeout(200); ok('el buscador sigue al bajar', ver('#fq'))
        if cual == 'antes': return n
        g.fill('#fq', 'Prueba 27'); g.wait_for_timeout(600); ok('buscar encuentra 1 perfil', g.locator('.tj tbody tr').count() == 1 and g.evaluate("document.activeElement.id") == 'fq')
        g.fill('#fq', ''); g.wait_for_timeout(500); g.select_option('select[aria-label=Estado]', 'Vencido'); g.wait_for_timeout(200); ok('filtra vencidos', g.locator('.tj tbody tr').count() == 10)
        g.evaluate("window._u=[];window.open=function(u){_u.push(u)};0")
        g.locator('button', has_text='Avisar').first.tap(); u = g.evaluate('_u[0]'); ok('Avisar abre WhatsApp con el mensaje', bool(u) and u.startswith('https://wa.me/573000000000?text=') and 'VENCI' in u.upper())
        g.locator('.tj input[type=checkbox]').nth(1).tap(); g.wait_for_timeout(300); ok('boton flotante Enviar', ver('button.flota')); g.screenshot(path='capturas/uso-%s-1.png' % eq)
        g.locator('button.flota').tap(); g.wait_for_timeout(300); ok('abre los mensajes', g.locator('#modal textarea').count() == 1); g.evaluate("cerrarModal();S.sel={};S.fi.estado='';pintar()")
        tocar('Cuentas'); g.screenshot(path='capturas/uso-%s-2.png' % eq); g.fill('#fq', 'nohay'); g.wait_for_timeout(500); ok('Cuentas: busqueda vacia avisa', g.get_by_text('No hay cuentas').count() == 1); g.fill('#fq', 'C07'); g.wait_for_timeout(500); ok('Cuentas: encuentra una', g.locator('.grid>.prod').count() == 1); g.fill('#fq', ''); g.wait_for_timeout(500)
        g.evaluate("scrollTo(0,2000)"); g.locator('button.flota').tap(); g.wait_for_timeout(300); ok('Agregar cuenta abre el formulario', ver('#cp') or (eq == 'iphone-horizontal' and g.locator('#cp').count() == 1)); g.screenshot(path='capturas/uso-%s-3.png' % eq)
        ok('Crear y Cancelar presentes', g.get_by_text('Crear cuenta y perfiles').count() == 1); g.evaluate("S.edit='';pintar()")
        g.locator('.barra-inf button', has_text='Más').tap(); g.wait_for_timeout(200); g.locator('.mitem', has_text='Instalar app').tap(); g.wait_for_timeout(300); ok('menu Instalar app', g.locator('a.baja').count() == 1 and g.locator('a.baja').get_attribute('href').endswith('.apk')); g.screenshot(path='capturas/uso-%s-4.png' % eq, full_page=True)
    except Exception as e: ok('error ' + str(e)[:300], False)
    return n
def en_la_app(p):
    """La tienda dentro de la app de Android: primera vez (descarga) y siguientes (copia guardada)."""
    n = 0; nav = p.chromium.launch(); web = os.path.join('..', 'web')
    for version in ('app-1.0.0.js', os.path.join(web, 'app.js')):
        for cual, html in paginas.items():
            for rol in ('cliente', 'admin'):
                ctx = nav.new_context(**dict(p.devices['Pixel 7'], device_scale_factor=1)); g = ctx.new_page(); errs = []
                g.on('pageerror', lambda e: errs.append(str(e)))
                def servir(r):
                    ruta = r.request.url.split('/')[-1]
                    if r.request.method == 'POST':
                        d = json.loads(r.request.post_data)
                        return r.fulfill(json={'ok': True, 'version': 'x', 'html': html} if d['fn'] == 'pagina' else R[rol].get(d['fn'], {'ok': False, 'error': 'x'}), headers={'Access-Control-Allow-Origin': '*'})
                    r.fulfill(path=version if ruta == 'app.js' else os.path.join(web, ruta or 'index.html'))
                g.route('https://app.test/**', servir)
                g.add_init_script("window.URL_TIENDA_PRUEBA='https://app.test/exec';try{localStorage.setItem('tk','x')}catch(e){}")
                for vez in ('primera', 'siguiente'):
                    g.goto('https://app.test/'); g.wait_for_function("window.S&&S.d", timeout=15000); g.wait_for_timeout(500)
                    for s in g.evaluate("(S.d.admin?SECCIONES_ADMIN:SECCIONES).map(x=>x[0])"):
                        g.evaluate("v=>{var t=(S.d.admin?SECCIONES_ADMIN:SECCIONES).filter(x=>x[0]==v)[0];t[3]?window[t[3]]('',v):ir(v);scrollTo(0,0)}", s); g.wait_for_timeout(350)
                        m = g.evaluate("""()=>{var q=s=>document.querySelector(s).getBoundingClientRect(),t=q('.topbar'),c=document.querySelector('.main').firstElementChild.getBoundingClientRect();
                          return {barra:[t.left,t.top,t.width],contenido:Math.round(c.top),restos:document.querySelectorAll('#carga,#otra,#txt').length,W:innerWidth}}""")
                        bien = m['barra'][0] == 0 and m['barra'][1] >= 0 and m['barra'][2] == m['W'] and m['contenido'] >= 56 and not m['restos'] and not errs
                        print('OK   ' if bien else 'FALLA', cual, 'app', version.split('/')[-1], vez, rol, s, '' if bien else m, errs)
                        if cual == 'despues' and not bien: n += 1
                        if rol == 'cliente' and vez == 'siguiente' and version == 'app-1.0.0.js' and s in ('tienda', 'mis', 'recargar'): g.screenshot(path='capturas/app-%s-%s.png' % (cual, s))
                ctx.close()
    nav.close(); return n
fallas = 0
with sync_playwright() as p:
    fallas += en_la_app(p)
    casos = [('android', p.chromium, p.devices['Pixel 7']), ('android-pequeno', p.chromium, dict(p.devices['Pixel 7'], viewport=dict(width=360, height=640))), ('iphone', p.webkit, p.devices['iPhone 14']), ('iphone-horizontal', p.webkit, p.devices['iPhone 14 Pro Max landscape']), ('pc', p.chromium, dict(viewport=dict(width=1366, height=768)))]
    for eq, motor, disp in casos:
        nav = motor.launch(); movil = eq != 'pc'
        for cual, html in paginas.items():
            if cual == 'antes' and eq != 'android': continue
            for rol in ('cliente', 'admin'):
                ctx = nav.new_context(**dict(disp, device_scale_factor=1)); g = ctx.new_page(); errs = []
                g.on('pageerror', lambda e: errs.append(str(e)))
                cuerpo = html.replace('<head>', '<head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><script>' + FALSO.replace('%s', json.dumps(R[rol])) + '</script>', 1)
                g.route('https://tienda.test/', lambda r: r.fulfill(content_type='text/html; charset=utf-8', body=cuerpo))
                g.goto('https://tienda.test/'); g.wait_for_function('S.d'); g.wait_for_timeout(300)
                for s in g.evaluate("(S.d.admin?SECCIONES_ADMIN:SECCIONES).map(x=>x[0])"):
                    g.evaluate("v=>{var t=(S.d.admin?SECCIONES_ADMIN:SECCIONES).filter(x=>x[0]==v)[0];t[3]?window[t[3]]('',v):ir(v);scrollTo(0,0)}", s); g.wait_for_timeout(450)
                    m = g.evaluate("""()=>{var b=document.querySelector('.barra-inf').getBoundingClientRect(),v=visualViewport,W=document.documentElement.clientWidth;
                      return {ancho:document.documentElement.scrollWidth,W:W,iw:innerWidth,barra:b.height>0&&b.bottom<=v.height+1&&b.right<=v.width+1&&b.left>=0,oculta:b.height==0,
                      fuera:[...document.querySelectorAll('.main *,.topbar *')].filter(e=>{var r=e.getBoundingClientRect();return r.width&&r.right>W+1&&!e.closest('.chips,.pg,.tabla:not(.tj)')&&!(b.height==0&&e.closest('.tabla'))&&!e.closest('.sr')}).slice(0,4).map(e=>e.tagName+'.'+e.className+' '+Math.round(e.getBoundingClientRect().right))}}""")
                    bien = (m['barra'] if movil else m['oculta']) and m['ancho'] <= m['W'] and not m['fuera'] and not errs
                    print('OK   ' if bien else 'FALLA', cual, eq, rol, s, '' if bien else m, errs)
                    if cual == 'despues' and not bien: fallas += 1
                    if eq in ('android', 'iphone', 'pc'): g.screenshot(path='capturas/%s-%s-%s-%s.png' % (cual, eq, rol, s), full_page=(cual == 'despues'))
                if rol == 'admin' and movil: fallas += recorrido(g, cual, eq)
                if cual == 'despues' and movil:
                    g.evaluate("S.menu=true;pintar()"); g.wait_for_timeout(400); g.screenshot(path='capturas/mas-%s-%s.png' % (eq, rol))
                    g.locator('.barra-inf button').first.click(timeout=3000); g.wait_for_timeout(300)
                    ok = not g.evaluate("S.menu"); print('OK   ' if ok else 'FALLA', eq, rol, 'la barra funciona con el menú abierto'); fallas += not ok
                    if rol == 'admin':
                        g.evaluate("abrirInv('','inv')"); g.wait_for_timeout(300); g.evaluate("S.edit='N001';pintar()"); g.wait_for_timeout(200)
                        a = g.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth"); print('OK   ' if a else 'FALLA', eq, 'editar perfil'); fallas += not a
                        if eq == 'android': g.screenshot(path='capturas/editar.png', full_page=True)
                ctx.close()
        nav.close()
print('Fallas:', fallas); sys.exit(bool(fallas))
# Última comprobación: página 2.9 publicada

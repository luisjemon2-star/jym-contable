"""Genera todos los iconos de Pantallas Streaming (web y Android) a partir del logo."""
import os, sys, glob
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); RAIZ = os.path.dirname(AQUI)
DEF = '''<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="8" y1="14" x2="56" y2="58"><stop offset="0" stop-color="#22d3ee"/><stop offset=".55" stop-color="#6366f1"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient>
<linearGradient id="f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#14224a"/><stop offset="1" stop-color="#0a0b1f"/></linearGradient>
<radialGradient id="h" cx=".5" cy=".48" r=".5"><stop offset="0" stop-color="#6366f1" stop-opacity=".5"/><stop offset="1" stop-color="#6366f1" stop-opacity="0"/></radialGradient></defs>'''
def marca(c, relleno, onda):
    # Dibujo en una caja de 64 x 64, centrado en (32, 32)
    return (f'<g transform="translate(-1.2 0.6)"><rect x="7" y="18" width="50" height="32" rx="8" fill="{relleno}" stroke="{c}" stroke-width="4.4"/>'
            f'<path d="M27.6 27.1v13.8a1.4 1.4 0 0 0 2.1 1.2l11.6-6.9a1.4 1.4 0 0 0 0-2.4l-11.6-6.9a1.4 1.4 0 0 0-2.1 1.2Z" fill="{c}"/>'
            f'<path d="M23 58h18" stroke="{c}" stroke-width="4.4" stroke-linecap="round"/>'
            f'<path d="M46.4 9.2a11.5 11.5 0 0 1 8.6 4.6M48 2.8a17.5 17.5 0 0 1 12.8 6.8" fill="none" stroke="{onda}" stroke-width="3.4" stroke-linecap="round"/></g>')
def svg(lado, escala, fondo='', redondo=0, mono=False):
    k = lado * escala / 64; t = lado * (1 - escala) / 2
    m = marca('#fff', 'none', '#fff') if mono else marca('url(#g)', '#0b1026', '#22d3ee')
    b = '' if not fondo else f'<rect width="{lado}" height="{lado}" rx="{redondo}" fill="url(#f)"/><rect width="{lado}" height="{lado}" rx="{redondo}" fill="url(#h)"/>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{lado}" height="{lado}" viewBox="0 0 {lado} {lado}">{DEF}{b}<g transform="translate({t} {t}) scale({k})">{m}</g></svg>'
W, R = RAIZ + '/web/', RAIZ + '/android/app/src/main/res/'
tareas = [(W+'icon-512.png', svg(512,.66,1)), (W+'icon-192.png', svg(192,.66,1)), (W+'apple-touch-icon.png', svg(180,.68,1)), (W+'icon-maskable.png', svg(512,.54,1)),
          (W+'favicon.png', svg(64,.84,1,14)), (AQUI+'/logo-1024.png', svg(1024,.66,1,230)), (AQUI+'/logo-transparente.png', svg(1024,.92))]
for d, n in (('mdpi',1),('hdpi',1.5),('xhdpi',2),('xxhdpi',3),('xxxhdpi',4)):
    tareas += [(f'{R}mipmap-{d}/ic_launcher.png', svg(int(48*n),.7,1,int(11*n))),
               (f'{R}mipmap-{d}/ic_launcher_foreground.png', svg(int(108*n),.44)),
               (f'{R}mipmap-{d}/ic_launcher_monochrome.png', svg(int(108*n),.44,mono=True))]
open(W+'icon.svg','w').write(svg(512,.66,1,115))
with sync_playwright() as p:
    nav = p.chromium.launch(executable_path=(glob.glob('/opt/pw-browsers/chromium-*/chrome-linux*/chrome')+[None])[0]); g = nav.new_page()
    for ruta, s in tareas:
        os.makedirs(os.path.dirname(ruta), exist_ok=True); lado = int(s.split('width="')[1].split('"')[0])
        g.set_viewport_size({'width':lado,'height':lado}); g.set_content(f'<style>*{{margin:0}}svg{{display:block}}</style>{s}')
        g.screenshot(path=ruta, omit_background=True)
    nav.close()

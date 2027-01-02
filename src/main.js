import '@fontsource/bricolage-grotesque/500.css';
import '@fontsource/bricolage-grotesque/700.css';
import '@fontsource/bricolage-grotesque/800.css';
import '@fontsource/figtree/400.css';
import '@fontsource/figtree/600.css';
import '@fontsource/figtree/700.css';
import './styles.css';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { App as CapApp } from '@capacitor/app';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Browser } from '@capacitor/browser';
import {
  DEFAULT_ACCOUNTS, balances, pyg, cartera, calcGMF, totalOf, addMonths, frecMonths, PD, CAUS, CART,
  pagoPasivos, reporteDiario, reporteAnual, presupuestoMes, setPresupuesto, quincenas,
  AJUSTE, ANT_REC, ANT_ENT, MED_ANT_CLI, MED_ANT_PRO, CLASES, defaultParams, setParams, claseDe, setGmfAccounts, setUvt, uvtDe, gmfTipoDe, gmfResumen, UVT, GMF_EXENTA_UVT, GMF_BAJO_UVT, BAJO_MONTO_TOPE_UVT,
  anticipos, depreciacion, situacion, pygComparativo, comprasSinFicha, PPE_GRUPO,
} from './engine.js';
import { barChart, lineChart, donut, pairBars, bindCharts, SERIE, SEQ } from './charts.js';
import { parseAviso, esDuplicado, esParTraslado } from './detect.js';
import { parseFactura, renglones, detalleFactura } from './factura.js';
import { registerPlugin, CapacitorHttp } from '@capacitor/core';
import SCRIPT_CORREO from './jym-correo.gs?raw';
import SCRIPT_SYNC from './jym-sync.gs?raw';
import { unir, huellas, sinCambios, paraSync, cifrar, descifrar, derivarClave, nuevaSal } from './sync.js';
const Jym = registerPlugin('Jym');

const WEB_BUILD = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : '';
const VERSION = __APP_VERSION__;
const REPO = __APP_REPO__;
const NATIVE = Capacitor.isNativePlatform();
const KEY = 'jym.data.v1';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const money = (v) => (v < 0 ? '-$' : '$') + fmt.format(Math.abs(Math.round(v || 0)));
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fdate = (iso, y = false) => { if (!iso) return ''; const [Y, M, D] = iso.split('-'); return `${+D} ${MES[+M - 1]}${y ? ' ' + Y : ''}`; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const firstOfMonth = (iso) => iso.slice(0, 8) + '01';
const lastOfMonth = (iso) => { const [y, m] = iso.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

// ---------- Estado ----------
let S = null;
function load() {
  try { S = JSON.parse(localStorage.getItem(KEY)); } catch { S = null; }
  migrate();
}
// ---------- Modo noche: automático (según el celular), claro u oscuro ----------
const mq = window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = (S && S.settings.tema) || 'auto';
  const dark = t === 'oscuro' || (t === 'auto' && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = dark ? '#10152A' : '#EEF1F6';
}
mq.addEventListener?.('change', applyTheme);
function save() {
  localStorage.setItem(KEY, JSON.stringify(S));
  if (!aplicandoSync) programarSync();
  try { localStorage.setItem('jym.nombre', ((S.settings && S.settings.nombre) || '').trim().split(/\s+/)[0] || ''); } catch {}
  setGmfAccounts(S.accounts);
}
function initData(seed) {
  S = {
    movs: seed.movs || [], terceros: seed.terceros || [], conceptos: seed.conceptos || {},
    accounts: seed.accounts || (seed.movs && seed.movs.length ? DEFAULT_ACCOUNTS : [{ name: 'EFECTIVO', type: 'bank', sub: 'efectivo', num: '', color: '#0E9F6E' }]), programados: seed.programados || [],
    presupuesto: seed.presupuesto || { items: [], ingresos: {}, reparto: [0.5, 0.3, 0.2] },
    settings: seed.settings || { desde: firstOfMonth(today()), hasta: lastOfMonth(today()), nombre: '' },
    params: seed.params, activos: seed.activos || [], cierres: seed.cierres || {}, paquetes: seed.paquetes || [],
  };
  migrate();
  save();
}
const accNames = () => moneyAcc().map((a) => a.name);
// Medios de pago: los anticipos son medios "de cruce" (no son dinero); los inactivos no se ofrecen en formularios
const moneyAcc = () => S.accounts.filter((a) => a.type !== 'anticipo');
const banks = (all) => S.accounts.filter((a) => a.type === 'bank' && (all || a.activo !== false));
const cards = (all) => S.accounts.filter((a) => a.type === 'tc' && (all || a.activo !== false));
// Medios que se ofrecen para pagar: activos (y el que ya tenía el registro, si se está editando)
const mediosPago = (actual) => S.accounts.filter((a) => a.type !== 'anticipo' && (a.activo !== false || a.name === actual));
// Movimientos de saldo inicial de un medio
const saldosIni = (n) => S.movs.filter((m) => m.g === n && (m.d || '').toUpperCase() === 'TRASLADO_DE_FONDOS' && (m.e || '').toUpperCase() === 'SALDOS_INICIALES');
const pygS = (d, h) => pyg(S.movs, d, h, S.activos || []);
const isClosed = (iso) => !!(iso && S.cierres && S.cierres[iso.slice(0, 4)] && S.cierres[iso.slice(0, 4)].cerrado);
const grupos = () => S.params.grupos.filter((g) => g.activo !== false).map((g) => g.id);
// Completa parámetros, medios de anticipo y estructuras nuevas en datos de versiones anteriores
function migrate() {
  if (!S) return;
  S.presupuesto = S.presupuesto || { items: [], ingresos: {}, reparto: [0.5, 0.3, 0.2] };
  S.settings.tema = S.settings.tema || 'auto';
  S.activos = S.activos || []; S.cierres = S.cierres || {}; S.paquetes = S.paquetes || []; S.detectados = S.detectados || [];
  if (!S.params) {
    S.params = defaultParams(S.conceptos || {});
    for (const g of S.params.grupos) for (const m of S.movs) if (m.d === g.id && m.e && !g.conceptos.some((c) => c.n === m.e)) g.conceptos.push({ n: m.e, activo: true });
    const known = new Set(S.params.grupos.map((g) => g.id));
    for (const d of new Set(S.movs.map((m) => m.d).filter(Boolean))) if (!known.has(d)) S.params.grupos.push({ id: d, clase: claseDe({ d }) || 'gasto', activo: true, conceptos: [] });
    const sg = S.params.grupos.find((g) => g.id === 'SERVICIOS_GENERALES');
    for (const n of [ANT_REC, ANT_ENT]) if (!sg.conceptos.some((c) => c.n === n)) sg.conceptos.push({ n, activo: true, sistema: true });
    const pas = S.params.grupos.find((g) => g.id === 'PASIVOS');
    if (!pas.conceptos.some((c) => c.n === 'CUOTA EQUIPO FINANCIADO')) pas.conceptos.push({ n: 'CUOTA EQUIPO FINANCIADO', activo: true });
  }
  for (const [n, sentido] of [[MED_ANT_CLI, 'cliente'], [MED_ANT_PRO, 'proveedor']])
    if (!S.accounts.some((a) => a.name === n)) S.accounts.push({ name: n, type: 'anticipo', sentido, color: '#8A93A8', sistema: true });
  // 4x1000 por cuenta: datos anteriores lo tenían fijo por nombre de cuenta
  if (!S.settings.gmfMigrado) {
    for (const a of S.accounts) if (a.type === 'bank' && a.gmf == null && /BBVA \*19[12]7|^LULOBANK$/i.test(a.name)) a.gmf = true;
    S.settings.gmfMigrado = true;
  }
  if (!S.settings.gmfMigrado2) {
    // Tipos de 4x1000; las billeteras con topes quedan como depósito de bajo monto (exentas hasta 65 UVT al mes)
    for (const a of S.accounts) if (a.type === 'bank' && !a.gmfTipo) {
      a.gmfTipo = a.gmf || (a.gmf == null && /BBVA \*19[12]7|^LULOBANK$/i.test(a.name)) ? 'gravada' : /NEQUI|DAVIPLATA|DALE|MOVII|RAPPIPAY/i.test(a.name) ? 'bajo' : 'no';
      delete a.gmf;
    }
    S.settings.gmfMigrado2 = true;
  }
  setUvt(S.settings.uvt);
  setParams(S.params); setGmfAccounts(S.accounts);
  // 1.9.3: desde la 1.8.1 los movimientos nuevos quedaban sin 4x1000 (se calculaba antes del total).
  // Se recalcula una sola vez para los movimientos desde el 6 de diciembre de 2026 que quedaron en 0.
  if (!S.settings.gmfFix193) {
    let n = 0, valor = 0;
    for (const m of [...S.movs].sort((a, b) => (a.f || '').localeCompare(b.f || ''))) {
      if ((m.f || '') < '2026-12-06' || (+m.q || 0) !== 0) continue;
      const q = calcGMF(m, S.movs);
      if (q > 0) { m.q = q; m.s = totalOf(m); n++; valor += q; }
    }
    S.settings.gmfFix193 = true;
    if (n) gmfCorregidos = { n, valor };
  }
  // 1.11: la causación de un ingreso ya no suma dinero a la cuenta, y un ingreso que llega a una tarjeta baja la deuda.
  // Los registros que ya existían conservan el efecto con el que se cuadraron los saldos (no cambia ningún saldo).
  if (!S.settings.fix1110) {
    const tcs = new Set(cards(true).map((a) => a.name.toUpperCase().trim()));
    const U2 = (x) => (x || '').toUpperCase().trim();
    for (const m of S.movs) {
      if (U2(m.d) === 'INGRESO' && U2(m.t) === CAUS && m.g && !tcs.has(U2(m.g))) m.legacyCaja = 1;
      if (U2(m.d) === 'INGRESO' && (U2(m.t) === PD || U2(m.t) === CART) && tcs.has(U2(m.g))) m.legacyTc = 1;
    }
    S.settings.fix1110 = true;
  }
}

// ---------- Clasificación visual de un movimiento ----------
function kind(m) {
  const d = (m.d || '').toUpperCase(), t = (m.t || '').toUpperCase();
  if (t === CAUS || t === AJUSTE) return 'cz';
  if ((m.e || '').toUpperCase() === ANT_REC) return 'in';
  if ((m.e || '').toUpperCase() === ANT_ENT) return 'mv';
  if (d === 'INGRESO' || (d === 'PRESTAMOS' && t === CART)) return 'in';
  if (d === 'TRASLADO_DE_FONDOS' || d === 'PASIVOS' || d === 'PRESTAMOS') return 'mv';
  return 'out';
}
const initials = (s) => (s || '?').replace(/[^A-Za-zÁÉÍÓÚÑ0-9 ]/g, ' ').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '·';
function movRow(m) {
  const k = kind(m);
  const sign = k === 'in' ? '+' : k === 'out' ? '-' : '';
  const sub = [m.t === CAUS ? 'Causado (por pagar)' : m.g, m.i || m.m].filter(Boolean).join(' · ');
  return `<button class="row" data-mov="${m.id}"><div class="dot ${k}">${esc(initials(m.e || m.d))}</div>
    <div class="t"><b>${esc(m.e || m.d || 'Movimiento')}</b><span>${esc(sub)}</span></div>
    <div class="v num ${k}">${sign}${money(m.s)}</div></button>`;
}

// ---------- Navegación ----------
let tab = 'inicio';
function go(t) { tab = t; $$('#tabbar [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === t)); render(); window.scrollTo(0, 0); }
$$('#tabbar [data-tab]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.tab === 'mas') informe = null; go(b.dataset.tab); }));
$('#fab').addEventListener('click', () => S && movForm());

function render() {
  if (!S || W) return renderWelcome();
  $('#app').classList.remove('onb-host');
  $('#tabbar').hidden = false;
  ({ inicio: renderHome, movs: renderMovs, prog: renderProg, mas: renderMas }[tab] || renderHome)();
  updateBadge();
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 2600); }

// ---------- Hoja inferior ----------
// Al redibujar el mismo formulario (mismo título) se conserva la posición: no vuelve arriba ni al primer campo
function openSheet(html, mount) {
  const sh = $('#sheet'), abierta = !$('#sheetWrap').hidden;
  const tituloAntes = abierta ? ((sh.querySelector('h3') || {}).textContent || '') : null;
  const scroll = sh.scrollTop;
  sh.innerHTML = html; $('#sheetWrap').hidden = false;
  const mismo = abierta && tituloAntes === ((sh.querySelector('h3') || {}).textContent || '');
  sh.scrollTop = mismo ? scroll : 0;
  sheetRedibujo = mismo;
  mount && mount(sh);
  if (mismo) sh.scrollTop = scroll;
}
let sheetRedibujo = false;
function closeSheet() { $('#sheetWrap').hidden = true; $('#sheet').innerHTML = ''; }
$('#sheetWrap .scrim').addEventListener('click', closeSheet);

// ---------- Leer facturas (QR de la factura electrónica o foto) ----------
function leerFactura(cuenta) {
  const sub = cuenta ? `Se registrará como pagada con ${esc(cuenta)}. Podrás cambiarlo antes de guardar.` : 'Toma los datos de la factura y tú eliges qué fue: gasto, activo, pago…';
  openSheet(`<h3>Leer factura</h3><p class="sub">${sub}</p>
    <div class="panel" style="padding:0 12px">
      <button class="row" data-lf="qr"><div class="ic"><svg viewBox="0 0 24 24"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2"/></svg></div><div class="t"><b>Código QR de la factura electrónica</b><span>El más exacto: trae total, IVA, fecha y NIT del vendedor</span></div><span class="link">›</span></button>
      <button class="row" data-lf="foto"><div class="ic"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></div><div class="t"><b>Foto de la factura</b><span>Para tiquetes y facturas sin QR: lee el total y el IVA</span></div><span class="link">›</span></button>
      <button class="row" data-lf="texto"><div class="ic"><svg viewBox="0 0 24 24"><path d="M5 5h14v14H5zM8 9h8M8 12h8M8 15h5"/></svg></div><div class="t"><b>Pegar el texto</b><span>Si copiaste el contenido del QR o de la factura</span></div><span class="link">›</span></button>
    </div>`, (el) => {
    $$('[data-lf]', el).forEach((b) => (b.onclick = async () => {
      const k = b.dataset.lf;
      if (k === 'texto') {
        return openSheet(`<h3>Pegar el texto de la factura</h3><label class="f"><textarea id="lft" rows="7" placeholder="NumFac: … ValTolFac: … o el texto del tiquete"></textarea></label><button class="btn block" id="lfok">Leer</button>`, (e2) => {
          $('#lfok', e2).onclick = () => usarFactura($('#lft', e2).value, cuenta, 'texto');
        });
      }
      if (!NATIVE) return toast('Disponible en la app instalada en el celular');
      try {
        const r = k === 'qr' ? await Jym.scanQr() : await Jym.scanFoto();
        usarFactura(r.text || '', cuenta, k, r.lines || []);
      } catch (e) {
        if (e && e.code === 'cancel') return;
        toast(k === 'qr' ? 'No se pudo abrir el lector de QR. Revisa que Google Play services esté actualizado.' : 'No se pudo leer la foto. Intenta con buena luz y la factura completa.');
      }
    }));
  });
}
const resumenFactura = (f) => [f.numero && `Factura ${f.numero}`, f.nit && `NIT ${f.nit}`, f.fecha && `Fecha ${fdate(f.fecha, true)}${f.hora ? ' ' + f.hora : ''}`, `Total ${money(f.monto)}`, f.subtotal && f.subtotal !== f.monto && `Subtotal ${money(f.subtotal)}`, f.descuento && `Descuento ${money(f.descuento)}`, f.iva && `IVA ${money(f.iva)}`, f.impoconsumo && `Impoconsumo ${money(f.impoconsumo)}`, f.propina && `Propina ${money(f.propina)}`].filter(Boolean).join(' · ');
// Completa los productos de una factura leída por QR con una foto (el QR no los trae)
async function productosConFoto(d) {
  let txt = '', lines = [];
  if (NATIVE) {
    try { const r = await Jym.scanFoto(); txt = r.text || ''; lines = r.lines || []; } catch (e) { if (!(e && e.code === 'cancel')) toast('No se pudo leer la foto'); return; }
  } else {
    txt = prompt('Pega el texto de la factura (en el celular se usa la cámara):') || '';
  }
  const f = d.p.factura, o = parseFactura(txt, lines) || {}, items = o.items || [];
  d.leido = ((lines.length ? renglones(lines) : '') || txt).slice(0, 4000);
  if (!items.length) { save(); return toast('No encontré productos en la foto. Intenta con buena luz y la lista completa.'); }
  f.items = items;
  if (!f.numero && o.numero) f.numero = o.numero;
  if (/^NIT /.test(d.p.comercio) && o.comercio) d.p.comercio = o.comercio;
  d.p.texto = resumenFactura(f);
  save(); clasificar(d.id); toast(`${items.length} producto${items.length === 1 ? '' : 's'} leído${items.length === 1 ? '' : 's'}`);
}
async function copiar(t) {
  try { await navigator.clipboard.writeText(t); } catch { const x = document.createElement('textarea'); x.value = t; document.body.appendChild(x); x.select(); document.execCommand('copy'); x.remove(); }
  toast('Copiado');
}
// Tercero del maestro con ese NIT (con o sin dígito de verificación)
const nitBase = (n) => String(n || '').split('-')[0].replace(/\D/g, '');
const terceroPorNit = (nit) => { const b = nitBase(nit); return b ? (S.terceros || []).find((t) => nitBase(t.id) === b) : null; };
// Cuenta sugerida según el medio de pago impreso en la factura (si se leyó desde el inicio)
function cuentaPorPago(pago) {
  const A = (S.accounts || []).filter((a) => a.activo !== false);
  if (pago === 'efectivo') return (A.find((a) => a.sub === 'efectivo' || a.name === 'EFECTIVO') || {}).name || '';
  if (pago === 'nequi') return (A.find((a) => /nequi/i.test(a.name)) || {}).name || '';
  if (pago === 'daviplata') return (A.find((a) => /daviplata/i.test(a.name)) || {}).name || '';
  return '';
}
function usarFactura(texto, cuenta, origen, lines = []) {
  const f = parseFactura(texto, lines);
  const leido = ((lines.length ? renglones(lines) : '') || texto).slice(0, 4000);
  if (!f) {
    if (origen !== 'foto') return toast('No encontré datos de factura en ese texto');
    // no se encontró el total: se muestra lo que se leyó, para revisar o pedir ayuda
    return openSheet(`<h3>No encontré el total</h3><p class="sub">Acércate a la factura, con buena luz y sin sombras, y que se vea la palabra TOTAL. Esto fue lo que se leyó:</p><pre class="leido">${esc(leido)}</pre><button class="btn block" id="lfcp">Copiar texto leído</button>`, (e2) => { $('#lfcp', e2).onclick = () => copiar(leido); });
  }
  const conValor = (monto) => {
    if (monto) { f.monto = monto; if (!f.subtotal) f.subtotal = monto; }
    S.facNits = S.facNits || {};
    const tN = terceroPorNit(f.nit);
    const nombre = (tN && tN.n) || (f.nit && S.facNits[f.nit]) || f.comercio || (f.nit ? 'NIT ' + f.nit : '');
    const it = {
      id: 'f' + uid(), ts: Date.now(), pkg: 'factura', app: f.origen === 'qr' ? 'Factura electrónica' : 'Factura',
      title: f.numero ? 'Factura ' + f.numero : 'Factura', text: texto.slice(0, 1500), estado: 'pendiente',
      p: { monto: f.monto, dir: 'out', cuenta: cuenta || cuentaPorPago(f.pago), comercio: nombre, tipo: 'gasto', fecha: f.fecha || today(), factura: f,
        texto: resumenFactura(f) },
      leido,
    };
    const pg = progParaAviso(it); if (pg) it.prog = pg;
    S.detectados = S.detectados || []; S.detectados.push(it); save(); updateBadge();
    clasificar(it.id);
  };
  if (f.monto) return conValor(0);
  // QR que solo trae el enlace de la DIAN (CUFE): los valores no vienen en el código.
  // Desde julio de 2026 la consulta en la DIAN pide la cédula o NIT y bloquea consultas automáticas,
  // así que los datos se toman de una foto de la factura (comercio, NIT, valores, impuestos y productos).
  openSheet(`<h3>Este QR solo trae el enlace de la DIAN</h3><p class="sub">El código no incluye los valores de la factura. Toma una foto de la factura y leo todos los datos: comercio, NIT, número, fecha, subtotal, impuestos, total y productos.</p>
    ${NATIVE ? '<button class="btn block" id="lffoto">Tomar foto de la factura</button>' : ''}
    <div class="sec-h" style="margin-top:14px"><h2>O escribe el total</h2></div>
    <label class="f"><span>Total pagado</span><input id="lfv" inputmode="numeric" placeholder="0"></label><button class="btn ${NATIVE ? 'ghost ' : ''}block" id="lfok">Continuar</button>
    ${f.url ? '<button class="link" id="lfdian" style="margin-top:12px">Ver la factura en la DIAN (te pide tu cédula)</button>' : ''}`, (e2) => {
    $('#lfok', e2).onclick = () => { const v = +$('#lfv', e2).value.replace(/[^\d]/g, ''); if (!v) return toast('Escribe el total'); conValor(v); };
    if ($('#lffoto', e2)) $('#lffoto', e2).onclick = async () => {
      try {
        const r = await Jym.scanFoto();
        const g = parseFactura(r.text || '', r.lines || []);
        if (!g || !g.monto) return toast('No encontré el total en la foto. Intenta con buena luz y la factura completa.');
        g.cufe = g.cufe || f.cufe; g.url = g.url || f.url;
        usarFactura(r.text || '', cuenta, 'foto', r.lines || []);
      } catch (e) { if (!(e && e.code === 'cancel')) toast('No se pudo leer la foto'); }
    };
    if ($('#lfdian', e2)) $('#lfdian', e2).onclick = () => window.open(f.url, '_blank');
  });
}

// ---------- 4x1000: opciones por cuenta ----------
const pesosUvt = (n) => money(Math.round(n * uvtDe(today().slice(0, 4))));
const GMF_OPC = () => [
  ['exenta', 'Cuenta exenta', `Marcada en el banco como exenta: no paga hasta ${pesosUvt(GMF_EXENTA_UVT)} de salidas al mes (350 UVT, sumando todas tus cuentas exentas).`],
  ['bajo', 'Billetera con topes', `Depósito de bajo monto (Nequi, DaviPlata con topes): no paga hasta ${pesosUvt(GMF_BAJO_UVT)} al mes (65 UVT).`],
  ['gravada', 'Cobra 4x1000', 'Paga 0,4 % de cada retiro, pago o transferencia. También un Nequi o DaviPlata sin topes que no marcaste como exenta.'],
  ['no', 'No calcular', 'La app no le suma 4x1000.'],
];
function gmfSelector(tipo, id = 'gmfT') {
  return `<label class="f"><span>4x1000</span><div class="gmf-opts" id="${id}">${GMF_OPC().map(([v, t, d]) => `<button type="button" class="gmf-o${tipo === v ? ' on' : ''}" data-gmf="${v}"><b>${t}</b><span>${d}</span></button>`).join('')}</div></label>`;
}

function renderGmf(el) {
  if (!el) return;
  const mes = today().slice(0, 7), r = gmfResumen(S.movs, S.accounts, mes), y = mes.slice(0, 4);
  const barra = (usado, cupo) => `<div class="gbar"><i style="width:${Math.min(100, (usado / (cupo || 1)) * 100).toFixed(0)}%;${usado > cupo ? 'background:var(--out)' : ''}"></i></div>`;
  const ex = r.exenta;
  const cuentas = S.accounts.filter((a) => a.type === 'bank' && a.sub !== 'efectivo' && a.name !== 'EFECTIVO');
  el.innerHTML = `<div class="panel pad">
    <p class="hint" style="margin:0 0 12px">Este mes llevas <b>${money(r.pagado)}</b> de 4x1000. UVT ${y}: <b>${money(r.uvt)}</b>.</p>
    ${ex.cuentas.length ? `<div style="margin-bottom:14px"><b>Cuentas exentas</b> <span class="hint">(${ex.cuentas.map(esc).join(', ')})</span>${barra(ex.usado, ex.cupo)}
      <span class="hint">${money(ex.usado)} de ${money(ex.cupo)} sin 4x1000 este mes${ex.usado > ex.cupo ? ' · ya pagas 4x1000 sobre el exceso' : ` · te quedan ${money(ex.cupo - ex.usado)}`}</span></div>`
      : '<div class="verdict" style="background:var(--amber-soft);color:#7A5200">No tienes ninguna cuenta marcada como exenta. Si tu banco tiene una marcada, elígela abajo para que la app no le sume 4x1000 hasta el tope.</div>'}
    ${r.bajo.map((b) => `<div style="margin-bottom:14px"><b>${esc(b.name)}</b> <span class="hint">(con topes)</span>${barra(b.usado, b.cupo)}
      <span class="hint">${money(b.usado)} de ${money(b.cupo)} sin 4x1000 · movido en el mes ${money(b.movido)} de ${money(b.tope)} que permite el depósito${b.movido > b.tope * 0.85 ? ' · <b style="color:var(--out)">cerca del tope</b>' : ''}</span></div>`).join('')}
    <div class="onb-sec" style="margin-top:6px">Tus cuentas</div>
    ${cuentas.map((a) => `<button class="row" data-gacc="${esc(a.name)}"><div class="t"><b>${esc(a.name)}</b><span>${(GMF_OPC().find((o) => o[0] === gmfTipoDe(a)) || [, ''])[1]}</span></div><span class="link">Cambiar</span></button>`).join('')}
    <button class="btn ghost block" id="guvt" style="margin-top:10px">Valor de la UVT</button></div>`;
  $$('[data-gacc]', el).forEach((b) => (b.onclick = () => {
    const a = S.accounts.find((x) => x.name === b.dataset.gacc);
    openSheet(`<h3>4x1000 de ${esc(a.name)}</h3><p class="sub">Elige cómo cobra tu banco. Si convertiste tu Nequi o DaviPlata en cuenta de ahorros ("rompiste los topes"), ya no es una billetera con topes: elige "Cuenta exenta" si la marcaste, o "Cobra 4x1000".</p>${gmfSelector(gmfTipoDe(a), 'sgmf')}`, (s2) => {
      $$('#sgmf [data-gmf]', s2).forEach((o) => (o.onclick = () => { a.gmfTipo = o.dataset.gmf; delete a.gmf; save(); closeSheet(); toast('Guardado. Se aplica a los movimientos nuevos'); renderGmf(el); }));
    });
  }));
  $('#guvt', el).onclick = () => {
    const u = S.settings.uvt || {};
    const años = [...new Set([...Object.keys(UVT), y, String(+y + 1)])].sort();
    openSheet(`<h3>Valor de la UVT</h3><p class="sub">La DIAN la fija cada año. La app ya trae los valores oficiales; cámbialos solo si salió un valor nuevo.</p>
      ${años.map((k) => `<label class="f"><span>${k}${UVT[k] && !u[k] ? ' · oficial' : ''}</span><input data-uvt="${k}" inputmode="numeric" value="${u[k] || UVT[k] || ''}" placeholder="Sin definir"></label>`).join('')}
      <button class="btn block" id="uok">Guardar</button>`, (s2) => {
      $('#uok', s2).onclick = () => {
        const nu = {};
        $$('[data-uvt]', s2).forEach((i) => { const v = +i.value.replace(/\D/g, ''); if (v && v !== UVT[i.dataset.uvt]) nu[i.dataset.uvt] = v; });
        S.settings.uvt = nu; setUvt(nu); save(); closeSheet(); toast('UVT guardada'); renderGmf(el);
      };
    });
  };
}

// ---------- Bienvenida para usuarios nuevos ----------
// Paso a paso: nombre y fecha, cuentas y tarjetas con su saldo, categorías, correo y seguridad.
// Los datos se crean al terminar las categorías; correo y seguridad usan las mismas funciones de Ajustes.
const BANCOS_OB = ['Bancolombia', 'BBVA', 'Davivienda', 'Banco de Bogotá', 'Nequi', 'Daviplata', 'Nu', 'Lulo Bank', 'Banco de Occidente', 'Banco Popular', 'AV Villas', 'Colpatria', 'Itaú', 'Falabella', 'Caja Social', 'RappiPay'];
const BILLETERAS = new Set(['Nequi', 'Daviplata', 'RappiPay', 'Movii', 'Dale']);
const CATS_OB = [
  ['HOGAR', 'Hogar', ['ARRIENDO', 'MERCADO', 'ASEO'], true],
  ['SERVICIOS_PUBLICOS', 'Servicios', ['ENERGIA', 'AGUA', 'GAS', 'INTERNET', 'CELULAR'], true],
  ['TRANSPORTE', 'Transporte', ['GASOLINA', 'BUS', 'TAXI', 'PARQUEADERO'], true],
  ['COMIDA_FUERA', 'Comida fuera', ['RESTAURANTES', 'DOMICILIOS', 'CAFE'], true],
  ['SALUD_Y_CUIDADO', 'Salud y cuidado', ['MEDICAMENTOS', 'MEDICO', 'PELUQUERIA'], true],
  ['DIVERSION', 'Diversión', ['SALIDAS', 'SUSCRIPCIONES', 'DEPORTE'], false],
  ['EDUCACION', 'Educación', ['MATRICULA', 'CURSOS', 'LIBROS'], false],
];
const ING_OB = ['SALARIO', 'HONORARIOS', 'VENTAS'];
let W = null; // estado de la bienvenida
const cap = (x) => x.charAt(0) + x.slice(1).toLowerCase();
function renderWelcome() {
  $('#tabbar').hidden = true;
  if (!W) W = { paso: 0, nombre: '', fecha: firstOfMonth(today()), cuentas: [{ name: 'EFECTIVO', type: 'bank', sub: 'efectivo', color: '#0E9F6E', saldo: 0 }], cats: Object.fromEntries(CATS_OB.map((c) => [c[0], c[3]])), ing: true };
  renderOnb();
}
const onbTop = (n) => `<div class="onb-top"><button class="icon-btn" id="obBack" aria-label="Atrás"><svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg></button><span>Paso ${n} de 5</span></div>
  <div class="onb-prog">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>`;
function cuentaRow(c, i) {
  const deuda = c.type === 'tc' ? Math.max(0, c.deuda || 0) : 0;
  const sk = c.skin ? ` skin skin-${c.skin}` : '';
  return `<button class="onb-acc" data-ac="${i}"><span class="wcard mini${sk}${SKIN_OSCURO.has(c.skin) ? ' dark' : ''}" style="--c:${c.color};width:46px;flex:none"></span>
    <span class="t"><b>${esc(c.name === 'EFECTIVO' ? 'Efectivo' : c.name)}</b><span>${c.type === 'tc' ? `Tarjeta de crédito${c.pago ? ' · paga el ' + c.pago : ''}` : c.sub === 'efectivo' ? 'Lo que tienes en la billetera' : BILLETERAS.has(c.banco) ? 'Billetera digital' : c.sub === 'corriente' ? 'Cuenta corriente' : 'Cuenta de ahorros'}</span></span>
    <span class="v num ${c.type === 'tc' ? 'out' : ''}">${c.type === 'tc' ? 'Debes ' + money(deuda) : money(c.saldo || 0)}</span></button>`;
}
function renderOnb() {
  const app = $('#app'), w = W;
  app.className = 'onb-host';
  if (w.paso === 0) {
    app.innerHTML = `<div class="onb onb-dark">
      <div class="onb-brand"><span class="onb-logo">JyM</span><span>JyM Contable</span></div>
      <div class="onb-art" aria-hidden="true"><i class="skin-azul-diagonal"></i><i class="skin-oro"></i></div>
      <div class="onb-grow"></div>
      <h1>Tus cuentas claras, en tu celular.</h1>
      <p class="lead">Registra lo que gastas y recibes, mira cuánto debes en tus tarjetas y sabe cómo vas cada mes.</p>
      <ul class="onb-points"><li>Registra un gasto en segundos</li><li>${NATIVE ? 'Los correos de tu banco se anotan solos' : 'Presupuesto y gráficas siempre al día'}</li><li>Tus datos no salen de tu celular</li></ul>
      <button class="btn block big" id="obGo">Empezar</button>
      <button class="btn ghost block onb-link" id="obImp">Ya tengo un respaldo</button>
      <p class="onb-ver">Versión ${VERSION}${!NATIVE && WEB_BUILD ? ` · web ${WEB_BUILD}` : ''}</p></div>`;
    $('#obGo').onclick = () => { w.paso = 1; renderOnb(); };
    $('#obImp').onclick = () => pickFile((seed) => { initData(seed); W = null; applyTheme(); afterDataChange(); toast('Respaldo cargado'); go('inicio'); });
    return;
  }
  if (w.paso === 1) {
    app.innerHTML = `<div class="onb">${onbTop(1)}
      <h2>¿Cómo te llamas?</h2><p class="lead">Así te saludamos y reconocemos cuando te pasas plata entre tus propias cuentas.</p>
      <label class="f"><span>Tu nombre completo</span><input id="obN" value="${esc(w.nombre)}" placeholder="Ej: Ana María Gómez" autocomplete="name"><span class="hint">Como aparece en tu banco. Así una transferencia tuya a ti mismo queda como traslado y no como ingreso.</span></label>
      <label class="f"><span>¿Desde qué fecha llevas tus cuentas?</span><input id="obF" type="date" value="${w.fecha}" max="${today()}"><span class="hint">Los saldos del siguiente paso serán los de esta fecha.</span></label>
      <div class="onb-grow"></div><button class="btn block big" id="obNext">Continuar</button></div>`;
    $('#obNext').onclick = () => {
      w.nombre = $('#obN').value.trim().replace(/\s+/g, ' '); w.fecha = $('#obF').value || firstOfMonth(today());
      if (w.nombre.length < 2) return toast('Escribe tu nombre');
      w.paso = 2; renderOnb();
    };
  } else if (w.paso === 2) {
    const tiene = w.cuentas.filter((c) => c.type !== 'tc').reduce((a, c) => a + (+c.saldo || 0), 0);
    const debe = w.cuentas.filter((c) => c.type === 'tc').reduce((a, c) => a + Math.max(0, +c.deuda || 0), 0);
    app.innerHTML = `<div class="onb">${onbTop(2)}
      <h2>¿Dónde tienes tu plata?</h2><p class="lead">Agrega tus cuentas, billeteras y tarjetas con el saldo que tenían el ${fdate(w.fecha, true)}. Toca una para cambiarla.</p>
      <div class="onb-list">${w.cuentas.map(cuentaRow).join('')}</div>
      <div class="onb-add"><button id="obAddC"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Cuenta o billetera</button><button id="obAddT"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Tarjeta de crédito</button></div>
      <p class="hint" style="margin-top:12px">Tienes en total <b>${money(tiene)}</b>${debe ? ` y debes <b style="color:var(--out)">${money(debe)}</b>` : ''}.</p>
      <div class="onb-grow"></div><button class="btn block big" id="obNext">Continuar</button></div>`;
    $$('[data-ac]').forEach((b) => (b.onclick = () => cuentaOnbSheet(+b.dataset.ac)));
    $('#obAddC').onclick = () => cuentaOnbSheet(-1, 'bank');
    $('#obAddT').onclick = () => cuentaOnbSheet(-1, 'tc');
    $('#obNext').onclick = () => { w.paso = 3; renderOnb(); };
  } else if (w.paso === 3) {
    const row = (id, label, items, on) => `<label class="onb-cat"><input type="checkbox" data-cat="${id}" ${on ? 'checked' : ''}><span class="t"><b>${label}</b><span>${items.map(cap).join(', ')}</span></span></label>`;
    app.innerHTML = `<div class="onb">${onbTop(3)}
      <h2>¿En qué se te va la plata?</h2><p class="lead">Una lista para empezar. Quita lo que no uses; después puedes cambiarla en Ajustes.</p>
      <div class="onb-sec">Gastos</div><div class="onb-cats">${CATS_OB.map(([id, l, it]) => row(id, l, it, w.cats[id])).join('')}</div>
      <div class="onb-sec">Ingresos</div><div class="onb-cats">${row('ING', 'Trabajo', ING_OB, w.ing)}</div>
      <div class="onb-grow"></div><button class="btn block big" id="obNext">Crear mi contabilidad</button></div>`;
    $$('[data-cat]').forEach((c) => (c.onchange = () => { if (c.dataset.cat === 'ING') w.ing = c.checked; else w.cats[c.dataset.cat] = c.checked; }));
    $('#obNext').onclick = () => { crearDatosOnb(); w.paso = 4; renderOnb(); };
  } else if (w.paso === 4) {
    const c = correoCfg(), on = conCorreo(c);
    app.innerHTML = `<div class="onb">${onbTop(4)}
      <h2>Que tus bancos te avisen</h2><p class="lead">Conecta el correo donde te llegan las alertas. Cada pago o plata que recibas aparece lista para anotar.</p>
      <div class="onb-notif" aria-hidden="true"><span class="onb-logo sm">JyM</span><span class="t"><b>Te llegó $120.000 · Nequi</b><span>Toca para clasificarlo</span></span><span class="ahora">ahora</span></div>
      ${on ? `<div class="verdict good">Correo conectado: <b>${esc(c.email || 'script de Google')}</b></div>` : `<p class="hint">Necesitas una contraseña de aplicación de tu correo. Te explicamos cómo crearla en el siguiente paso.${NATIVE ? '' : ' Esta opción funciona en la app instalada en el celular.'}</p>`}
      <div class="onb-grow"></div>
      ${on ? '<button class="btn block big" id="obNext">Continuar</button>' : '<button class="btn block big" id="obMail">Conectar correo</button><button class="btn ghost block onb-link" id="obNext">Ahora no</button>'}</div>`;
    if ($('#obMail')) $('#obMail').onclick = () => mailSheet();
    $('#obNext').onclick = () => { w.paso = 5; renderOnb(); };
  } else if (w.paso === 5) {
    app.innerHTML = `<div class="onb">${onbTop(5)}
      <h2>Protege tus cuentas</h2><p class="lead">Tu información financiera es solo tuya. Pide una clave cada vez que abras JyM.</p>
      <div id="obSeg"></div>
      <div class="onb-grow"></div><button class="btn block big" id="obNext">Continuar</button></div>`;
    renderSeguridad($('#obSeg'));
    $('#obNext').onclick = () => { w.paso = 6; renderOnb(); };
  } else {
    const nc = w.cuentas.length, ng = CATS_OB.filter((c) => w.cats[c[0]]).length;
    const tiene = w.cuentas.filter((c) => c.type !== 'tc').reduce((a, c) => a + (+c.saldo || 0), 0);
    const debe = w.cuentas.filter((c) => c.type === 'tc').reduce((a, c) => a + Math.max(0, +c.deuda || 0), 0);
    const c = correoCfg(), lk = lockCfg();
    const item = (t, s2) => `<li><svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg><span><b>${t}</b><span>${s2}</span></span></li>`;
    app.innerHTML = `<div class="onb onb-dark">
      <span class="onb-check" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg></span>
      <h1>¡Listo, ${esc(w.nombre.split(' ')[0])}!</h1>
      <p class="lead">Tu contabilidad ya está armada. Esto es lo que dejaste listo:</p>
      <ul class="onb-done">
        ${item(`${nc} ${nc === 1 ? 'cuenta' : 'cuentas y tarjetas'}`, `Tienes ${money(tiene)}${debe ? ` y debes ${money(debe)}` : ''}`)}
        ${item(`${ng} grupos de gastos${w.ing ? ' y 1 de ingresos' : ''}`, 'Puedes cambiarlos en Ajustes')}
        ${conCorreo(c) ? item('Correo conectado', esc(c.email || 'Script de Google')) : item('Correo sin conectar', 'Puedes conectarlo en Ajustes → Avisos de tus bancos')}
        ${lk.on ? item('App protegida', lk.bio ? 'PIN y huella o rostro' : 'Con PIN') : item('App sin bloqueo', 'Puedes activarlo en Ajustes → Seguridad')}
      </ul>
      <div class="onb-tip"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg><span>Anota tu primer gasto con el botón <b>+</b> de abajo. Toma menos de 10 segundos.</span></div>
      <div class="onb-grow"></div><button class="btn block big light" id="obEnd">Ir a mi inicio</button></div>`;
    $('#obEnd').onclick = () => { W = null; afterDataChange(); go('inicio'); };
    return;
  }
  $('#obBack').onclick = () => { if (w.paso === 4 && S) { w.paso = 3; } else w.paso = Math.max(0, w.paso - 1); renderOnb(); };
}
// Hoja para agregar o editar una cuenta, billetera o tarjeta en la bienvenida
function cuentaOnbSheet(i, tipo) {
  const w = W, c0 = i >= 0 ? w.cuentas[i] : null;
  const c = c0 ? { ...c0 } : tipo === 'tc' ? { type: 'tc', sub: 'tc', banco: '', last4: '', cupo: 0, deuda: 0, corte: 30, pago: 15, skin: '', brand: '', color: '#2F49D1' } : { type: 'bank', sub: 'ahorros', banco: '', last4: '', saldo: 0, gmfTipo: '', skin: '', color: '#2F49D1' };
  const efectivo = c.sub === 'efectivo';
  const draw = () => openSheet(`<h3>${efectivo ? 'Efectivo' : c.type === 'tc' ? (c0 ? 'Tu tarjeta' : 'Nueva tarjeta de crédito') : c0 ? 'Tu cuenta' : 'Nueva cuenta o billetera'}</h3>
    ${efectivo ? '' : `<label class="f"><span>Banco o billetera</span><div class="chips" id="cbk">${BANCOS_OB.filter((b) => c.type !== 'tc' || !BILLETERAS.has(b)).map((b) => `<button type="button" class="chip ${c.banco === b ? 'on' : ''}" data-b="${b}">${b}</button>`).join('')}<button type="button" class="chip ${c.banco && !BANCOS_OB.includes(c.banco) ? 'on' : ''}" data-b="">Otro</button></div></label>
      ${c.banco && !BANCOS_OB.includes(c.banco) || c._otro ? `<label class="f"><span>Nombre del banco</span><input id="cbo" value="${esc(BANCOS_OB.includes(c.banco) ? '' : c.banco || '')}"></label>` : ''}
      ${c.type !== 'tc' && !BILLETERAS.has(c.banco) ? `<label class="f"><span>Tipo</span><div class="seg" id="csub"><button data-v="ahorros" class="${c.sub === 'ahorros' ? 'on' : ''}">Ahorros</button><button data-v="corriente" class="${c.sub === 'corriente' ? 'on' : ''}">Corriente</button></div></label>` : ''}
      <div class="two"><label class="f"><span>Últimos 4 dígitos</span><input id="c4" inputmode="numeric" maxlength="4" value="${esc(c.last4 || '')}" placeholder="Opcional"></label>
      ${c.type === 'tc' && NATIVE ? '<div class="f" style="display:flex;align-items:flex-end"><button type="button" class="btn soft block" id="cnfc">Leer con NFC</button></div>' : '<span></span>'}</div>`}
    ${c.type === 'tc' ? `<div class="two"><label class="f"><span>Cupo total</span><input id="ccupo" inputmode="numeric" value="${c.cupo || ''}" placeholder="3000000"></label><label class="f"><span>Debes hoy</span><input id="cdeu" inputmode="numeric" value="${c.deuda || ''}" placeholder="0"></label></div>
      <div class="two"><label class="f"><span>Día de corte</span><input id="ccor" inputmode="numeric" value="${c.corte || ''}"></label><label class="f"><span>Día de pago</span><input id="cpag" inputmode="numeric" value="${c.pago || ''}"></label></div>`
      : `<label class="f"><span>Saldo el ${fdate(w.fecha, true)}</span><input id="csal" inputmode="numeric" value="${c.saldo || ''}" placeholder="0"></label>
      ${efectivo ? '' : gmfSelector(c.gmfTipo || (BILLETERAS.has(c.banco) ? 'bajo' : 'gravada'), 'cgmf')}`}
    ${efectivo ? '' : `<label class="f"><span>Diseño</span><div class="skins">${SKINS.map(([k, l]) => `<button type="button" class="sk${(c.skin || '') === k ? ' on' : ''}" data-sk="${k}"><span class="wcard mini${k ? ' skin skin-' + k : ''}${SKIN_OSCURO.has(k) ? ' dark' : ''}" style="--c:${c.color}">${k ? (SKIN_ARTE[k] || '') + '<i class="emv"></i>' : ''}</span><small>${l}</small></button>`).join('')}</div></label>`}
    <div class="actions">${c0 && !efectivo ? '<button class="btn ghost" id="cdel">Quitar</button>' : ''}<button class="btn" id="cok">Guardar</button></div>`, (el) => {
    const keep = () => {
      const v = (id) => { const x = $(id, el); return x ? x.value : ''; };
      const num = (id) => +String(v(id)).replace(/[^\d]/g, '') || 0;
      if ($('#cbo', el)) c.banco = v('#cbo').trim();
      if ($('#c4', el)) c.last4 = v('#c4').replace(/\D/g, '').slice(0, 4);
      if (c.type === 'tc') { c.cupo = num('#ccupo'); c.deuda = num('#cdeu'); c.corte = Math.min(31, num('#ccor')) || 30; c.pago = Math.min(31, num('#cpag')) || 15; }
      else c.saldo = num('#csal');
    };
    $$('[data-b]', el).forEach((b) => (b.onclick = () => { keep(); c.banco = b.dataset.b; c._otro = !b.dataset.b; if (BILLETERAS.has(c.banco)) { c.sub = 'billetera'; if (!c.gmfTipo || c.gmfTipo === 'gravada') c.gmfTipo = 'bajo'; } else { if (c.sub === 'billetera') c.sub = 'ahorros'; if (c.gmfTipo === 'bajo') c.gmfTipo = 'gravada'; } draw(); }));
    $$('#csub [data-v]', el).forEach((b) => (b.onclick = () => { keep(); c.sub = b.dataset.v; draw(); }));
    $$('#cgmf [data-gmf]', el).forEach((b) => (b.onclick = () => { keep(); c.gmfTipo = b.dataset.gmf; draw(); }));
    $$('[data-sk]', el).forEach((b) => (b.onclick = () => { keep(); c.skin = b.dataset.sk; const k = SKINS.find((x) => x[0] === c.skin); if (k && k[2]) c.color = k[2]; draw(); }));
    if ($('#cnfc', el)) $('#cnfc', el).onclick = () => { keep(); leerNfc((r) => { c.last4 = r.last4; c.brand = r.brand; toast(`${r.brand} terminada en ${r.last4}`); draw(); }); };
    if ($('#cdel', el)) $('#cdel', el).onclick = () => { w.cuentas.splice(i, 1); closeSheet(); renderOnb(); };
    $('#cok', el).onclick = () => {
      keep();
      if (!efectivo) {
        if (!c.banco) return toast('Elige el banco o la billetera');
        if (c.type === 'tc' && !c.cupo) return toast('Escribe el cupo de la tarjeta');
        const base = c.type === 'tc' ? `TC ${c.banco}` : BILLETERAS.has(c.banco) ? c.banco : `${c.sub === 'corriente' ? 'Cte' : 'Ahorros'} ${c.banco}`;
        let name = c.last4 ? `${base} *${c.last4}` : base, k = 2;
        while (w.cuentas.some((x, j) => j !== i && x.name.toUpperCase() === name.toUpperCase())) name = `${base} ${k++}`;
        c.name = name;
      }
      delete c._otro;
      if (c0) w.cuentas[i] = c; else w.cuentas.push(c);
      closeSheet(); renderOnb();
    };
  });
  draw();
}
// Crea los datos del usuario nuevo con lo que eligió en la bienvenida
function crearDatosOnb() {
  const w = W, f0 = addDays(w.fecha, -1);
  const G = (id, clase, cs, sistema) => ({ id, clase, activo: true, conceptos: cs.map((n) => ({ n, activo: true, ...(sistema ? { sistema: true } : {}) })) });
  const accounts = w.cuentas.map((c) => {
    const a = { name: c.name, type: c.type === 'tc' ? 'tc' : 'bank', sub: c.sub === 'efectivo' ? 'efectivo' : c.type === 'tc' ? 'tc' : 'banco', num: '', color: c.color, activo: true };
    if (c.last4) a.last4 = c.last4;
    if (c.skin) a.skin = c.skin;
    if (c.brand) a.brand = c.brand;
    if (a.type === 'tc') Object.assign(a, { cupo: c.cupo, corte: c.corte, pago: c.pago, usar: '' });
    else a.gmfTipo = c.sub === 'efectivo' ? 'no' : (c.gmfTipo || (BILLETERAS.has(c.banco) ? 'bajo' : 'gravada'));
    return a;
  });
  const bancos = accounts.filter((a) => a.type === 'bank').map((a) => a.name), tcs = accounts.filter((a) => a.type === 'tc').map((a) => a.name);
  const grupos = [
    G('INGRESO', 'ingreso', [...(w.ing ? ING_OB : []), 'OTROS INGRESOS']),
    ...CATS_OB.filter((c) => w.cats[c[0]]).map(([id, , cs]) => G(id, 'gasto', cs)),
    G('GASTOS_VARIOS', 'gasto', ['COMPRAS VARIAS']),
    G('SERVICIOS_GENERALES', 'gasto', []),
    G('GASTOS_FINANCIEROS', 'financiero', ['INTERESES', 'CUOTA DE MANEJO', 'COMISIONES BANCARIAS']),
    G('PROPIEDAD_PLANTA_EQUIPO', 'activo', ['EQUIPO CELULAR', 'COMPUTADOR', 'MOTOCICLETA']),
    G('DEPRECIACION', 'gasto', []),
    G('PRESTAMOS', 'activo', bancos),
    G('PASIVOS', 'pasivo', tcs.flatMap((t) => ['CUOTA ' + t, 'AVANCE ' + t])),
    G('TRASLADO_DE_FONDOS', 'traslado', [...bancos, 'SALDOS_INICIALES']),
  ];
  grupos.find((g) => g.id === 'SERVICIOS_GENERALES').conceptos.push({ n: ANT_REC, activo: true, sistema: true }, { n: ANT_ENT, activo: true, sistema: true });
  const movs = [];
  for (const c of w.cuentas) {
    const v = c.type === 'tc' ? Math.max(0, (c.cupo || 0) - (c.deuda || 0)) : +c.saldo || 0;
    if (v) movs.push({ id: uid(), f: f0, d: 'TRASLADO_DE_FONDOS', e: 'SALDOS_INICIALES', t: PD, g: c.name, h: '', i: '', m: 'Saldo inicial ' + c.name, n: v, o: 0, p: 0, q: 0, r: 0, s: v });
  }
  initData({ movs, accounts, terceros: [], conceptos: {}, params: { grupos }, settings: { desde: firstOfMonth(today()), hasta: lastOfMonth(today()), nombre: w.nombre, tema: 'auto', gmfMigrado: true, gmfMigrado2: true, inicio: w.fecha } });
  applyTheme();
}
// Complemento: agrega presupuesto y completa el maestro de terceros sin tocar los movimientos
function mergeComplemento(c) {
  if (!S) initData({});
  if (c.presupuesto) {
    const ids = new Set(S.presupuesto.items.map((i) => i.id));
    for (const it of c.presupuesto.items || []) if (!ids.has(it.id)) S.presupuesto.items.push(it);
    S.presupuesto.ingresos = { ...(c.presupuesto.ingresos || {}), ...S.presupuesto.ingresos };
    if (c.presupuesto.reparto) S.presupuesto.reparto = c.presupuesto.reparto;
  }
  let nt = 0;
  for (const t of c.terceros || []) {
    const ix = S.terceros.findIndex((x) => x.id === t.id);
    if (ix < 0) { S.terceros.push(t); nt++; continue; }
    for (const k of Object.keys(t)) if (!S.terceros[ix][k]) S.terceros[ix][k] = t[k];
  }
  save(); afterDataChange(); render();
  toast(`Presupuesto y terceros importados${nt ? ` · ${nt} terceros nuevos` : ''}`);
}
function pickFile(cb) {
  // En iPhone el selector debe estar dentro de la página y con referencia viva; si no, Safari lo descarta
  // y nunca entrega el archivo elegido. Se escucha 'change' e 'input' (según la versión de iOS dispara uno u otro).
  const viejo = document.getElementById('jymPick'); if (viejo) viejo.remove();
  const inp = document.createElement('input'); inp.type = 'file'; inp.id = 'jymPick';
  inp.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0';
  document.body.appendChild(inp); window.__jymPick = inp;
  let hecho = false;
  const leer = async () => {
    const f = inp.files && inp.files[0]; if (!f || hecho) return; hecho = true;
    toast('Leyendo el respaldo…');
    try {
      const txt = await (f.text ? f.text() : new Response(f).text());
      const data = JSON.parse(txt.replace(/^\uFEFF/, '').trim());
      if (data.tipo === 'complemento') return mergeComplemento(data);
      if (data.tipo === 'paquete' || data.tipo === 'paquete2') {
        if (!S) return toast('Primero carga tus datos');
        if (data.minVersion && newer(data.minVersion, VERSION)) return toast(`Este archivo necesita la versión ${data.minVersion}. Actualiza la app primero.`);
        return paqueteSheet(data);
      }
      if (!Array.isArray(data.movs)) throw 0; cb(data);
    } catch { toast('El archivo no es un respaldo de JyM Contable'); }
    finally { inp.remove(); if (window.__jymPick === inp) window.__jymPick = null; }
  };
  inp.addEventListener('change', leer); inp.addEventListener('input', leer);
  inp.click();
}

// ---------- Sincronizar entre celulares (tu Google Drive, cifrado) ----------
const SYNC_KEY = 'jym.sync', SYNC_BASE = 'jym.sync.base'; // solo en este celular, nunca en respaldos
const syncCfg = () => { try { return JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch { return {}; } };
const setSyncCfg = (c) => localStorage.setItem(SYNC_KEY, JSON.stringify(c));
const syncBase = () => { try { return JSON.parse(localStorage.getItem(SYNC_BASE)); } catch { return null; } };
const setSyncBase = (b) => (b ? localStorage.setItem(SYNC_BASE, JSON.stringify(b)) : localStorage.removeItem(SYNC_BASE));
const nombreDisp = () => (NATIVE ? 'Android' : /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'iPhone' : 'Web');
let aplicandoSync = false, syncBusy = false, syncOtra = false, syncT = null, syncPend = false, syncEstado = '';
function programarSync() {
  if (!syncCfg().url) return;
  syncPend = true; clearTimeout(syncT); syncT = setTimeout(() => syncNow(), 1500);
}
async function syncHttp(c, metodo, extra) {
  let status = 0, data;
  try {
    if (metodo === 'GET') {
      const url = `${c.url}${c.url.includes('?') ? '&' : '?'}k=${encodeURIComponent(c.k)}&op=${extra}&t=${Date.now()}`;
      if (NATIVE) { const r = await CapacitorHttp.get({ url, responseType: 'text' }); status = r.status; data = r.data; }
      else { const r = await fetch(url, { cache: 'no-store' }); status = r.status; data = await r.text(); }
    } else {
      const body = JSON.stringify({ k: c.k, ...extra });
      if (NATIVE) { const r = await CapacitorHttp.post({ url: c.url, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, data: body, responseType: 'text' }); status = r.status; data = r.data; }
      else { const r = await fetch(c.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body }); status = r.status; data = await r.text(); }
    }
  } catch (e) { throw new Error('Sin conexión con Google (' + ((e && e.message) || 'error de red') + ')'); }
  let o = data && typeof data === 'object' ? data : null;
  if (!o) { try { o = JSON.parse(String(data || '')); } catch {} }
  if (o) { if (o.error === 'clave') throw new Error('La clave del script no es correcta. Cópiala de nuevo del registro de "instalar".'); return o; }
  const txt = String(data || '');
  if (/doPost|doGet/i.test(txt)) throw new Error('El script no tiene el código completo: pégalo de nuevo, guarda y crea una implementación nueva.');
  if (/accounts\.google|ServiceLogin|Iniciar sesi|Sign in/i.test(txt)) throw new Error('Google pide iniciar sesión: en la implementación, "Quién tiene acceso" debe ser "Cualquier persona".');
  if (/permiso|permission|autoriz|authoriz/i.test(txt)) throw new Error('El script no está autorizado: en el editor ejecuta "instalar" y acepta los permisos.');
  if (status === 404) throw new Error('Google no encontró ese enlace (404). Copia de nuevo la URL que termina en /exec.');
  throw new Error(`Google respondió ${status || ''} ${txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'sin datos'}`.trim());
}
function aplicarSync(datos) {
  for (const k of Object.keys(datos)) S[k] = datos[k];
  aplicandoSync = true; try { save(); } finally { aplicandoSync = false; }
  afterDataChange(); updateBadge();
  if ($('#sheetWrap').hidden && !locked) render();
}
async function syncNow(manual) {
  const c = syncCfg(); if (!c.url || !c.llave || !S) return;
  if (syncBusy) { syncOtra = true; return; }
  syncBusy = true; syncPend = false; clearTimeout(syncT);
  try {
    for (let intento = 0; intento < 4; intento++) {
      const base = syncBase();
      const info = await syncHttp(c, 'GET', 'rev');
      let rev = info.rev || 0;
      if (!(base && rev === base.rev)) {
        const full = await syncHttp(c, 'GET', 'leer');
        rev = full.rev || 0;
        if (full.datos) {
          const R = await descifrar(full.datos, c.llave);
          const { datos } = unir(base, S, R);
          if (JSON.stringify(huellas(datos)) !== JSON.stringify(huellas(S))) { aplicarSync(datos); if (S && processDue()) aplicarSync(S); }
          // si después de unir quedó igual a lo que hay en Drive, no hay nada que subir
          if (JSON.stringify(huellas(S)) === JSON.stringify(huellas(R))) { setSyncBase({ rev, ...huellas(S) }); return syncOk(c, rev, manual); }
        }
      } else if (sinCambios(S, base)) return syncOk(c, rev, manual);
      const r = await syncHttp(c, 'POST', { base: rev, disp: c.disp || nombreDisp(), datos: await cifrar(paraSync(S), c.llave, c.sal) });
      if (r.ok) { setSyncBase({ rev: r.rev, ...huellas(S) }); return syncOk(c, r.rev, manual); }
      if (r.error !== 'conflicto' && r.error !== 'ocupado') throw new Error('Google no guardó los datos (' + r.error + ')');
      await new Promise((ok) => setTimeout(ok, 800));
    }
    throw new Error('El otro celular está guardando al mismo tiempo; intenta de nuevo en un momento.');
  } catch (e) {
    syncEstado = (e && e.message) || 'Error';
    if (manual) toast(syncEstado);
  } finally {
    syncBusy = false; renderSyncBox();
    if (syncOtra) { syncOtra = false; setTimeout(() => syncNow(), 800); }
  }
}
function syncOk(c, rev, manual) {
  const n = syncCfg(); n.rev = rev; n.ts = Date.now(); setSyncCfg(n); syncEstado = '';
  if (manual) toast('Sincronizado');
}
function renderSyncBox() {
  const el = $('#syncBox'); if (!el) return;
  const c = syncCfg();
  if (!c.url) {
    el.innerHTML = `<div class="panel pad"><p class="hint" style="margin-top:0">Usa los mismos datos en tu Android y en tu iPhone. Se guardan cifrados en <b>tu</b> Google Drive con una clave que solo tú conoces.</p>
      <button class="btn block" id="syncSet">Configurar sincronización</button></div>`;
    $('#syncSet', el).onclick = () => syncForm();
    return;
  }
  const hace = c.ts ? Math.round((Date.now() - c.ts) / 60000) : null;
  el.innerHTML = `<div class="panel pad">
      ${syncEstado ? `<div class="verdict bad" style="margin:0 0 10px">${esc(syncEstado)}</div>` : `<div class="verdict good" style="margin:0 0 10px">Sincronización activa en este ${esc(c.disp || nombreDisp())}</div>`}
      <div class="kv"><span>Última sincronización</span><b>${syncBusy ? 'Sincronizando…' : hace == null ? '—' : hace < 1 ? 'Hace un momento' : hace < 60 ? `Hace ${hace} min` : fdate(new Date(c.ts).toISOString().slice(0, 10), true)}</b><span>Revisión</span><b class="num">${c.rev || 0}</b></div>
      <div class="actions"><button class="btn ghost" id="syncOff">Desconectar</button><button class="btn" id="syncGo">Sincronizar ahora</button></div></div>`;
  $('#syncGo', el).onclick = () => { syncEstado = ''; el.querySelector('.kv b').textContent = 'Sincronizando…'; syncNow(true); };
  $('#syncOff', el).onclick = () => {
    if (!confirm('Este celular deja de sincronizar. Tus datos se quedan aquí y en Drive. ¿Continuar?')) return;
    localStorage.removeItem(SYNC_KEY); setSyncBase(null); syncEstado = ''; renderSyncBox(); toast('Sincronización desconectada');
  };
}
function syncForm() {
  const c = syncCfg();
  openSheet(`<h3>Sincronizar entre celulares</h3><p class="sub">Haz esto en los dos celulares con el <b>mismo enlace, la misma clave del script y la misma clave de sincronización</b>.</p>
    <div class="panel pad" style="background:var(--fog);margin-bottom:12px;font-size:.88rem">
      <b>¿Aún no tienes el script?</b> En un computador entra a script.google.com → Nuevo proyecto, pega el código, ejecuta <b>instalar</b> e implementa como aplicación web (Cualquier persona).
      <div class="actions" style="margin:10px 0 0"><button class="btn sm soft" id="syCopy">Copiar código del script</button>${NATIVE ? '<button class="btn sm ghost" id="syShare">Compartir</button>' : ''}</div></div>
    <label class="f"><span>Enlace del script (termina en /exec)</span><input id="syU" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(c.url || '')}" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
    <label class="f"><span>Clave del script</span><input id="syK" value="${esc(c.k || '')}" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
    <label class="f"><span>Clave de sincronización (mínimo 8 caracteres)</span><input id="syP" type="password" autocomplete="new-password"></label>
    <label class="f"><span>Escríbela otra vez</span><input id="syP2" type="password" autocomplete="new-password"></label>
    <p class="hint">La clave de sincronización cifra tus datos antes de salir del celular. Guárdala bien: si la olvidas, los datos de Drive no se pueden abrir (los de cada celular no se pierden).</p>
    <div id="syMsg"></div>
    <button class="btn block" id="syGo">Conectar</button>`, (el) => {
    $('#syCopy', el).onclick = () => copiar(SCRIPT_SYNC);
    if ($('#syShare', el)) $('#syShare', el).onclick = async () => { try { const f = await Filesystem.writeFile({ path: 'jym-sincronizacion.gs.txt', data: SCRIPT_SYNC, directory: Directory.Cache, encoding: Encoding.UTF8 }); await Share.share({ title: 'Script JyM sincronización', files: [f.uri] }); } catch { toast('No se pudo compartir'); } };
    $('#syGo', el).onclick = async () => {
      const url = $('#syU', el).value.trim(), k = $('#syK', el).value.trim(), p1 = $('#syP', el).value, p2 = $('#syP2', el).value;
      const msg = (t, ok) => ($('#syMsg', el).innerHTML = `<div class="verdict ${ok ? 'good' : 'bad'}" style="margin:0 0 10px">${esc(t)}</div>`);
      if (!/^https:\/\/script\.google(usercontent)?\.com\/.+\/exec/.test(url)) return msg('El enlace debe ser el de la aplicación web y terminar en /exec.');
      if (!k) return msg('Pega la clave del script.');
      if (p1.length < 8) return msg('La clave de sincronización debe tener al menos 8 caracteres.');
      if (p1 !== p2) return msg('Las dos claves de sincronización no coinciden.');
      const b = $('#syGo', el); b.disabled = true; b.textContent = 'Conectando…';
      try {
        const prueba = { url, k };
        const full = await syncHttp(prueba, 'GET', 'leer');
        let sal, llave, remoto = null;
        if (full.datos) {
          sal = full.datos.sal; llave = await derivarClave(p1, sal);
          remoto = await descifrar(full.datos, llave); // valida la clave
        } else { sal = nuevaSal(); llave = await derivarClave(p1, sal); }
        if (remoto && S && S.movs && S.movs.length && !confirm(`Ya hay datos sincronizados desde ${full.disp || 'otro celular'}. Se unirán con los de este celular: lo que sea igual queda una sola vez y lo nuevo de cada lado se conserva. ¿Continuar?`)) { b.disabled = false; b.textContent = 'Conectar'; return; }
        setSyncCfg({ url, k, sal, llave, disp: nombreDisp(), rev: 0 }); setSyncBase(null); syncEstado = '';
        if (remoto && (!S || !S.movs || !S.movs.length)) { if (!S) initData(remoto); else aplicarSync(unir(null, S, remoto).datos); }
        await syncNow();
        if (syncEstado) { b.disabled = false; b.textContent = 'Conectar'; return msg(syncEstado); }
        closeSheet(); render();
        toast(remoto ? 'Listo: este celular quedó sincronizado' : 'Listo. Ahora configura el otro celular con los mismos datos y la misma clave');
      } catch (e) { b.disabled = false; b.textContent = 'Conectar'; msg((e && e.message) || 'No se pudo conectar'); }
    };
  });
}

// ---------- Rango de fechas (igual que la hoja BANCOS) ----------
function rangeChip() {
  const { desde, hasta } = S.settings;
  return `<button class="range" id="rangeBtn"><svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17"/></svg>${fdate(desde)} – ${fdate(hasta, true)}</button>`;
}
function bindRange() { const b = $('#rangeBtn'); if (b) b.onclick = rangeSheet; }
function rangeSheet() {
  const { desde, hasta } = S.settings, t = today();
  openSheet(`<h3>Periodo de análisis</h3><p class="sub">Los saldos se cortan en la fecha final. La fecha inicial solo separa el saldo inicial de los movimientos del periodo.</p>
    <div class="chips" style="margin-bottom:16px">
      <button class="chip" data-r="mes">Este mes</button><button class="chip" data-r="ant">Mes anterior</button>
      <button class="chip" data-r="tri">Últimos 3 meses</button><button class="chip" data-r="sem">Desde julio</button><button class="chip" data-r="ano">Este año</button></div>
    <div class="two"><label class="f"><span>Fecha inicio</span><input type="date" id="rd" value="${desde}"></label>
    <label class="f"><span>Fecha final</span><input type="date" id="rh" value="${hasta}"></label></div>
    <button class="btn block" id="rok">Aplicar</button>`, (el) => {
    $$('[data-r]', el).forEach((c) => (c.onclick = () => {
      const r = c.dataset.r; let d, h;
      if (r === 'mes') { d = firstOfMonth(t); h = lastOfMonth(t); }
      if (r === 'ant') { const p = addMonths(firstOfMonth(t), -1); d = p; h = lastOfMonth(p); }
      if (r === 'tri') { d = addMonths(firstOfMonth(t), -2); h = lastOfMonth(t); }
      if (r === 'sem') { d = t.slice(0, 4) + '-07-01'; h = lastOfMonth(t); }
      if (r === 'ano') { d = t.slice(0, 4) + '-01-01'; h = t.slice(0, 4) + '-12-31'; }
      $('#rd', el).value = d; $('#rh', el).value = h;
    }));
    $('#rok', el).onclick = () => {
      const d = $('#rd', el).value, h = $('#rh', el).value;
      if (!d || !h || d > h) return toast('La fecha inicio debe ser anterior a la final');
      S.settings.desde = d; S.settings.hasta = h; save(); closeSheet(); render();
    };
  });
}

// ---------- INICIO ----------
// Diseños de tarjeta: imitan el color y la textura de cada plástico (sin logos de bancos ni franquicias)
const SKINS = [
  ['', 'Solo color', null],
  ['azul-diagonal', 'Azul diagonal', '#2A6FBF'],
  ['azul-noche', 'Azul noche', '#22408C'],
  ['oro', 'Dorada con arco', '#C9A846'],
  ['turquesa', 'Turquesa', '#2FA3BF'],
  ['amarillo', 'Amarilla', '#F2D20F'],
];
const SKIN_OSCURO = new Set(['oro', 'amarillo']);
const NFC_SVG = '<svg class="nfc" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8.5a5 5 0 0 1 0 7M10.5 6.5a8 8 0 0 1 0 11M14 4.5a11 11 0 0 1 0 15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
const SKIN_ARTE = {
  'azul-noche': '<svg class="art" viewBox="0 0 300 190" preserveAspectRatio="none" aria-hidden="true"><path d="M0 70 H196 L210 52 L224 70 H300" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="1.1"/></svg>',
  oro: '<svg class="art" viewBox="0 0 300 190" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke-width="3" stroke-linecap="round">'
    + ['#E0533D', '#F08A2C', '#F5C542', '#4DAF6A', '#3D7FD0', '#7A4FB5'].map((c, i) => `<path d="M${150 + i * 4} 196 C ${215 + i * 3} ${150 - i * 2}, ${255 + i * 2} ${120 - i * 3}, 306 ${96 + i * 5}" stroke="${c}" opacity=".6"/>`).join('')
    + '</g></svg>',
};
const SCAN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V6.5A2.5 2.5 0 0 1 6.5 4H8M16 4h1.5A2.5 2.5 0 0 1 20 6.5V8M20 16v1.5a2.5 2.5 0 0 1-2.5 2.5H16M8 20H6.5A2.5 2.5 0 0 1 4 17.5V16M4 12h16"/></svg>';
function walletCard(b) {
  const efe = b.sub === 'efectivo' || b.name === 'EFECTIVO';
  return `<div class="wwrap${efe ? ' efe' : ''}">${walletCard0(b)}<button class="wscan" data-scan="${esc(b.name)}" aria-label="Leer factura pagada con ${esc(b.name)}">${SCAN_SVG}</button></div>`;
}
function walletCard0(b) {
  const sk = b.skin || '';
  const light = sk ? (SKIN_OSCURO.has(sk) ? ' dark' : '') : ['#facc15', '#F5B83D', '#f59e0b'].includes((b.color || '').toLowerCase()) ? ' dark' : '';
  const cls = `wcard${light}${sk ? ' skin skin-' + sk : ''}${b.sub === 'efectivo' || b.name === 'EFECTIVO' ? ' cash' : ''}`;
  const deco = sk ? `${SKIN_ARTE[sk] || ''}<i class="emv"></i>${NFC_SVG}` : '';
  const red = sk ? `${b.type === 'tc' ? 'Crédito' : 'Débito'}${b.brand ? ' · ' + esc(b.brand) : ''}` : '';
  if (b.type === 'tc') {
    const used = Math.max(0, Math.min(1, (b.deuda || 0) / (b.cupo || 1)));
    return `<button class="${cls}" style="--c:${b.color}" data-acc="${esc(b.name)}">${deco}
      <div><div class="wn">${esc(b.name)}</div><div class="wk">${red ? `${red} · paga el ${b.pago}` : `Usar ${esc(b.usar || '')} · paga el ${b.pago}`}</div></div>
      <div><div class="wk">Deuda</div><div class="wv num">${money(b.deuda)}</div>
      <div class="bar"><i style="width:${(used * 100).toFixed(0)}%"></i></div>
      <div class="wk" style="margin-top:4px">Disponible ${money(b.saldo)} de ${money(b.cupo)}</div></div></button>`;
  }
  return `<button class="${cls}" style="--c:${b.color}" data-acc="${esc(b.name)}">${deco}
    <div><div class="wn">${esc(b.name)}</div><div class="wk">${red || esc(b.num || 'Cuenta')}</div></div>
    <div><div class="wk">Saldo</div><div class="wv num">${money(b.saldo)}</div></div></button>`;
}
function renderHome() {
  const { desde, hasta } = S.settings;
  // Un medio inactivo no se muestra como tarjeta; si aún tiene movimientos, su saldo sigue en los totales
  const conMov = (b) => Math.abs(b.ini || 0) + (b.ing || 0) + (b.egr || 0) > 0.5;
  const bal = balances(S.movs, moneyAcc(), desde, hasta).filter((b) => b.activo !== false || conMov(b));
  const liquido = bal.filter((b) => b.type === 'bank').reduce((a, b) => a + b.saldo, 0);
  const deuda = bal.filter((b) => b.type === 'tc').reduce((a, b) => a + b.deuda, 0);
  const p = pygS(desde, hasta);
  const egresos = p.costos + p.gastos + p.financieros;
  const mx = Math.max(p.ingresos, egresos, 1);
  const pend = pendingBills();
  const ultimos = [...S.movs].filter((m) => m.f <= hasta).sort((a, b) => (b.f + b.id).localeCompare(a.f + a.id)).slice(0, 6);
  $('#app').innerHTML = `
    <div class="top"><div><h1>Hola${S.settings.nombre ? ', ' + esc(S.settings.nombre) : ''}</h1><p>${fdate(today(), true)}</p></div><div class="top-act">${rangeChip()}<button class="scan-btn" id="scanHome" aria-label="Leer factura o código QR">${SCAN_SVG}</button></div></div>
    <div id="updBanner"></div>
    ${pendientes().length ? `<button class="banner" id="detBan" style="width:100%;border:0;text-align:left;background:var(--amber);color:#16203A"><p><b>${pendientes().length} movimiento${pendientes().length === 1 ? '' : 's'} por clasificar</b><br><span style="opacity:.8">Avisos de tus bancos sin registrar</span></p><span style="font-weight:700">Ver</span></button>` : ''}
    <section class="hero">
      <button class="lbl hero-link" data-inf-go="saldos">Dinero disponible al ${fdate(hasta)} ›</button>
      <div class="big num"><small>COP</small>${money(liquido)}</div>
      <div class="split"><button class="hero-link" data-inf-go="tc">Deuda en tarjetas ›<b class="num neg">${money(deuda)}</b></button>
      <button class="hero-link" data-inf-go="bg">Patrimonio líquido ›<b class="num">${money(liquido - deuda)}</b></button></div>
    </section>
    <div class="wallet">${bal.filter((b) => b.activo !== false).map(walletCard).join('')}</div>${(() => { const x = bal.filter((b) => b.activo === false && Math.abs(b.type === 'tc' ? b.deuda || 0 : b.saldo || 0) > 0.5); return x.length ? `<p class="hint" style="margin:6px 4px 0">Incluye ${x.map((b) => `${esc(b.name)} (inactivo): ${money(b.type === 'tc' ? -(b.deuda || 0) : b.saldo)}`).join(' · ')}</p>` : ''; })()}
    ${pend.length ? `<section class="sec"><div class="sec-h"><h2>Facturas por confirmar</h2><button class="link" data-go="prog">Ver todas</button></div>${pend.slice(0, 3).map(billCard).join('')}</section>` : ''}
    <section class="sec"><div class="sec-h"><h2>Resultado del periodo</h2><button class="link" data-inf-go="pyg">Estado de resultados</button></div>
      <div class="flow">
        <div><div class="k">Ingresos</div><div class="q num" style="color:var(--in)">${money(p.ingresos)}</div><div class="meter"><i style="width:${(p.ingresos / mx * 100).toFixed(0)}%;background:var(--in)"></i></div></div>
        <div><div class="k">Costos y gastos</div><div class="q num" style="color:var(--out)">${money(egresos)}</div><div class="meter"><i style="width:${(egresos / mx * 100).toFixed(0)}%;background:var(--out)"></i></div></div>
      </div>
      <p class="hint" style="margin-top:8px">${p.neta >= 0 ? 'Utilidad' : 'Pérdida'} del periodo: <b class="num" style="color:${p.neta >= 0 ? 'var(--in)' : 'var(--out)'}">${money(p.neta)}</b></p>
    </section>
    ${homePres()}
    <section class="sec"><div class="sec-h"><h2>¿Cómo voy en ${MESL[+S.settings.hasta.slice(5, 7) - 1].toLowerCase()}?</h2><button class="link" data-inf-go="graf">Ver gráficas</button></div><div class="panel pad">${monthChart(S.settings.hasta.slice(0, 7)).html}</div></section>
    <section class="sec"><div class="sec-h"><h2>Últimos movimientos</h2><button class="link" data-go="movs">Ver todos</button></div>
      <div class="panel">${ultimos.map(movRow).join('') || '<div class="empty"><b>Sin movimientos</b>Toca + para registrar el primero.</div>'}</div></section>`;
  bindRange(); bindCommon(); bindCharts($('#app'));
  $$('[data-acc]').forEach((b) => (b.onclick = () => accountSheet(b.dataset.acc)));
  $('#scanHome').onclick = () => leerFactura('');
  $$('[data-scan]').forEach((b) => (b.onclick = (ev) => { ev.stopPropagation(); leerFactura(b.dataset.scan); }));
  $$('[data-inf-go]').forEach((b) => (b.onclick = () => { informe = b.dataset.infGo; go('mas'); }));
  if ($('#detBan')) $('#detBan').onclick = bandejaSheet;
  showUpdateBanner();
}
function homePres() {
  const ym = S.settings.hasta.slice(0, 7);
  const pm = presupuestoMes(S.movs, S.presupuesto, ym, 0);
  if (!pm.gastoProy) return '';
  const pct = Math.round((pm.gastoReal / pm.gastoProy) * 100), over = pm.gastoReal > pm.gastoProy;
  const top = pm.rows.filter((r) => r.realMes > r.proyMes && r.proyMes).sort((a, b) => (b.realMes - b.proyMes) - (a.realMes - a.proyMes)).slice(0, 2);
  return `<section class="sec"><div class="sec-h"><h2>Presupuesto de ${MESL[+ym.slice(5) - 1].toLowerCase()}</h2><button class="link" data-inf-go="pres">Ver detalle</button></div>
    <div class="panel pad"><div style="display:flex;justify-content:space-between;align-items:baseline"><b class="num" style="font:700 1.25rem var(--display)">${money(pm.gastoReal)}</b><span class="hint num" style="margin:0">de ${money(pm.gastoProy)} · ${pct}%</span></div>
    <div class="meter"><i style="width:${Math.min(100, pct)}%;background:${over ? 'var(--out)' : 'var(--cobalt)'}"></i></div>
    ${top.length ? `<p class="hint" style="margin:8px 0 0">Te pasaste en ${top.map((r) => `<b>${esc(r.concepto.toLowerCase())}</b> (${money(r.realMes - r.proyMes)})`).join(' y ')}.</p>` : `<p class="hint" style="margin:8px 0 0">Vas dentro del presupuesto en todos los rubros.</p>`}</div></section>`;
}
function bindCommon() {
  $$('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go)));
  $$('[data-mov]').forEach((b) => (b.onclick = () => movDetail(b.dataset.mov)));
  $$('[data-pay]').forEach((b) => (b.onclick = () => payAsk(b.dataset.pay, b.dataset.occ)));
  $$('[data-snooze]').forEach((b) => (b.onclick = () => snooze(b.dataset.snooze, b.dataset.occ)));
}
function accountSheet(name) {
  const { desde, hasta } = S.settings;
  const b = balances(S.movs, S.accounts.filter((a) => a.name === name), desde, hasta)[0];
  const U = name.toUpperCase();
  const ms = S.movs.filter((m) => m.f >= desde && m.f <= hasta && [m.g, m.e].some((x) => (x || '').toUpperCase().includes(U.replace(/^TC /, '')) || (x || '').toUpperCase() === U))
    .sort((a, c) => c.f.localeCompare(a.f));
  openSheet(`<h3>${esc(name)}</h3><p class="sub">${fdate(desde, true)} – ${fdate(hasta, true)}</p>
    <div class="panel pad" style="background:var(--fog);margin-bottom:14px"><div class="kv">
      <span>Saldo inicial</span><b class="num">${money(b.ini)}</b><span>Ingresos</span><b class="num" style="color:var(--in)">${money(b.ing)}</b>
      <span>Egresos</span><b class="num" style="color:var(--out)">${money(b.egr)}</b>
      <span>${b.type === 'tc' ? 'Saldo TC (disponible)' : 'Saldo'}</span><b class="num">${money(b.saldo)}</b>
      ${b.type === 'tc' ? `<span>Deuda TC</span><b class="num" style="color:var(--out)">${money(b.deuda)}</b><span>Corte / pago</span><b>día ${b.corte} / día ${b.pago}</b>` : ''}
    </div></div>
    ${b.name !== 'EFECTIVO' && b.type !== 'anticipo' ? `<button class="btn block" id="pagar" style="margin-bottom:8px">Pagar con ${b.type === 'tc' ? 'esta tarjeta' : 'esta cuenta'}</button>
      <p class="hint" style="margin:0 0 14px">${b.app ? `Abre ${esc(b.appN || 'la app de tu banco')}. Cuando llegue el aviso del pago, la app te pedirá clasificarlo.` : 'Elige la app de tu banco; cuando llegue el aviso del pago, la app te pedirá clasificarlo.'}</p>` : ''}
    <div class="panel" style="padding:0">${ms.map(movRow).join('') || '<div class="empty">Sin movimientos en el periodo</div>'}</div>`, (el) => {
    $$('[data-mov]', el).forEach((x) => (x.onclick = () => movDetail(x.dataset.mov)));
    if ($('#pagar', el)) $('#pagar', el).onclick = () => pagarCon(S.accounts.find((a) => a.name === name));
  });
}

// ---------- MOVIMIENTOS ----------
let movQuery = '', movSel = null; // movSel = { y: 2026, ms: [11] }  (ms vacío = todo el año)
const MESL = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
function selLabel() {
  const { y, ms } = movSel;
  if (!ms.length || ms.length === 12) return `Todo ${y}`;
  const sorted = [...ms].sort((a, b) => a - b);
  const consecutive = sorted.every((m, i) => i === 0 || m === sorted[i - 1] + 1);
  if (sorted.length === 1) return `${MES[sorted[0] - 1]} ${y}`;
  if (consecutive) return `${MES[sorted[0] - 1]} – ${MES[sorted[sorted.length - 1] - 1]} ${y}`;
  return `${sorted.length} meses de ${y}`;
}
function renderMovs() {
  movSel = movSel || { y: +S.settings.hasta.slice(0, 4), ms: [+S.settings.hasta.slice(5, 7)] };
  const { y, ms } = movSel;
  const q = movQuery.toLowerCase();
  const inSel = (m) => m.f.startsWith(y + '-') && (!ms.length || ms.includes(+m.f.slice(5, 7)));
  const all = S.movs.filter((m) => inSel(m) && (!q || [m.d, m.e, m.g, m.i, m.m, m.h, String(Math.round(m.s))].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => (b.f + b.id).localeCompare(a.f + a.id));
  const list = all.slice(0, 500);
  const sum = (k) => all.filter((m) => kind(m) === k).reduce((a, m) => a + m.s, 0);
  const byDay = {};
  list.forEach((m) => (byDay[m.f] = byDay[m.f] || []).push(m));
  $('#app').innerHTML = `<div class="top"><div><h1>Movimientos</h1><p>${all.length} en el periodo</p></div>
      <button class="range" id="msel"><svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17"/></svg>${esc(selLabel())}</button></div>
    ${pendientes().length ? `<section class="sec"><div class="sec-h"><h2>Por clasificar</h2><button class="link" id="verband">Ver todos</button></div><div class="panel">${pendientes().slice(0, 3).map(detectRow).join('')}</div></section>` : ''}
    <input class="search" id="mq" type="search" placeholder="Buscar concepto, tercero, cuenta o valor" value="${esc(movQuery)}">
    <div class="flow" style="margin-bottom:6px"><div><div class="k">Entradas</div><div class="q num" style="color:var(--in)">${money(sum('in'))}</div></div><div><div class="k">Salidas</div><div class="q num" style="color:var(--out)">${money(sum('out'))}</div></div></div>
    ${Object.entries(byDay).map(([d, ms2]) => {
      const net = ms2.reduce((a, m) => a + (kind(m) === 'in' ? m.s : kind(m) === 'out' ? -m.s : 0), 0);
      return `<div class="day"><span>${fdate(d, true)}</span><span class="num">${net ? money(net) : ''}</span></div><div class="panel">${ms2.map(movRow).join('')}</div>`;
    }).join('') || '<div class="empty"><b>Nada por aquí</b>No hay movimientos con ese filtro.</div>'}
    ${all.length > list.length ? `<p class="hint" style="text-align:center">Mostrando los 500 más recientes de ${all.length}. Usa el buscador para encontrar el resto.</p>` : ''}`;
  $('#msel').onclick = monthPicker;
  if ($('#verband')) $('#verband').onclick = bandejaSheet;
  $$('#app [data-det]').forEach((b) => (b.onclick = () => clasificar(b.dataset.det)));
  const mq2 = $('#mq');
  mq2.oninput = () => { movQuery = mq2.value; clearTimeout(mq2.t); mq2.t = setTimeout(() => { renderMovs(); const n = $('#mq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  bindCommon();
}
function monthPicker() {
  let y = movSel.y, ms = [...movSel.ms];
  const years = [...new Set(S.movs.map((m) => +m.f.slice(0, 4)).concat([new Date().getFullYear()]))].sort();
  const has = (yy, mm) => S.movs.some((m) => m.f.startsWith(`${yy}-${String(mm).padStart(2, '0')}`));
  const draw = () => openSheet(`<h3>¿Qué meses quieres ver?</h3><p class="sub">Toca uno o varios meses. Sin ninguno marcado se muestra todo el año.</p>
    <div class="seg" style="margin-bottom:14px">${years.map((yy) => `<button data-y="${yy}" class="${yy === y ? 'on' : ''}">${yy}</button>`).join('')}</div>
    <div class="months">${MES.map((m, i) => `<button class="chip ${ms.includes(i + 1) ? 'on' : ''}" data-m="${i + 1}" ${has(y, i + 1) ? '' : 'disabled'}>${m}</button>`).join('')}</div>
    <div class="chips" style="margin:14px 0"><button class="chip" data-q="all">Todo el año</button><button class="chip" data-q="t">Último trimestre</button><button class="chip" data-q="s">Último semestre</button></div>
    <button class="btn block" id="mok">Ver ${ms.length ? ms.length + (ms.length === 1 ? ' mes' : ' meses') : 'todo ' + y}</button>`, (el) => {
    $$('[data-y]', el).forEach((b) => (b.onclick = () => { y = +b.dataset.y; ms = []; draw(); }));
    $$('[data-m]', el).forEach((b) => (b.onclick = () => { const m = +b.dataset.m; ms = ms.includes(m) ? ms.filter((x) => x !== m) : [...ms, m]; draw(); }));
    $$('[data-q]', el).forEach((b) => (b.onclick = () => {
      const last = Math.max(...S.movs.filter((m) => m.f.startsWith(y + '-')).map((m) => +m.f.slice(5, 7)), 1);
      ms = b.dataset.q === 'all' ? [] : Array.from({ length: b.dataset.q === 't' ? 3 : 6 }, (_, i) => last - i).filter((m) => m > 0);
      draw();
    }));
    $('#mok', el).onclick = () => { movSel = { y, ms }; closeSheet(); renderMovs(); window.scrollTo(0, 0); };
  });
  draw();
}
function movDetail(id) {
  const m = S.movs.find((x) => x.id === id); if (!m) return;
  openSheet(`<h3>${esc(m.e || m.d)}</h3><p class="sub">${fdate(m.f, true)}</p>
    <div class="big num" style="font:700 2.2rem var(--display);margin-bottom:14px">${money(m.s)}</div>
    <div class="kv" style="margin-bottom:18px">
      <span>Grupo</span><b>${esc(m.d)}</b><span>Tipo de pago</span><b>${esc(m.t)}</b><span>Forma de pago</span><b>${esc(m.g || '—')}</b>
      <span>Tercero</span><b>${esc(m.i || '—')}</b><span>Descripción</span><b>${esc(m.m || '—')}</b>
      <span>Subtotal</span><b class="num">${money(m.n)}</b>${m.q ? `<span>4x1000</span><b class="num">${money(m.q)}</b>` : ''}
      ${m.o || m.p ? `<span>IVA</span><b class="num">${money((m.o || 0) + (m.p || 0))}</b>` : ''}</div>
    ${m.d === PPE_GRUPO && m.t !== CART ? `<button class="btn soft block" id="ficha" style="margin-bottom:10px">${(S.activos || []).some((x) => x.movId === m.id) ? 'Ver ficha del activo' : 'Completar ficha del activo (vida útil)'}</button>` : ''}
    <div class="actions"><button class="btn danger" id="del">Eliminar</button><button class="btn" id="ed">Editar</button></div>`, (el) => {
    $('#ed', el).onclick = () => movForm(m);
    if ($('#ficha', el)) $('#ficha', el).onclick = () => { const fa = S.activos.find((x) => x.movId === m.id); activoForm(fa || null, fa ? null : { movId: m.id, nombre: m.m || m.e, costo: m.n, fecha: m.f, concepto: m.e }); };
    $('#del', el).onclick = () => {
      if (isClosed(m.f)) return toast(`El año ${m.f.slice(0, 4)} está cerrado. Reábrelo en Ajustes para modificarlo.`);
      const fa = (S.activos || []).find((x) => x.movId === id);
      if (!confirm(fa ? `¿Eliminar esta compra? También se elimina el activo "${fa.nombre}" del balance. No se puede deshacer.` : '¿Eliminar este movimiento? No se puede deshacer.')) return;
      if (fa) S.activos = S.activos.filter((x) => x !== fa);
      S.movs = S.movs.filter((x) => x.id !== id); save(); closeSheet(); render(); toast('Movimiento eliminado');
    };
  });
}

// ---------- Formulario de movimiento ----------
const PLANTILLAS = {
  gasto: { label: 'Gasto', d: 'GASTOS_VARIOS', t: PD },
  ingreso: { label: 'Ingreso', d: 'INGRESO', t: PD },
  activo: { label: 'Activo', d: PPE_GRUPO, t: PD },
  pagotc: { label: 'Pago tarjeta', d: 'PASIVOS', t: PD, pre: 'CUOTA ' },
  avance: { label: 'Avance', d: 'PASIVOS', t: PD, pre: 'AVANCE ' },
  traslado: { label: 'Traslado', d: 'TRASLADO_DE_FONDOS', t: PD },
  prestamo: { label: 'Préstamo', d: 'PRESTAMOS', t: CAUS },
  anticipo: { label: 'Anticipo', d: 'SERVICIOS_GENERALES', t: PD },
};
function conceptosDe(d) {
  const g = S.params.grupos.find((x) => x.id === d);
  return g ? g.conceptos.filter((c) => c.activo !== false).map((c) => c.n) : [];
}
function movForm(m0, pl0, e0, pre) {
  if (!m0 && pl0 === 'activo') return compraActivoForm(pre);
  const m = m0 ? { ...m0 } : { id: uid(), f: today(), d: 'GASTOS_VARIOS', e: '', t: PD, g: '', h: '', i: '', m: '', n: 0, o: 0, p: 0, q: 0, r: 0, s: 0 };
  let plantilla = m0 ? null : (pl0 || 'gasto');
  if (!m0 && pl0) { m.d = PLANTILLAS[pl0].d; m.t = PLANTILLAS[pl0].t; if (e0) m.e = e0; }
  const detId = pre && pre._det;
  if (!m0 && pre) { for (const [k, v] of Object.entries(pre)) if (k !== '_det' && v !== undefined && v !== '') m[k] = v; }
  const html = () => {
    const P = plantilla && PLANTILLAS[plantilla];
    const isTC = P && P.pre;
    const conceptoField = plantilla === 'anticipo'
      ? `<label class="f"><span>¿Qué tipo de anticipo?</span><div class="seg" id="fant"><button type="button" data-e="${ANT_REC}" class="${m.e === ANT_REC ? 'on' : ''}">Recibí de un cliente</button><button type="button" data-e="${ANT_ENT}" class="${m.e === ANT_ENT ? 'on' : ''}">Entregué a un proveedor</button></div>
         <div class="hint">${m.e === ANT_REC ? 'Entra el dinero y queda como deuda con el cliente hasta que le prestes el servicio.' : m.e === ANT_ENT ? 'Sale el dinero y queda a tu favor hasta que recibas el trabajo.' : 'No es ingreso ni gasto: se cruza después con la factura.'}</div></label>`
      : isTC
      ? `<label class="f"><span>Tarjeta</span><div class="chips">${cards().map((c) => `<button type="button" class="chip ${m.e === P.pre + c.name ? 'on' : ''}" data-e="${esc(P.pre + c.name)}">${esc(c.name)}</button>`).join('')}</div></label>`
      : plantilla === 'prestamo' ? ''
      : plantilla === 'traslado'
        ? `<label class="f"><span>Cuenta destino</span><div class="chips">${banks().map((c) => `<button type="button" class="chip ${m.e === c.name ? 'on' : ''}" data-e="${esc(c.name)}">${esc(c.name)}</button>`).join('')}</div></label>`
        : `<label class="f"><span>Concepto</span><input id="fe" list="dle" value="${esc(m.e)}" placeholder="Ej. MERCADO"><datalist id="dle">${conceptosDe(m.d).map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
           <div class="chips" style="margin-top:8px">${conceptosDe(m.d).slice(0, 10).map((c) => `<button type="button" class="chip ${m.e === c ? 'on' : ''}" data-e="${esc(c)}">${esc(c)}</button>`).join('')}</div></label>`;
    const medioLbl = plantilla === 'traslado' ? 'Cuenta origen' : plantilla === 'avance' ? 'Cuenta donde recibes el avance' : m.t === CART ? 'Medio de pago / cobro' : 'Forma de pago';
    const medios = plantilla === 'pagotc' || plantilla === 'avance' || plantilla === 'traslado' || plantilla === 'anticipo' ? banks()
      : [...banks(), ...cards(), ...(m.t === CART ? S.accounts.filter((a) => a.type === 'anticipo') : [])];
    // al editar un registro hecho con un medio que ya está inactivo, se sigue mostrando ese medio
    if (m.g && !medios.some((c) => c.name === m.g)) { const a = S.accounts.find((c) => c.name === m.g); if (a) medios.push(a); }
    const needMedio = m.t !== CAUS;
    return `<h3>${m0 ? 'Editar movimiento' : 'Nuevo movimiento'}</h3><p class="sub">Se guarda con las mismas columnas de tu BASEDATOS.</p>
      ${m0 ? '' : `<div class="chips" style="margin-bottom:16px">${Object.entries(PLANTILLAS).map(([k, v]) => `<button type="button" class="chip ${plantilla === k ? 'on' : ''}" data-pl="${k}">${v.label}</button>`).join('')}</div>`}
      <label class="f"><span>Valor</span><input id="fn" class="money num" inputmode="decimal" value="${m.n ? m.n : ''}" placeholder="$0"></label>
      ${!P || plantilla === 'gasto' ? `<label class="f"><span>Grupo</span><select id="fd">${grupos().map((g) => `<option ${g === m.d ? 'selected' : ''}>${g}</option>`).join('')}</select></label>` : ''}
      ${conceptoField}
      ${!P || ['gasto', 'ingreso', 'prestamo'].includes(plantilla) ? `<label class="f"><span>Tipo de pago</span><div class="seg" id="ft">
        ${plantilla === 'prestamo' ? '' : `<button type="button" data-t="${PD}" class="${m.t === PD ? 'on' : ''}">Pago directo</button>`}<button type="button" data-t="${CAUS}" class="${m.t === CAUS ? 'on' : ''}">${plantilla === 'prestamo' ? 'Presté' : 'Causación'}</button><button type="button" data-t="${CART}" class="${m.t === CART ? 'on' : ''}">${plantilla === 'prestamo' ? 'Me pagaron' : 'Cartera'}</button></div>
        <div class="hint">${m.t === CAUS ? (plantilla === 'prestamo' ? 'Sale de la cuenta elegida y queda por cobrar.' : 'Queda por pagar/cobrar; no mueve dinero todavía.') : m.t === CART ? 'Pago o cobro de algo causado antes.' : 'Mueve dinero hoy.'}</div></label>` : ''}
      ${plantilla === 'prestamo' && m.t === CAUS ? `<label class="f"><span>Cuenta o tarjeta de donde sale</span><div class="chips">${[...banks(), ...cards()].map((c) => `<button type="button" class="chip ${m.e === c.name ? 'on' : ''}" data-e="${esc(c.name)}">${esc(c.name)}</button>`).join('')}</div></label>` : ''}
      ${needMedio && !(plantilla === 'prestamo' && m.t === CAUS) ? `<label class="f"><span>${medioLbl}</span><div class="chips">${medios.map((c) => `<button type="button" class="chip ${m.g === c.name ? 'on' : ''}" data-g="${esc(c.name)}">${esc(c.name)}</button>`).join('')}</div></label>` : ''}
      <div class="two"><label class="f"><span>Fecha</span><input type="date" id="ff" value="${m.f}"></label>
      <label class="f"><span>Tercero${m.t !== PD || plantilla === 'prestamo' || plantilla === 'anticipo' ? '' : ' (opcional)'}</span><button type="button" class="tpick" id="fi">${m.i ? `<b>${esc(m.i)}</b>` : '<span>Elegir del maestro</span>'}<span>›</span></button></label></div>
      <label class="f"><span>Descripción</span><input id="fm" value="${esc(m.m)}" placeholder="Opcional"></label>
      <details class="more"><summary>IVA, impoconsumo y 4x1000</summary>
        <div class="two"><label class="f"><span>IVA 5%</span><input id="fo" inputmode="decimal" value="${m.o || ''}"></label><label class="f"><span>IVA 19%</span><input id="fp" inputmode="decimal" value="${m.p || ''}"></label></div>
        <div class="two"><label class="f"><span>4x1000</span><input id="fq" inputmode="decimal" value="${m.q || ''}" placeholder="Automático"></label><label class="f"><span>Impoconsumo</span><input id="fr" inputmode="decimal" value="${m.r || ''}"></label></div>
      </details>
      <div class="actions"><button class="btn ghost" id="fx">Cancelar</button><button class="btn" id="fs">Guardar</button></div>`;
  };
  const read = (el) => {
    const v = (id) => $(id, el);
    const numv = (id) => (v(id) ? parseFloat(String(v(id).value).replace(/[^\d.,-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0 : 0);
    m.n = numv('#fn'); if (v('#fd')) m.d = v('#fd').value; if (v('#fe')) m.e = v('#fe').value.trim();
    m.f = v('#ff').value; m.m = v('#fm').value.trim();
    m.o = numv('#fo'); m.p = numv('#fp'); m.r = numv('#fr'); m.qManual = v('#fq') && v('#fq').value !== '' ? numv('#fq') : null;
  };
  const mount = (el) => {
    $$('[data-pl]', el).forEach((b) => (b.onclick = () => { if (b.dataset.pl === 'activo') return compraActivoForm(); read(el); plantilla = b.dataset.pl; const P = PLANTILLAS[plantilla]; m.d = P.d; m.t = P.t; m.e = ''; m.g = ''; rerender(); }));
    $$('[data-e]', el).forEach((b) => (b.onclick = () => { read(el); m.e = b.dataset.e; rerender(); }));
    $$('[data-g]', el).forEach((b) => (b.onclick = () => { read(el); m.g = b.dataset.g; rerender(); }));
    $$('#ft [data-t]', el).forEach((b) => (b.onclick = () => { read(el); m.t = b.dataset.t; if (plantilla === 'prestamo') { m.e = ''; m.g = ''; } rerender(); }));
    const fd = $('#fd', el); if (fd) fd.onchange = () => { read(el); m.e = ''; rerender(); };
    $('#fi', el).onclick = () => { read(el); pickTercero(m.h, (t) => { m.h = t ? t.id : ''; m.i = t ? t.n : ''; rerender(); }, { tipo: m.d === 'INGRESO' || m.d === 'PRESTAMOS' ? 'Cliente' : 'Proveedor' }); };
    $('#fx', el).onclick = closeSheet;
    $('#fs', el).onclick = () => {
      read(el);
      if (!m.n) return toast('Escribe el valor');
      if (isClosed(m.f) || (m0 && isClosed(m0.f))) return toast(`El año ${(isClosed(m.f) ? m.f : m0.f).slice(0, 4)} está cerrado. Reábrelo en Ajustes para modificarlo.`);
      if (plantilla === 'anticipo' && !m.e) return toast('Elige si lo recibiste o lo entregaste');
      if (plantilla === 'anticipo' && !m.h) return toast('Elige el tercero del anticipo');
      if ([MED_ANT_CLI, MED_ANT_PRO].includes(m.g) && m.t !== CART) return toast('Los anticipos solo se usan para cruzar una cuenta por cobrar o por pagar (Cartera)');
      if (!m.e && m.d !== 'TRASLADO_DE_FONDOS' && plantilla !== 'prestamo') return toast('Elige el concepto');
      if (plantilla === 'prestamo' && m.t === CAUS && !m.e) return toast('Elige la cuenta o tarjeta de donde salió el dinero');
      // Todo pago directo o pago de cartera mueve dinero: necesita la cuenta, tarjeta o anticipo con que se hizo
      if ((m.t === PD || m.t === CART) && !m.g) return toast(m.t === CART && (m.d === 'INGRESO' || m.d === 'PRESTAMOS') ? 'Elige la cuenta donde entró el dinero' : 'Elige la forma de pago');
      if (plantilla === 'traslado' && !m.e) return toast('Elige la cuenta destino');
      if (m.t !== CAUS && !m.g && !(plantilla === 'prestamo')) return toast('Elige la forma de pago');
      if (plantilla === 'prestamo' && m.t === CAUS && !m.e) return toast('Elige la cuenta de donde sale');
      if (plantilla === 'prestamo' && !m.h) return toast('Elige a quién le prestaste');
      if ((m.t === CAUS || m.t === CART) && !m.h) return toast('Elige el tercero: queda en cuentas por cobrar o por pagar');
      if (plantilla === 'prestamo' && m.t === CART) m.e = 'ABONO A CAPITAL';
      m.q = m.qManual != null ? m.qManual : calcGMF(m, S.movs); delete m.qManual;
      m.s = Math.round(totalOf(m) * 100) / 100;
      ensureTercero(m);
      const ix = S.movs.findIndex((x) => x.id === m.id);
      if (ix >= 0) S.movs[ix] = m; else S.movs.push(m);
      const fa = (S.activos || []).find((x) => x.movId === m.id);
      if (fa) { if (m.d !== PPE_GRUPO || m.t === CART) delete fa.movId; else { fa.costo = m.n; fa.fecha = m.f; } }
      if (detId) marcarDetectado(detId, m.id);
      save(); closeSheet(); render(); toast(m0 ? 'Cambios guardados' : 'Movimiento registrado');
    };
    const fn = $('#fn', el); if (!m0 && !sheetRedibujo) setTimeout(() => fn.focus(), 250);
  };
  const rerender = () => openSheet(html(), mount);
  rerender();
}
function ensureTercero(m) {
  if (m.i && !m.h) {
    const t = S.terceros.find((x) => x.n.toLowerCase() === m.i.toLowerCase());
    if (t) m.h = t.id; else { const id = 'T' + uid(); S.terceros.push({ id, n: m.i, tel: '', tipo: '' }); m.h = id; }
  }
}


// ---------- MAESTRO DE TERCEROS ----------
const TIPOS_T = ['Cliente', 'Proveedor', 'Empleado', 'Otro'];
const layerSheet = { open: (h, m) => openSheet(h, m), close: closeSheet, el: () => $('#sheet') };
const layerPick = {
  open: (h, m) => { $('#pick').innerHTML = h; $('#pickWrap').hidden = false; $('#pick').scrollTop = 0; m && m($('#pick')); },
  close: () => { $('#pickWrap').hidden = true; $('#pick').innerHTML = ''; }, el: () => $('#pick'),
};
$('#pickWrap .scrim').addEventListener('click', () => layerPick.close());
const usoTercero = (id) => S.movs.filter((m) => m.h === id).length;
function terceroRow(t) {
  return `<button class="row" data-t="${esc(t.id)}"><div class="dot ${t.tipo === 'Cliente' ? 'in' : t.tipo === 'Proveedor' ? 'out' : 'mv'}">${esc(initials(t.n))}</div>
    <div class="t"><b>${esc(t.n)}</b><span>${esc([t.tipo || 'Sin tipo', (t.per === 'P.J' ? 'NIT ' : 'CC ') + t.id + (t.dv && t.per === 'P.J' ? '-' + t.dv : ''), t.ciudad].filter(Boolean).join(' · '))}</span></div></button>`;
}
function filtraTerceros(q, tipo) {
  q = (q || '').toLowerCase();
  return S.terceros.filter((t) => (!tipo || (tipo === '__sin' ? !t.tipo : t.tipo === tipo)) && (!q || [t.n, t.id, t.tel, t.ciudad].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => a.n.localeCompare(b.n, 'es'));
}
// Selector: buscar en el maestro o crear uno nuevo, sin perder lo que llevabas escrito
function pickTercero(currentId, cb, { tipo } = {}) {
  let q = '', soloTipo = '';
  const draw = () => {
    const list = filtraTerceros(q, soloTipo).slice(0, 80);
    layerPick.open(`<h3>Elegir tercero</h3><p class="sub">Del maestro de terceros. Así las cuentas por cobrar y por pagar no se mezclan.</p>
      <input class="search" id="tq" type="search" placeholder="Buscar nombre, NIT/CC, ciudad" value="${esc(q)}">
      <div class="chips" style="margin-bottom:10px"><button class="chip ${!soloTipo ? 'on' : ''}" data-tt="">Todos</button>${TIPOS_T.map((x) => `<button class="chip ${soloTipo === x ? 'on' : ''}" data-tt="${x}">${x}s</button>`).join('')}</div>
      <button class="btn soft block" id="tnew" style="margin-bottom:10px">Crear tercero nuevo</button>
      ${currentId ? '<button class="btn ghost block" id="tnone" style="margin-bottom:10px">Quitar tercero</button>' : ''}
      <div class="panel" style="padding:0 12px">${list.map(terceroRow).join('') || '<div class="empty">No hay coincidencias. Créalo con el botón de arriba.</div>'}</div>`, (el) => {
      const tq = $('#tq', el);
      tq.oninput = () => { q = tq.value; clearTimeout(tq.t); tq.t = setTimeout(() => { draw(); const n = $('#tq', layerPick.el()); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 200); };
      $$('[data-tt]', el).forEach((b) => (b.onclick = () => { soloTipo = b.dataset.tt; draw(); }));
      $$('[data-t]', el).forEach((b) => (b.onclick = () => { layerPick.close(); cb(S.terceros.find((t) => t.id === b.dataset.t)); }));
      $('#tnew', el).onclick = () => terceroForm(null, layerPick, (t) => { layerPick.close(); cb(t); }, { tipo, n: q });
      if ($('#tnone', el)) $('#tnone', el).onclick = () => { layerPick.close(); cb(null); };
    });
  };
  draw();
}
function terceroForm(t0, layer, cb, pre = {}) {
  const t = t0 ? { ...t0 } : { id: '', n: (pre.n || '').toUpperCase(), tipo: pre.tipo || 'Proveedor', per: 'P.N', dv: '', tel: '', email: '', dir: '', barrio: '', ciudad: 'BUENAVENTURA' };
  const usos = t0 ? usoTercero(t0.id) : 0;
  layer.open(`<h3>${t0 ? 'Editar tercero' : 'Nuevo tercero'}</h3><p class="sub">${t0 ? `${usos} movimiento${usos === 1 ? '' : 's'} usan este tercero.` : 'Queda en tu maestro para usarlo en cualquier registro.'}</p>
    <label class="f"><span>Tipo</span><div class="seg" id="xt">${TIPOS_T.map((x) => `<button type="button" data-v="${x}" class="${t.tipo === x ? 'on' : ''}">${x}</button>`).join('')}</div></label>
    <label class="f"><span>Persona</span><div class="seg" id="xp"><button type="button" data-v="P.N" class="${t.per !== 'P.J' ? 'on' : ''}">Natural (CC)</button><button type="button" data-v="P.J" class="${t.per === 'P.J' ? 'on' : ''}">Jurídica (NIT)</button></div></label>
    <div class="two" style="grid-template-columns:1fr 80px"><label class="f"><span>Número de identificación</span><input id="xi" inputmode="numeric" value="${esc(t.id)}" ${t0 && usos ? 'readonly' : ''}></label>
    <label class="f"><span>DV</span><input id="xd" inputmode="numeric" maxlength="1" value="${esc(t.dv)}"></label></div>
    <label class="f"><span>Nombre o razón social</span><input id="xn" value="${esc(t.n)}"></label>
    <div class="two"><label class="f"><span>Teléfono</span><input id="xtel" inputmode="tel" value="${esc(t.tel)}"></label><label class="f"><span>Correo</span><input id="xe" inputmode="email" value="${esc(t.email || '')}"></label></div>
    <label class="f"><span>Dirección</span><input id="xdir" value="${esc(t.dir || '')}"></label>
    <div class="two"><label class="f"><span>Barrio</span><input id="xb" value="${esc(t.barrio || '')}"></label><label class="f"><span>Ciudad</span><input id="xc" value="${esc(t.ciudad || '')}"></label></div>
    <div class="actions">${t0 && !usos ? '<button class="btn danger" id="xdel">Eliminar</button>' : `<button class="btn ghost" id="xx">Cancelar</button>`}<button class="btn" id="xs">Guardar</button></div>`, (el) => {
    const seg = (id, k) => $$(`#${id} [data-v]`, el).forEach((b) => (b.onclick = () => { t[k] = b.dataset.v; $$(`#${id} [data-v]`, el).forEach((x) => x.classList.toggle('on', x === b)); }));
    seg('xt', 'tipo'); seg('xp', 'per');
    if ($('#xx', el)) $('#xx', el).onclick = () => layer.close();
    if ($('#xdel', el)) $('#xdel', el).onclick = () => { if (!confirm(`¿Eliminar a ${t.n} del maestro?`)) return; S.terceros = S.terceros.filter((x) => x.id !== t0.id); save(); layer.close(); render(); toast('Tercero eliminado'); };
    $('#xs', el).onclick = () => {
      const v = (id) => $(id, el).value.trim();
      const id = v('#xi').replace(/[^\dA-Za-z]/g, ''), n = v('#xn').toUpperCase().replace(/\s+/g, ' ');
      if (!id) return toast('Escribe el número de identificación');
      if (!n) return toast('Escribe el nombre o razón social');
      const dupId = S.terceros.find((x) => x.id === id && (!t0 || x.id !== t0.id));
      if (dupId) return toast(`Ese número ya es de ${dupId.n}`);
      const dupN = S.terceros.find((x) => x.n === n && (!t0 || x.id !== t0.id));
      if (dupN) return toast(`Ya existe ${n} con identificación ${dupN.id}`);
      Object.assign(t, { id, n, dv: v('#xd'), tel: v('#xtel'), email: v('#xe'), dir: v('#xdir'), barrio: v('#xb').toUpperCase(), ciudad: v('#xc').toUpperCase() });
      if (t0) {
        const ix = S.terceros.findIndex((x) => x.id === t0.id); S.terceros[ix] = t;
        if (t0.n !== t.n || t0.id !== t.id) {
          for (const m of S.movs) if (m.h === t0.id) { m.h = t.id; m.i = t.n; }
          for (const p of S.programados) if (p.h === t0.id) { p.h = t.id; p.i = t.n; }
        }
      } else S.terceros.push(t);
      save(); toast(t0 ? 'Tercero actualizado' : 'Tercero creado'); cb ? cb(t) : (layer.close(), render());
    };
  });
}
let terQ = '', terTipo = '';
function renderTerceros() {
  const list = filtraTerceros(terQ, terTipo);
  const cnt = (x) => S.terceros.filter((t) => t.tipo === x).length;
  $('#app').innerHTML = `<div class="top"><div><button class="link" id="bk">‹ Informes</button><h1>Maestro de terceros</h1><p>${S.terceros.length} registrados</p></div><button class="btn sm" id="tadd">Nuevo</button></div>
    <input class="search" id="tq" type="search" placeholder="Buscar nombre, NIT/CC, teléfono o ciudad" value="${esc(terQ)}">
    <div class="chips" style="margin-bottom:12px"><button class="chip ${!terTipo ? 'on' : ''}" data-tt="">Todos</button>${TIPOS_T.map((x) => `<button class="chip ${terTipo === x ? 'on' : ''}" data-tt="${x}">${x}s · ${cnt(x)}</button>`).join('')}<button class="chip ${terTipo === '__sin' ? 'on' : ''}" data-tt="__sin">Sin tipo · ${S.terceros.filter((t) => !t.tipo).length}</button></div>
    <div class="panel">${list.map(terceroRow).join('') || '<div class="empty"><b>Sin resultados</b>Prueba con otra búsqueda.</div>'}</div>`;
  $('#bk').onclick = () => { informe = null; render(); };
  $('#tadd').onclick = () => terceroForm(null, layerSheet);
  const tq = $('#tq'); tq.oninput = () => { terQ = tq.value; clearTimeout(tq.t); tq.t = setTimeout(() => { renderTerceros(); const n = $('#tq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 200); };
  $$('[data-tt]').forEach((b) => (b.onclick = () => { terTipo = b.dataset.tt; renderTerceros(); }));
  $$('[data-t]').forEach((b) => (b.onclick = () => terceroDetail(b.dataset.t)));
}
function terceroDetail(id) {
  const t = S.terceros.find((x) => x.id === id); if (!t) return;
  const ms = S.movs.filter((m) => m.h === id).sort((a, b) => b.f.localeCompare(a.f));
  const c = cartera(S.movs, S.terceros);
  const cxc = c.cxc.find((x) => x.id === id), cxp = c.cxp.find((x) => x.id === id);
  openSheet(`<h3>${esc(t.n)}</h3><p class="sub">${esc(t.tipo || 'Sin tipo')} · ${t.per === 'P.J' ? 'NIT' : 'CC'} ${esc(t.id)}${t.dv ? '-' + esc(t.dv) : ''}</p>
    <div class="panel pad" style="background:var(--fog);margin-bottom:12px"><div class="kv">
      ${t.tel ? `<span>Teléfono</span><b>${esc(t.tel)}</b>` : ''}${t.email ? `<span>Correo</span><b>${esc(t.email)}</b>` : ''}
      ${t.dir ? `<span>Dirección</span><b>${esc(t.dir)}</b>` : ''}${t.ciudad ? `<span>Ciudad</span><b>${esc([t.barrio, t.ciudad].filter(Boolean).join(', '))}</b>` : ''}
      <span>Por cobrar</span><b class="num" style="color:var(--in)">${money(cxc ? cxc.saldo : 0)}</b><span>Por pagar</span><b class="num" style="color:var(--out)">${money(cxp ? cxp.saldo : 0)}</b>
    </div></div>
    <button class="btn soft block" id="ted" style="margin-bottom:12px">Editar datos</button>
    <div class="panel" style="padding:0 12px">${ms.slice(0, 60).map(movRow).join('') || '<div class="empty">Aún no tiene movimientos</div>'}</div>`, (el) => {
    $('#ted', el).onclick = () => terceroForm(t, layerSheet);
    $$('[data-mov]', el).forEach((y) => (y.onclick = () => movDetail(y.dataset.mov)));
  });
}

// ---------- GASTOS PROGRAMADOS ----------
// Cada programado genera ocurrencias: en la fecha de causación se registra la CAUSACION;
// en la fecha de pago se pregunta si ya se pagó y por qué medio, y se registra el pago (CARTERA).
function occurrences(p, until) {
  const out = [], k = frecMonths(p.frec);
  const gap = Math.round((new Date(p.pago) - new Date(p.causa)) / 864e5);
  for (let i = 0; i < 400; i++) {
    const causa = k ? addMonths(p.causa, i * k) : p.causa;
    if (causa > until || (p.hasta && causa > p.hasta)) break;
    out.push({ key: causa, causa, pago: k ? addDays(causa, gap) : p.pago, st: (p.occ || {})[causa] || {} });
    if (!k) break;
  }
  return out;
}
function processDue() {
  const t = today(); let n = 0;
  for (const p of S.programados) {
    if (!p.activo) continue;
    p.occ = p.occ || {};
    for (const o of occurrences(p, t)) {
      if (o.st.causadoId || o.st.omitida) continue;
      // id fijo por programado y fecha: si los dos celulares lo causan, queda una sola vez al sincronizar
      const mv = { id: `pc_${p.id}_${o.key}`, f: o.causa, d: p.d, e: p.e, t: CAUS, g: '', h: p.h || '', i: p.i || p.nombre, m: p.nombre, n: p.valor, o: 0, p: 0, q: 0, r: 0 };
      mv.s = totalOf(mv); ensureTercero(mv); if (!S.movs.some((x) => x.id === mv.id)) S.movs.push(mv);
      p.occ[o.key] = { ...(p.occ[o.key] || {}), causadoId: mv.id }; n++;
    }
  }
  if (n) save();
  return n;
}
function pendingBills() {
  const t = today(), horizon = addDays(t, 5), list = [];
  for (const p of S.programados) {
    if (!p.activo) continue;
    for (const o of occurrences(p, t)) if (!o.st.pagadoId && !o.st.omitida && o.pago <= horizon) list.push({ p, o });
  }
  return list.sort((a, b) => a.o.pago.localeCompare(b.o.pago));
}
function billCard({ p, o }) {
  const t = today();
  const late = o.pago < t, due = o.pago <= t;
  const cls = o.st.pagadoId ? 'paid' : late ? 'late' : due ? 'due' : '';
  const pill = o.st.pagadoId ? '<span class="pill green">Pagada</span>' : late ? `<span class="pill red">Vencida hace ${Math.round((new Date(t) - new Date(o.pago)) / 864e5)} d</span>` : due ? '<span class="pill amber">Vence hoy</span>' : `<span class="pill">Vence ${fdate(o.pago)}</span>`;
  return `<div class="bill ${cls}"><div class="bh"><div><b>${esc(p.nombre)}</b><div class="bm">${esc(p.e)} · causada el ${fdate(o.causa)} · pago ${fdate(o.pago)}</div></div>
    <div style="text-align:right"><b class="num">${money(p.valor)}</b><div style="margin-top:4px">${pill}</div></div></div>
    ${o.st.pagadoId ? '' : `<div class="ba"><button class="btn sm" data-pay="${p.id}" data-occ="${o.key}">Ya la pagué</button><button class="btn sm ghost" data-snooze="${p.id}" data-occ="${o.key}">Recordar mañana</button></div>`}</div>`;
}
function renderProg() {
  const t = today();
  const pend = pendingBills();
  const items = S.programados.map((p) => {
    const occ = occurrences(p, addDays(t, 400));
    const next = occ.find((o) => !o.st.pagadoId && !o.st.omitida);
    return { p, next };
  });
  $('#app').innerHTML = `<div class="top"><div><h1>Programados</h1><p>Se causan solos y te preguntan al vencer</p></div><button class="btn sm" id="newp">Nuevo</button></div>
    ${pend.length ? `<section class="sec"><div class="sec-h"><h2>Por confirmar pago</h2></div>${pend.map(billCard).join('')}</section>` : ''}
    <section class="sec"><div class="sec-h"><h2>Mis gastos programados</h2></div>
    ${items.length ? `<div class="panel">${items.map(({ p, next }) => `<button class="row" data-prog="${p.id}"><div class="dot ${p.activo ? 'cz' : 'mv'}">${esc(initials(p.nombre))}</div>
      <div class="t"><b>${esc(p.nombre)}</b><span>${p.activo ? `${{ unica: 'Una vez', mensual: 'Cada mes', bimestral: 'Cada 2 meses', trimestral: 'Cada 3 meses', semestral: 'Cada 6 meses', anual: 'Cada año' }[p.frec]} · próximo pago ${next ? fdate(next.pago) : '—'}` : 'Pausado'}</span></div>
      <div class="v num">${money(p.valor)}</div></button>`).join('')}</div>`
      : `<div class="panel"><div class="empty"><b>Programa tu primera factura</b>Internet, plan de celular, arriendo… se causan en la fecha que elijas y te avisamos el día de pago.</div></div>`}</section>`;
  $('#newp').onclick = () => progForm();
  $$('[data-prog]').forEach((b) => (b.onclick = () => progForm(S.programados.find((p) => p.id === b.dataset.prog))));
  bindCommon();
}
function progForm(p0) {
  const t = today();
  const p = p0 ? { ...p0 } : { id: uid(), nombre: '', d: 'GASTOS_VARIOS', e: '', i: '', h: '', valor: 0, causa: t, pago: addDays(t, 5), frec: 'mensual', medio: '', activo: true, occ: {} };
  const html = () => `<h3>${p0 ? 'Editar programado' : 'Nuevo gasto programado'}</h3><p class="sub">En la fecha de causación se registra como cuenta por pagar. En la fecha de pago te llega una notificación para confirmar.</p>
    <label class="f"><span>Nombre</span><input id="pn" value="${esc(p.nombre)}" placeholder="Ej. Internet Codisert"></label>
    <label class="f"><span>Valor</span><input id="pv" class="money num" inputmode="decimal" value="${p.valor || ''}" placeholder="$0"></label>
    <div class="two"><label class="f"><span>Grupo</span><select id="pd">${grupos().filter((g) => ['gasto', 'costo', 'financiero'].includes((S.params.grupos.find((x) => x.id === g) || {}).clase)).map((g) => `<option ${g === p.d ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    <label class="f"><span>Concepto</span><input id="pe" list="dpe" value="${esc(p.e)}"><datalist id="dpe">${conceptosDe(p.d).map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label></div>
    <label class="f"><span>Proveedor</span><button type="button" class="tpick" id="pi">${p.i ? `<b>${esc(p.i)}</b>` : '<span>Elegir del maestro</span>'}<span>›</span></button></label>
    <div class="two"><label class="f"><span>Fecha de causación</span><input type="date" id="pc" value="${p.causa}"></label>
    <label class="f"><span>Fecha de pago</span><input type="date" id="pp" value="${p.pago}"></label></div>
    <label class="f"><span>Se repite</span><select id="pf">${[['unica', 'Una sola vez'], ['mensual', 'Cada mes'], ['bimestral', 'Cada 2 meses'], ['trimestral', 'Cada 3 meses'], ['semestral', 'Cada 6 meses'], ['anual', 'Cada año']].map(([k, l]) => `<option value="${k}" ${p.frec === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    ${p0 ? `<label class="f" style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="pa" ${p.activo ? 'checked' : ''} style="width:auto"> <span style="margin:0">Activo</span></label>` : ''}
    <div class="actions">${p0 ? '<button class="btn danger" id="pdel">Eliminar</button>' : '<button class="btn ghost" id="px">Cancelar</button>'}<button class="btn" id="ps">Guardar</button></div>`;
  const readP = (el) => {
    p.nombre = $('#pn', el).value.trim(); p.valor = parseFloat(String($('#pv', el).value).replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0;
    p.d = $('#pd', el).value; p.e = $('#pe', el).value.trim(); p.causa = $('#pc', el).value; p.pago = $('#pp', el).value; p.frec = $('#pf', el).value;
    if ($('#pa', el)) p.activo = $('#pa', el).checked;
  };
  const mountP = (el) => {
    $('#pi', el).onclick = () => { readP(el); pickTercero(p.h, (t) => { p.h = t ? t.id : ''; p.i = t ? t.n : ''; openSheet(html(), mountP); }, { tipo: 'Proveedor' }); };
    $('#pd', el).onchange = () => { const dl = $('#dpe', el); dl.innerHTML = conceptosDe($('#pd', el).value).map((c) => `<option value="${esc(c)}">`).join(''); };
    if ($('#px', el)) $('#px', el).onclick = closeSheet;
    if ($('#pdel', el)) $('#pdel', el).onclick = () => { if (!confirm('¿Eliminar este programado? Los movimientos ya registrados se conservan.')) return; S.programados = S.programados.filter((x) => x.id !== p.id); save(); afterDataChange(); closeSheet(); render(); };
    $('#ps', el).onclick = () => {
      readP(el); p.e = p.e || p.nombre.toUpperCase();
      if (!p.h) return toast('Elige el proveedor del maestro de terceros');
      if (!p.nombre || !p.valor) return toast('Escribe el nombre y el valor');
      if (p.pago < p.causa) return toast('La fecha de pago no puede ser antes de la causación');
      const ix = S.programados.findIndex((x) => x.id === p.id); if (ix >= 0) S.programados[ix] = p; else S.programados.push(p);
      save(); const n = processDue(); afterDataChange(); closeSheet(); render();
      toast(n ? `Programado guardado · ${n} causación${n > 1 ? 'es' : ''} registrada${n > 1 ? 's' : ''}` : 'Programado guardado');
    };
  };
  openSheet(html(), mountP);
}
// Flujo de confirmación de pago: ¿ya pagaste? -> ¿con qué medio? -> registro
function payAsk(pid, key, direct = false, pre = null) {
  const p = S.programados.find((x) => x.id === pid); if (!p) return;
  const o = occurrences(p, addDays(today(), 400)).find((x) => x.key === key); if (!o || o.st.pagadoId) return;
  if (!direct) {
    return openSheet(`<h3>¿Ya pagaste ${esc(p.nombre)}?</h3><p class="sub">${money(p.valor)} · vence ${fdate(o.pago, true)}</p>
      <div class="actions"><button class="btn ghost" id="no">Todavía no</button><button class="btn" id="si">Sí, ya pagué</button></div>`, (el) => {
      $('#no', el).onclick = () => { snooze(pid, key); closeSheet(); };
      $('#si', el).onclick = () => payAsk(pid, key, true);
    });
  }
  // si ya llegó el aviso del banco de este pago, se usan sus datos y se registra una sola vez
  if (!pre) { const av = avisoDePago(pid, key, +p.valor || 0, o.pago, ''); if (av && Math.abs((new Date(av.p.fecha || today()) - new Date(o.pago)) / 864e5) <= 20) pre = { medio: av.p.cuenta, valor: Math.round(av.p.monto * 100) / 100, fecha: av.p.fecha, detId: av.id }; }
  let medio = (pre && pre.medio) || p.medio || '';
  const html = () => `<h3>¿Con qué la pagaste?</h3><p class="sub">${esc(p.nombre)} · ${money(p.valor)}</p>${pre && pre.detId ? '<div class="verdict good" style="margin:0 0 12px">Se usará el aviso de tu banco de este pago: queda registrado una sola vez.</div>' : ''}
    <label class="f"><span>Medio de pago</span><div class="chips">${mediosPago(medio).map((a) => `<button class="chip ${medio === a.name ? 'on' : ''}" data-g="${esc(a.name)}">${esc(a.name)}</button>`).join('')}</div></label>
    <div class="two"><label class="f"><span>Valor pagado</span><input id="vv" class="num" inputmode="decimal" value="${(pre && pre.valor) || p.valor}"></label><label class="f"><span>Fecha de pago</span><input type="date" id="vf" value="${(pre && pre.fecha) || today()}"></label></div>
    <button class="btn block" id="reg" ${medio ? '' : 'disabled'}>Registrar pago</button>`;
  const mount = (el) => {
    $$('[data-g]', el).forEach((b) => (b.onclick = () => { medio = b.dataset.g; openSheet(html(), mount); }));
    $('#reg', el).onclick = () => {
      const val = parseFloat(String($('#vv', el).value).replace(/[^\d.,]/g, '').replace(',', '.')) || p.valor;
      const mv = { id: uid(), f: $('#vf', el).value || today(), d: p.d, e: p.e, t: CART, g: medio, h: p.h || '', i: p.i || p.nombre, m: 'Pago ' + p.nombre, n: val, o: 0, p: 0, r: 0 };
      mv.q = calcGMF(mv, S.movs); mv.s = totalOf(mv); ensureTercero(mv); S.movs.push(mv);
      p.medio = medio; p.occ = p.occ || {}; p.occ[key] = { ...(p.occ[key] || {}), pagadoId: mv.id };
      // el aviso del banco de este mismo pago queda registrado con este movimiento (no se pide clasificarlo)
      const av = (pre && pre.detId && S.detectados.find((x) => x.id === pre.detId)) || avisoDePago(pid, key, val, mv.f, medio);
      if (av) marcarDetectado(av.id, mv.id);
      save(); afterDataChange(); closeSheet(); render(); updateBadge(); toast(av ? `Pago registrado con ${medio}. El aviso del banco quedó unido a este pago` : `Pago registrado con ${medio}`);
    };
  };
  openSheet(html(), mount);
}
function snooze(pid, key) {
  const p = S.programados.find((x) => x.id === pid); if (!p) return;
  p.occ = p.occ || {}; p.occ[key] = { ...(p.occ[key] || {}), snooze: addDays(today(), 1) };
  save(); afterDataChange(); render(); toast('Te recuerdo mañana a las 9:00 a. m.');
}
function updateBadge() {
  const n = S ? pendingBills().filter((x) => x.o.pago <= today()).length : 0;
  const b = $('#progBadge'); b.hidden = !n; b.textContent = n;
  const k = S ? pendientes().length : 0, mb = $('#movBadge'); if (mb) { mb.hidden = !k; mb.textContent = k; }
}

// ---------- Notificaciones locales ----------
const nid = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h) % 2000000000; };
const at = (iso, h) => new Date(`${iso}T${String(h).padStart(2, '0')}:00:00`);
async function scheduleAll() {
  if (!NATIVE || !S) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') { const r = await LocalNotifications.requestPermissions(); if (r.display !== 'granted') return; }
    const pend = await LocalNotifications.getPending();
    if (pend.notifications.length) await LocalNotifications.cancel({ notifications: pend.notifications.map((n) => ({ id: n.id })) });
    const now = new Date(), t = today(), list = [];
    for (const p of S.programados) {
      if (!p.activo) continue;
      for (const o of occurrences(p, addDays(t, 60))) {
        if (o.st.pagadoId || o.st.omitida) continue;
        const causaAt = at(o.causa, 8);
        if (!o.st.causadoId && causaAt > now) list.push({ id: nid(p.id + o.key + 'c'), title: `Se causa ${p.nombre}`, body: `${money(p.valor)} queda por pagar. Fecha de pago: ${fdate(o.pago, true)}.`, channelId: 'recordatorios', schedule: { at: causaAt, allowWhileIdle: true }, extra: { pid: p.id, key: o.key, kind: 'causa' } });
        let when = at(o.pago, 9);
        if (o.st.snooze) when = at(o.st.snooze, 9);
        if (when <= now) { when = at(t, 9); if (when <= now) when = at(addDays(t, 1), 9); }
        list.push({ id: nid(p.id + o.key + 'p'), title: `¿Ya pagaste ${p.nombre}?`, body: `${money(p.valor)} · vence ${fdate(o.pago, true)}. Toca para registrar el pago.`, actionTypeId: 'PAGO', channelId: 'recordatorios', schedule: { at: when, allowWhileIdle: true }, extra: { pid: p.id, key: o.key, kind: 'pago' } });
      }
    }
    if (list.length) await LocalNotifications.schedule({ notifications: list.slice(0, 60) });
  } catch (e) { console.warn('notificaciones', e); }
}
async function setupNotifications() {
  if (!NATIVE) return;
  try { await LocalNotifications.createChannel({ id: 'recordatorios', name: 'Recordatorios de pagos', description: 'Gastos programados por causar y pagar', importance: 5, visibility: 0, vibration: true }); } catch {}
  try {
    await LocalNotifications.createChannel?.({ id: 'facturas', name: 'Facturas programadas', importance: 4 }).catch(() => {});
    await LocalNotifications.registerActionTypes({ types: [{ id: 'PAGO', actions: [{ id: 'si', title: 'Sí, ya pagué', foreground: true }, { id: 'no', title: 'Aún no' }] }] });
    LocalNotifications.addListener('localNotificationActionPerformed', ({ actionId, notification }) => {
      const x = notification.extra || {};
      if (!x.pid || !S) return;
      if (actionId === 'no') return snooze(x.pid, x.key);
      if (x.kind === 'causa') { go('prog'); return; }
      payAsk(x.pid, x.key, actionId === 'si');
    });
  } catch (e) { console.warn(e); }
}
function afterDataChange() { scheduleAll(); }

// ---------- INFORMES ----------
let informe = null;
const ICO = {
  pres: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
  graf: '<path d="M3 20h18M6 16l4-5 3 3 5-7"/>',
  saldos: '<path d="M3 10h18M5 10V18M9 10v8M15 10v8M19 10v8M3 20h18M12 3l9 5H3z"/>',
  tc: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
  pyg: '<path d="M4 19V10M10 19V5M16 19v-7M21 19H3"/>',
  cxc: '<path d="M12 3v18M7 8h7a3 3 0 0 1 0 6H8"/>',
  cxp: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  bg: '<path d="M12 3v18M5 7h14M3 13l2-6 2 6a2 2 0 0 1-4 0zM17 13l2-6 2 6a2 2 0 0 1-4 0zM8 21h8"/>',
  pygc: '<path d="M4 19V9M9 19V5M15 19v-8M20 19V7M3 21h18"/>',
  ant: '<path d="M4 12h12M12 8l4 4-4 4M20 5v14"/>',
  terceros: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.8M18 19a5 5 0 0 0-2.5-4.3"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>',
};
function renderMas() {
  const R = { pyg: renderPyG, saldos: renderSaldos, ajustes: renderAjustes, pres: renderPresupuesto, graf: renderGraficas, tc: renderTarjetas, terceros: renderTerceros,
    bg: renderBG, pygc: renderPyGComp, ant: renderAnticipos, par_grupos: renderParGrupos, par_medios: renderParMedios, par_activos: renderParActivos };
  if (informe === 'cxc' || informe === 'cxp') return renderCartera(informe);
  if (R[informe]) return R[informe]();
  const items = [
    ['pres', 'Presupuesto', 'Proyectado vs real por quincena'],
    ['graf', '¿Cómo voy?', 'Gráficas del mes y análisis anual'],
    ['bg', 'Situación financiera', 'Activos = Pasivos + Patrimonio (NIIF)'],
    ['pyg', 'Estado de resultados', 'Utilidad antes y después del pago de pasivos'],
    ['pygc', 'P&G comparativo', 'Un año contra otro, completo o a la misma fecha'],
    ['tc', 'Tarjetas de crédito', 'Pagos, compras y avances por tarjeta'],
    ['saldos', 'Bancos y tarjetas', 'Saldos, ingresos y egresos con gráficas'],
    ['cxc', 'Cuentas por cobrar', 'Préstamos y servicios pendientes de cobro'],
    ['cxp', 'Cuentas por pagar', 'Facturas causadas sin pagar'],
    ['ant', 'Anticipos', 'Recibidos de clientes y entregados a proveedores'],
    ['terceros', 'Maestro de terceros', `${S.terceros.length} clientes, proveedores y otros`],
    ['ajustes', 'Ajustes y versión', `Versión ${VERSION}${!NATIVE && WEB_BUILD ? ` · web ${WEB_BUILD}` : ''} · modo noche · respaldo`],
  ];
  $('#app').innerHTML = `<div class="top"><div><h1>Informes</h1><p>Mismo cálculo de tu Excel</p></div>${rangeChip()}</div>
    <div class="panel menu">${items.map(([k, t, sub]) => `<button class="row" data-inf="${k}"><div class="ic"><svg viewBox="0 0 24 24">${ICO[k]}</svg></div><div class="t"><b>${t}</b><span>${sub}</span></div></button>`).join('')}</div>`;
  bindRange();
  $$('[data-inf]').forEach((b) => (b.onclick = () => { informe = b.dataset.inf; render(); window.scrollTo(0, 0); }));
}
const back = (title, sub, right) => `<div class="top"><div><button class="link" id="bk">‹ Informes</button><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${right ?? rangeChip()}</div>`;
function bindBack() { $('#bk').onclick = () => { informe = null; render(); }; bindRange(); bindCharts($('#app')); }
const cardNames = () => cards().map((c) => c.name);

// --- Bancos y tarjetas (gráficas DISTRIBUCIÓN SALDO e INGRESO VS EGRESOS de la hoja BANCOS)
function renderSaldos() {
  const { desde, hasta } = S.settings;
  const bal = balances(S.movs, moneyAcc(), desde, hasta);
  const table = (rows, tc) => `<div class="panel">${rows.map((b) => `<button class="row" data-acc="${esc(b.name)}"><div class="dot" style="background:${b.color};color:#fff">${esc(initials(b.name.replace(/^(TC|Cta Aho) /, '')))}</div>
      <div class="t"><b>${esc(b.name)}</b><span class="num">Inicial ${money(b.ini)} · +${money(b.ing)} · -${money(b.egr)}</span></div>
      <div style="text-align:right"><div class="v num">${money(b.saldo)}</div>${tc ? `<div class="hint num" style="margin:0;color:var(--out)">Deuda ${money(b.deuda)}</div>` : ''}</div></button>`).join('')}</div>`;
  const tb = bal.filter((b) => b.type === 'bank'), tt = bal.filter((b) => b.type === 'tc');
  const dist = (rows, key, label) => { const mx = Math.max(1, ...rows.map((r) => Math.abs(r[key]))); return `<div class="panel pad" style="margin-top:10px"><div class="sec-h"><h2 style="font-size:.98rem">${label}</h2></div>${rows.map((r) => `<div class="hbar"><span>${esc(r.name)}</span><div class="tr"><i style="width:${(Math.abs(r[key]) / mx * 100).toFixed(1)}%;background:${r.color}"></i></div><b class="num">${money(r[key])}</b></div>`).join('')}</div>`; };
  const io = { ing: { key: 'ing', name: 'Ingresos', color: SERIE.ing }, egr: { key: 'egr', name: 'Egresos', color: SERIE.gas } };
  $('#app').innerHTML = back('Bancos y tarjetas', `Corte al ${fdate(hasta, true)}`) +
    `<section class="sec"><div class="sec-h"><h2>Bancos</h2><b class="num">${money(tb.reduce((a, b) => a + b.saldo, 0))}</b></div>${table(tb)}
      ${dist(tb, 'saldo', 'Distribución del saldo')}
      <div class="panel pad" style="margin-top:10px"><div class="sec-h"><h2 style="font-size:.98rem">Ingresos vs egresos del periodo</h2></div>${pairBars({ rows: tb, a: io.ing, b: io.egr })}</div></section>
     <section class="sec"><div class="sec-h"><h2>Tarjetas de crédito</h2><b class="num" style="color:var(--out)">${money(tt.reduce((a, b) => a + b.deuda, 0))}</b></div>${table(tt, true)}
      ${dist(tt, 'deuda', 'Distribución de la deuda')}
      <div class="panel pad" style="margin-top:10px"><div class="sec-h"><h2 style="font-size:.98rem">Pagos vs compras del periodo</h2></div>${pairBars({ rows: tt, a: { ...io.ing, name: 'Pagos a la tarjeta' }, b: { ...io.egr, name: 'Compras y avances' } })}</div></section>`;
  bindBack(); $$('[data-acc]').forEach((b) => (b.onclick = () => accountSheet(b.dataset.acc)));
}

// --- Estado de resultados con pago de pasivos (filas 26-29 del P&G)
function renderPyG() {
  const { desde, hasta } = S.settings;
  const p = pygS(desde, hasta);
  const pp = pagoPasivos(S.movs, cardNames(), desde, hasta);
  const despues = p.neta - Math.abs(pp.total);
  const g = Object.entries(p.porGasto).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const sub = (o) => Object.entries(o).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr class="sub"><td>${esc(k)}</td><td class="num">${money(v)}</td></tr>`).join('');
  const parts = [...g.slice(0, 5).map(([k, v]) => ({ name: k, value: v }))];
  const otros = g.slice(5).reduce((a, [, v]) => a + v, 0);
  if (otros) parts.push({ name: 'Otros gastos', value: otros });
  if (p.costos) parts.push({ name: 'Costos', value: p.costos });
  if (p.financieros) parts.push({ name: 'Financieros', value: p.financieros });
  parts.sort((a, b) => b.value - a.value).forEach((x, i) => (x.color = SEQ[Math.min(i, SEQ.length - 1)]));
  $('#app').innerHTML = back('Estado de resultados', `${fdate(desde, true)} – ${fdate(hasta, true)}`) +
    `<section class="sec"><div class="panel pad"><table class="pl">
      <tr><td>Ingresos brutos</td><td class="num">${money(p.ingresos)}</td></tr>${sub(p.porIngreso)}
      <tr><td>Costos</td><td class="num">${money(p.costos)}</td></tr>${sub(p.porCosto)}
      <tr class="tot"><td>Utilidad bruta</td><td class="num">${money(p.bruta)}</td></tr>
      <tr><td>Gastos operacionales</td><td class="num">${money(p.gastos)}</td></tr>${sub(p.porGasto)}
      <tr class="tot"><td>Utilidad operacional</td><td class="num">${money(p.operacional)}</td></tr>
      <tr><td>Gastos financieros (incluye 4x1000)</td><td class="num">${money(p.financieros)}</td></tr>
      <tr class="tot"><td>Utilidad antes del pago de pasivos</td><td class="num">${money(p.neta)}</td></tr>
      <tr id="ppRow" style="cursor:pointer"><td>Pago pasivos <span class="link" style="font-size:.8rem">ver detalle</span></td><td class="num" style="color:${pp.total >= 0 ? 'var(--in)' : 'var(--out)'}">${money(pp.total)}</td></tr>
      ${pp.porTarjeta.map((t) => `<tr class="sub"><td>${esc(t.name)}</td><td class="num">${money(t.neto)}</td></tr>`).join('')}
      <tr class="tot"><td>Utilidad del periodo</td><td class="num" style="color:${despues >= 0 ? 'var(--in)' : 'var(--out)'}">${money(despues)}</td></tr></table>
      <div class="verdict ${pp.total >= 0 ? 'good' : 'bad'}" style="margin:14px 0 0">${pp.total >= 0
        ? `Este periodo <b>abonaste ${money(pp.total)}</b> más de lo que usaste en las tarjetas.`
        : `Este periodo <b>usaste ${money(-pp.total)}</b> más en las tarjetas de lo que les pagaste.`}</div></div></section>
    <section class="sec"><div class="sec-h"><h2>¿En qué se fue la plata?</h2></div><div class="panel pad">${donut({ parts, total: parts.reduce((a, x) => a + x.value, 0), label: 'Egresos' })}</div></section>`;
  bindBack();
  $('#ppRow').onclick = () => { informe = 'tc'; render(); window.scrollTo(0, 0); };
}

// --- Tarjetas de crédito: pagos, compras y avances
function renderTarjetas() {
  const { desde, hasta } = S.settings;
  const pp = pagoPasivos(S.movs, cardNames(), desde, hasta);
  const bal = balances(S.movs, cards(), desde, hasta);
  $('#app').innerHTML = back('Tarjetas de crédito', `${fdate(desde, true)} – ${fdate(hasta, true)}`) +
    `<div class="verdict ${pp.total >= 0 ? 'good' : 'bad'}">${pp.total >= 0 ? `Vas bien: <b>abonaste ${money(pp.total)}</b> más de lo que usaste.` : `Ojo: <b>usaste ${money(-pp.total)}</b> más de lo que pagaste a las tarjetas.`}</div>
    ${pagoChart(pp)}
    ${pp.porTarjeta.map((t) => { const b = bal.find((x) => x.name === t.name) || {}; return `<section class="sec"><div class="sec-h"><h2>${esc(t.name)}</h2><span class="pill ${t.neto >= 0 ? 'green' : 'red'}">${t.neto >= 0 ? 'Abono neto' : 'Más uso que pago'} ${money(t.neto)}</span></div>
      <div class="panel pad" style="margin-bottom:8px"><div class="kv">
        <span>Pagos a la tarjeta</span><b class="num" style="color:var(--in)">${money(t.pagos)}</b>
        <span>Compras con la tarjeta</span><b class="num" style="color:var(--out)">${money(t.compras)}</b>
        <span>Avances</span><b class="num" style="color:var(--out)">${money(t.avances)}</b>
        <span>Deuda al ${fdate(hasta)}</span><b class="num">${money(b.deuda)}</b></div></div>
      ${t.movs.length ? `<details class="more"><summary>Ver ${t.movs.length} movimiento${t.movs.length === 1 ? '' : 's'}</summary><div class="panel">${t.movs.sort((a, c) => c.f.localeCompare(a.f)).map(movRow).join('')}</div></details>` : ''}</section>`; }).join('')}`;
  bindBack(); bindCommon();
}
function pagoChart(pp) {
  return `<div class="panel pad" style="margin-bottom:18px">${barChart({ id: 'chTc', labels: pp.porTarjeta.map((t) => t.name.replace('TC ', '')), height: 180,
    series: [{ name: 'Pagos', color: SERIE.ing, values: pp.porTarjeta.map((t) => t.pagos) }, { name: 'Compras y avances', color: SERIE.gas, values: pp.porTarjeta.map((t) => t.compras + t.avances) }] })}</div>`;
}

// --- ¿Cómo voy? (REPORTE MES) y análisis anual (REPORTE ANUAL)
let grafYear = null;
function monthChart(ym) {
  const [a, b] = [ym + '-01', lastOfMonth(ym + '-01')];
  const days = reporteDiario(S.movs, a, b);
  const t = today(), cut = t.startsWith(ym) ? t : b;
  let ci = 0, ce = 0;
  const acI = [], acE = [];
  days.forEach((d) => { ci += d.ing; ce += d.cos + d.gas + d.fin; acI.push(d.f <= cut ? ci : null); acE.push(d.f <= cut ? ce : null); });
  const pm = presupuestoMes(S.movs, S.presupuesto, ym, 0);
  const n = days.length, series = [{ name: 'Ingresos acumulados', color: SERIE.ing, values: acI }, { name: 'Costos, gastos y financieros acumulados', color: SERIE.gas, values: acE }];
  if (pm.gastoProy) series.push({ name: 'Presupuesto de gasto', color: 'var(--ink-3)', dash: true, values: days.map((_, i) => (pm.gastoProy * (i + 1)) / n) });
  return { html: lineChart({ id: 'chMes' + ym, labels: days.map((d) => fdate(d.f)), series }), ci, ce, days };
}
function renderGraficas() {
  const ym = S.settings.hasta.slice(0, 7);
  grafYear = grafYear || +ym.slice(0, 4);
  const mc = monthChart(ym);
  const yr = reporteAnual(S.movs, grafYear, S.activos || []);
  const tot = yr.reduce((a, m) => ({ ing: a.ing + m.ing, cos: a.cos + m.cos, gas: a.gas + m.gas, fin: a.fin + m.fin, util: a.util + m.util }), { ing: 0, cos: 0, gas: 0, fin: 0, util: 0 });
  const years = [...new Set(S.movs.map((m) => +m.f.slice(0, 4)))].sort();
  const d = mc.days;
  $('#app').innerHTML = back('¿Cómo voy?', `Mes de ${MESL[+ym.slice(5) - 1].toLowerCase()} y año ${grafYear}`) +
    `<section class="sec"><div class="sec-h"><h2>Este mes, día a día</h2></div><div class="panel pad">
      <div class="flow" style="margin-bottom:12px"><div style="background:var(--fog)"><div class="k">Ingresos</div><div class="q num" style="color:var(--in)">${money(mc.ci)}</div></div><div style="background:var(--fog)"><div class="k">Costos, gastos y financieros</div><div class="q num" style="color:var(--out)">${money(mc.ce)}</div></div></div>
      ${mc.html}</div></section>
    <section class="sec"><div class="sec-h"><h2>Movimiento diario</h2></div><div class="panel pad">${barChart({ id: 'chDia', labels: d.map((x) => String(+x.f.slice(8))), height: 190,
      series: [{ name: 'Ingreso', color: SERIE.ing, values: d.map((x) => x.ing) }, { name: 'Costo', color: SERIE.cos, values: d.map((x) => x.cos) }, { name: 'Gastos', color: SERIE.gas, values: d.map((x) => x.gas) }] })}</div></section>
    <section class="sec"><div class="sec-h"><h2>Análisis anual</h2>${years.length > 1 ? `<select class="range" id="gy">${years.map((y) => `<option ${y === grafYear ? 'selected' : ''}>${y}</option>`).join('')}</select>` : ''}</div>
      <div class="panel pad">${barChart({ id: 'chAno', labels: MES, height: 230,
        series: [{ name: 'Ingreso', color: SERIE.ing, values: yr.map((m) => m.ing) }, { name: 'Costo', color: SERIE.cos, values: yr.map((m) => m.cos) }, { name: 'Gastos', color: SERIE.gas, values: yr.map((m) => m.gas) }, { name: 'Financieros y 4x1000', color: 'var(--ink-3)', values: yr.map((m) => m.fin) }],
        line: { name: 'Utilidad', color: SERIE.util, values: yr.map((m) => m.util) } })}
      <table class="pl" style="margin-top:12px"><tr><td>Ingresos del año</td><td class="num">${money(tot.ing)}</td></tr><tr><td>Costos</td><td class="num">${money(tot.cos)}</td></tr><tr><td>Gastos</td><td class="num">${money(tot.gas)}</td></tr><tr><td>Gastos financieros y 4x1000</td><td class="num">${money(tot.fin)}</td></tr>
      <tr class="tot"><td>Utilidad del año</td><td class="num" style="color:${tot.util >= 0 ? 'var(--in)' : 'var(--out)'}">${money(tot.util)}</td></tr></table>
      <details class="more" style="margin-top:8px"><summary>Ver tabla por mes</summary><table class="pl">${yr.filter((m) => m.ing || m.cos || m.gas || m.fin).map((m) => `<tr><td>${MESL[m.mes - 1]}</td><td class="num" style="text-align:right">${money(m.util)}</td></tr><tr class="sub"><td>Ingreso ${money(m.ing)} · Costo ${money(m.cos)} · Gastos ${money(m.gas)}</td><td></td></tr>`).join('')}</table></details>
      </div></section>`;
  bindBack();
  const gy = $('#gy'); if (gy) gy.onchange = () => { grafYear = +gy.value; renderGraficas(); };
}

// --- Presupuesto (PRESUPUESTO + BITACORA PRESUP)
let presQ = 2, presYm = null; // 0 = 1ª quincena, 1 = 2ª, 2 = mes
function renderPresupuesto() {
  presYm = presYm || S.settings.hasta.slice(0, 7);
  const p0 = pygS(presYm + '-01', lastOfMonth(presYm + '-01'));
  const pm = presupuestoMes(S.movs, S.presupuesto, presYm, p0.ingresos);
  const qs = pm.qs;
  const val = (r, k) => (presQ === 2 ? r[k + 'Mes'] : r[k][presQ]);
  const totP = presQ === 2 ? pm.gastoProy : pm.q[presQ].proy, totR = presQ === 2 ? pm.gastoReal : pm.q[presQ].real;
  const months = [...new Set([...S.presupuesto.items.map((i) => i.desde.slice(0, 7)), S.settings.hasta.slice(0, 7), presYm])].sort().reverse();
  $('#app').innerHTML = back('Presupuesto', `${MESL[+presYm.slice(5) - 1]} ${presYm.slice(0, 4)}`,
    `<select class="range" id="pym">${months.map((m) => `<option value="${m}" ${m === presYm ? 'selected' : ''}>${MES[+m.slice(5) - 1]} ${m.slice(0, 4)}</option>`).join('')}</select>`) +
    `<section class="sec"><div class="flow">
      <div><div class="k">Saldo proyectado</div><div class="q num">${money(pm.saldoProy)}</div><div class="hint" style="margin:2px 0 0">Ingreso ${money(pm.ingresoProy)} − gasto ${money(pm.gastoProy)}</div></div>
      <div><div class="k">Saldo real</div><div class="q num" style="color:${pm.saldoReal >= 0 ? 'var(--in)' : 'var(--out)'}">${money(pm.saldoReal)}</div><div class="hint" style="margin:2px 0 0">Ingreso ${money(pm.ingresoReal)} − gasto ${money(pm.gastoReal)}</div></div></div>
      <p class="hint">Diferencia real vs proyectado: <b class="num">${money(pm.saldoReal - pm.saldoProy)}</b></p></section>
    <div class="seg" style="margin-bottom:12px">${['1ª quincena', '2ª quincena', 'Mes'].map((l, i) => `<button data-q="${i}" class="${presQ === i ? 'on' : ''}">${l}</button>`).join('')}</div>
    <section class="sec"><div class="sec-h"><h2>Gasto ${presQ === 2 ? 'del mes' : `del ${fdate(qs[presQ][0])} al ${fdate(qs[presQ][1])}`}</h2><b class="num" style="color:${totR > totP ? 'var(--out)' : 'var(--in)'}">${money(totR)} / ${money(totP)}</b></div>
      <div class="panel" id="budList">${pm.rows.map((r) => {
        const pr = val(r, 'proy'), re = val(r, 'real'), d = pr - re, pct = pr ? Math.min(100, (re / pr) * 100) : (re ? 100 : 0);
        return `<button class="bud" data-c="${esc(r.concepto)}"><b>${esc(r.concepto)}</b><span class="r num">${money(re)}</span>
          <small class="${d < 0 ? 'over' : ''}">${d < 0 ? `Te pasaste ${money(-d)}` : `Quedan ${money(d)}`} de ${money(pr)}</small><small style="text-align:right">${pr ? Math.round((re / pr) * 100) + '%' : '—'}</small>
          <div class="meter"><i style="width:${pct}%;background:${d < 0 ? 'var(--out)' : 'var(--cobalt)'}"></i></div></button>`;
      }).join('') || '<div class="empty"><b>Sin presupuesto este mes</b>Copia el del mes anterior o agrega un rubro.</div>'}</div>
      ${pm.rows.length > 1 ? '<p class="hint">Mantén presionado un rubro para moverlo y organizar el presupuesto a tu gusto.</p>' : ''}
      <div class="actions"><button class="btn ghost" id="pcopy">Copiar mes anterior</button><button class="btn soft" id="padd">Agregar rubro</button></div></section>
    <section class="sec"><div class="sec-h"><h2>Proyectado vs real</h2></div><div class="panel pad">${pairBars({ rows: pm.rows.filter((r) => val(r, 'proy') || val(r, 'real')).map((r) => ({ name: r.concepto, p: val(r, 'proy'), r: val(r, 'real') })),
      a: { key: 'p', name: 'Proyectado', color: SERIE.util }, b: { key: 'r', name: 'Real', color: SERIE.gas } })}</div></section>
    <section class="sec"><div class="sec-h"><h2>Ingreso proyectado</h2><button class="link" id="ping">Editar</button></div>
      <div class="panel pad"><div class="kv"><span>Ingreso</span><b class="num">${money(pm.ing.ingreso)}</b><span>Ingreso extra</span><b class="num">${money(pm.ing.extra)}</b>
      <span>Gastos fijos (${Math.round(S.presupuesto.reparto[0] * 100)}%)</span><b class="num">${money(pm.reparto[0])}</b>
      <span>Gastos personales (${Math.round(S.presupuesto.reparto[1] * 100)}%)</span><b class="num">${money(pm.reparto[1])}</b>
      <span>Ahorros (${Math.round(S.presupuesto.reparto[2] * 100)}%)</span><b class="num">${money(pm.reparto[2])}</b></div></div></section>`;
  bindBack();
  $('#pym').onchange = (e) => { presYm = e.target.value; renderPresupuesto(); };
  $$('[data-q]').forEach((b) => (b.onclick = () => { presQ = +b.dataset.q; renderPresupuesto(); }));
  $$('[data-c]').forEach((b) => (b.onclick = () => { if (b.dataset.arrastrado) return delete b.dataset.arrastrado; rubroForm(b.dataset.c, pm); }));
  ordenarArrastrando($("#budList"), '.bud', (orden) => { S.presupuesto.orden = orden; save(); renderPresupuesto(); toast('Orden del presupuesto guardado'); });
  $('#padd').onclick = () => rubroForm('', pm);
  $('#ping').onclick = () => ingresoForm(pm);
  $('#pcopy').onclick = () => {
    const prev = addMonths(presYm + '-01', -1).slice(0, 7);
    const pp = presupuestoMes(S.movs, S.presupuesto, prev, 0);
    if (!pp.rows.some((r) => r.proyMes)) return toast('El mes anterior no tiene presupuesto');
    if (pm.gastoProy && !confirm('Esto reemplaza los valores de este mes por los del mes anterior. ¿Continuar?')) return;
    for (const r of pp.rows) [0, 1].forEach((q) => setPresupuesto(S.presupuesto, presYm, r.concepto, q, r.proy[q]));
    save(); renderPresupuesto(); toast('Presupuesto copiado');
  };
}
// Mantener presionado ~1,5 s un rubro lo vuelve flotante; se arrastra arriba o abajo y al soltar queda en ese lugar.
function ordenarArrastrando(cont, sel, done) {
  if (!cont) return;
  cont.querySelectorAll(sel).forEach((it) => {
    let timer = null, x0 = 0, y0 = 0, drag = false, ph = null, dy = 0, top0 = 0;
    const cancel = () => { clearTimeout(timer); timer = null; };
    it.addEventListener('contextmenu', (e) => e.preventDefault());
    it.addEventListener('pointerdown', (e) => {
      x0 = e.clientX; y0 = e.clientY; it.classList.add('presionando');
      timer = setTimeout(() => {
        timer = null; drag = true; it.classList.remove('presionando');
        try { it.setPointerCapture(e.pointerId); } catch {}
        if (navigator.vibrate) navigator.vibrate(30);
        const r = it.getBoundingClientRect(), rc = cont.getBoundingClientRect();
        ph = document.createElement('div'); ph.className = 'bud-ph'; ph.style.height = r.height + 'px';
        it.after(ph); top0 = r.top - rc.top; dy = 0;
        Object.assign(it.style, { position: 'absolute', left: '0', right: '0', top: top0 + 'px', zIndex: 30 });
        cont.style.position = 'relative'; it.classList.add('flotante');
        document.body.style.overflow = 'hidden';
      }, 1500);
    });
    it.addEventListener('pointermove', (e) => {
      if (timer && (Math.abs(e.clientX - x0) > 8 || Math.abs(e.clientY - y0) > 8)) { cancel(); it.classList.remove('presionando'); }
      if (!drag) return;
      e.preventDefault(); dy = e.clientY - y0; it.style.top = top0 + dy + 'px';
      const mid = it.getBoundingClientRect().top + it.offsetHeight / 2;
      const otros = [...cont.querySelectorAll(sel)].filter((x) => x !== it);
      const antes = otros.find((x) => { const r = x.getBoundingClientRect(); return mid < r.top + r.height / 2; });
      if (antes) { if (ph.nextElementSibling !== antes) antes.before(ph); } else { const ult = otros[otros.length - 1]; if (ult && ult.nextElementSibling !== ph) ult.after(ph); }
    });
    const fin = () => {
      cancel(); it.classList.remove('presionando');
      if (!drag) return; drag = false; document.body.style.overflow = '';
      ph.replaceWith(it); it.removeAttribute('style'); it.classList.remove('flotante'); it.dataset.arrastrado = '1';
      done([...cont.querySelectorAll(sel)].map((x) => x.dataset.c));
    };
    it.addEventListener('pointerup', fin); it.addEventListener('pointercancel', fin);
  });
}
function rubroForm(concepto, pm) {
  const r = pm.rows.find((x) => x.concepto === concepto) || { concepto: '', proy: [0, 0] };
  const sugeridos = [...new Set([...conceptosDe('GASTOS_VARIOS'), ...conceptosDe('SERVICIOS_PUBLICOS'), ...conceptosDe('COSTOS_SERVICIOS')])];
  openSheet(`<h3>${concepto ? esc(concepto) : 'Nuevo rubro'}</h3><p class="sub">Valor presupuestado por quincena para ${MESL[+pm.ym.slice(5) - 1].toLowerCase()}. El gasto real se toma de lo pagado con ese concepto.</p>
    ${concepto ? '' : `<label class="f"><span>Concepto</span><input id="rc" list="drc" placeholder="Igual al concepto de tus movimientos"><datalist id="drc">${sugeridos.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>`}
    <div class="two"><label class="f"><span>1ª quincena (1–15)</span><input id="r1" class="num" inputmode="numeric" value="${r.proy[0] || ''}"></label>
    <label class="f"><span>2ª quincena (16–fin)</span><input id="r2" class="num" inputmode="numeric" value="${r.proy[1] || ''}"></label></div>
    <div class="actions"><button class="btn ghost" id="rx">Cancelar</button><button class="btn" id="rs">Guardar</button></div>`, (el) => {
    $('#rx', el).onclick = closeSheet;
    $('#rs', el).onclick = () => {
      const c = concepto || $('#rc', el).value.trim().toUpperCase();
      if (!c) return toast('Escribe el concepto');
      const n = (id) => +String($(id, el).value).replace(/\D/g, '') || 0;
      setPresupuesto(S.presupuesto, pm.ym, c, 0, n('#r1')); setPresupuesto(S.presupuesto, pm.ym, c, 1, n('#r2'));
      save(); closeSheet(); renderPresupuesto(); toast('Presupuesto guardado');
    };
  });
}
function ingresoForm(pm) {
  const rp = S.presupuesto.reparto;
  openSheet(`<h3>Ingreso proyectado</h3><p class="sub">${MESL[+pm.ym.slice(5) - 1]} ${pm.ym.slice(0, 4)}. Los meses siguientes usan este valor hasta que lo cambies.</p>
    <div class="two"><label class="f"><span>Ingreso</span><input id="ii" class="num" inputmode="numeric" value="${pm.ing.ingreso || ''}"></label><label class="f"><span>Ingreso extra</span><input id="ie" class="num" inputmode="numeric" value="${pm.ing.extra || ''}"></label></div>
    <label class="f"><span>Reparto: fijos / personales / ahorros (%)</span><div class="two" style="grid-template-columns:1fr 1fr 1fr">${rp.map((x, i) => `<input class="num" data-rp="${i}" inputmode="numeric" value="${Math.round(x * 100)}">`).join('')}</div></label>
    <button class="btn block" id="is">Guardar</button>`, (el) => {
    $('#is', el).onclick = () => {
      const n = (id) => +String($(id, el).value).replace(/\D/g, '') || 0;
      const parts = $$('[data-rp]', el).map((x) => +x.value || 0);
      if (parts.reduce((a, b) => a + b, 0) !== 100) return toast('El reparto debe sumar 100%');
      S.presupuesto.ingresos[pm.ym] = { ingreso: n('#ii'), extra: n('#ie') };
      S.presupuesto.reparto = parts.map((x) => x / 100);
      save(); closeSheet(); renderPresupuesto();
    };
  });
}
function renderCartera(which) {
  const c = cartera(S.movs, S.terceros)[which];
  const an = anticipos(S.movs, S.terceros);
  const antList = which === 'cxc' ? an.recibidos : an.entregados;
  const tot = c.reduce((a, b) => a + b.saldo, 0);
  $('#app').innerHTML = back(which === 'cxc' ? 'Cuentas por cobrar' : 'Cuentas por pagar', `Total ${money(tot)}`) +
    `<div class="panel">${c.map((x) => { const ant = antList.find((y) => y.id === x.id); return `<button class="row" data-ter="${esc(x.id)}"><div class="dot ${which === 'cxc' ? 'in' : 'out'}">${esc(initials(x.n))}</div>
      <div class="t"><b>${esc(x.n)}</b><span class="num">Causado ${money(x.causado)} · ${which === 'cxc' ? 'cobrado' : 'pagado'} ${money(x.pagado)}${ant ? ` · anticipo ${money(ant.saldo)}` : ''}</span></div>
      <div class="v num">${money(x.saldo)}</div></button>`; }).join('') || `<div class="empty"><b>Todo al día</b>No hay saldos pendientes.</div>`}</div>`;
  bindBack();
  $$('[data-ter]').forEach((b) => (b.onclick = () => {
    const x = c.find((y) => y.id === b.dataset.ter);
    const last = [...x.movs].filter((m) => m.t === CAUS).sort((a, d) => d.f.localeCompare(a.f))[0] || x.movs[0];
    const ant = antList.find((y) => y.id === x.id);
    const cruce = ant && x.saldo > 0 ? Math.min(ant.saldo, x.saldo) : 0;
    openSheet(`<h3>${esc(x.n)}</h3><p class="sub">Saldo ${which === 'cxc' ? 'por cobrar' : 'por pagar'}: <b class="num">${money(x.saldo)}</b>${ant ? ` · Anticipo disponible: <b class="num">${money(ant.saldo)}</b>` : ''}</p>
      ${cruce ? `<button class="btn soft block" id="cruce" style="margin-bottom:10px">Cruzar con anticipo (${money(cruce)})</button>` : ''}
      <button class="btn block" id="abono" style="margin-bottom:14px">${which === 'cxc' ? 'Registrar cobro' : 'Registrar pago'}</button>
      <div class="panel" style="padding:0">${[...x.movs].sort((a, d) => d.f.localeCompare(a.f)).map(movRow).join('')}</div>`, (el) => {
      $$('[data-mov]', el).forEach((y) => (y.onclick = () => movDetail(y.dataset.mov)));
      $('#abono', el).onclick = () => movForm({ id: uid(), f: today(), d: last.d, e: last.e, t: CART, g: '', h: x.id, i: x.n, m: which === 'cxc' ? 'Cobro' : 'Pago', n: Math.round(x.saldo), o: 0, p: 0, q: 0, r: 0, s: 0 });
      if ($('#cruce', el)) $('#cruce', el).onclick = () => cruceForm(x, last, cruce, which === 'cxc' ? MED_ANT_CLI : MED_ANT_PRO);
    });
  }));
}
// Cruce: aplica el anticipo contra la cuenta por cobrar/pagar. No mueve bancos ni resultados.
function cruceForm(x, last, sugerido, medio) {
  openSheet(`<h3>Cruzar con anticipo</h3><p class="sub">${esc(x.n)} · se descuenta del anticipo y de la ${medio === MED_ANT_CLI ? 'cuenta por cobrar' : 'cuenta por pagar'}. No mueve dinero.</p>
    <div class="two"><label class="f"><span>Valor a cruzar</span><input id="cv" class="num" inputmode="numeric" value="${Math.round(sugerido)}"></label><label class="f"><span>Fecha</span><input type="date" id="cf" value="${today()}"></label></div>
    <button class="btn block" id="cok">Registrar cruce</button>`, (el) => {
    $('#cok', el).onclick = () => {
      const v = +String($('#cv', el).value).replace(/\D/g, '') || 0, f = $('#cf', el).value;
      if (!v) return toast('Escribe el valor');
      if (v > Math.round(sugerido)) return toast(`El máximo para cruzar es ${money(sugerido)}`);
      if (isClosed(f)) return toast('Ese año está cerrado');
      S.movs.push({ id: uid(), f, d: last.d, e: last.e, t: CART, g: medio, h: x.id, i: x.n, m: 'Cruce con anticipo', n: v, o: 0, p: 0, q: 0, r: 0, s: v });
      save(); closeSheet(); render(); toast('Cruce registrado');
    };
  });
}
function renderAnticipos() {
  const an = anticipos(S.movs, S.terceros);
  const list = (arr, cls) => arr.map((x) => `<button class="row" data-ant="${esc(x.id)}"><div class="dot ${cls}">${esc(initials(x.n))}</div><div class="t"><b>${esc(x.n)}</b><span>${x.movs.length} movimiento${x.movs.length === 1 ? '' : 's'}</span></div><div class="v num">${money(x.saldo)}</div></button>`).join('');
  $('#app').innerHTML = back('Anticipos', 'Saldos pendientes de cruzar', '') +
    `<section class="sec"><div class="sec-h"><h2>Recibidos de clientes</h2><b class="num">${money(an.recibidos.reduce((a, x) => a + x.saldo, 0))}</b></div>
      <p class="hint" style="margin:-4px 0 8px">Es un pasivo: les debes el servicio hasta que lo prestes.</p><div class="panel">${list(an.recibidos, 'in') || '<div class="empty">Ningún anticipo pendiente</div>'}</div></section>
     <section class="sec"><div class="sec-h"><h2>Entregados a proveedores</h2><b class="num">${money(an.entregados.reduce((a, x) => a + x.saldo, 0))}</b></div>
      <p class="hint" style="margin:-4px 0 8px">Es un activo: te deben el trabajo hasta que lo recibas.</p><div class="panel">${list(an.entregados, 'mv') || '<div class="empty">Ningún anticipo pendiente</div>'}</div></section>
     <button class="btn block" id="newant">Registrar anticipo</button>`;
  bindBack();
  $('#newant').onclick = () => movForm(null, 'anticipo');
  $$('[data-ant]').forEach((b) => (b.onclick = () => {
    const x = [...an.recibidos, ...an.entregados].find((y) => y.id === b.dataset.ant);
    openSheet(`<h3>${esc(x.n)}</h3><p class="sub">Saldo del anticipo: <b class="num">${money(x.saldo)}</b>. Para cruzarlo, abre su cuenta por ${an.recibidos.includes(x) ? 'cobrar' : 'pagar'} y toca "Cruzar con anticipo".</p><div class="panel" style="padding:0">${x.movs.map(movRow).join('')}</div>`, (el) => $$('[data-mov]', el).forEach((y) => (y.onclick = () => movDetail(y.dataset.mov))));
  }));
}

// ---------- ESTADO DE SITUACIÓN FINANCIERA (NIIF) ----------
function renderBG() {
  const { desde, hasta } = S.settings;
  const prev = addDays(desde, -1);
  const base = { movs: S.movs, accounts: S.accounts, terceros: S.terceros, activos: S.activos, cierres: S.cierres };
  const a = situacion(base, hasta), b = situacion(base, prev);
  const rows = (ra, rb) => ra.filter(([, v], i) => Math.abs(v) > 0.5 || Math.abs(rb[i][1]) > 0.5).map(([k, v]) => { const pv = (rb.find((x) => x[0] === k) || [0, 0])[1]; return `<tr class="sub"><td>${esc(k)}</td><td class="num">${money(v)}</td><td class="num muted">${money(pv)}</td></tr>`; }).join('');
  const sum = (r) => r.reduce((s2, [, v]) => s2 + v, 0);
  const sec = (t, ra, rb) => ra.some(([, v]) => Math.abs(v) > 0.5) || rb.some(([, v]) => Math.abs(v) > 0.5) ? `<tr><td>${t}</td><td class="num">${money(sum(ra))}</td><td class="num muted">${money(sum(rb))}</td></tr>${rows(ra, rb)}` : '';
  const ok = Math.abs(a.A - a.P - a.patrimonio) < 1;
  $('#app').innerHTML = back('Situación financiera', `Al ${fdate(hasta, true)} · NIIF para Pymes`) +
    `<section class="sec"><div class="eq">
      <div><span>Activos</span><b class="num">${money(a.A)}</b></div><i>=</i>
      <div><span>Pasivos</span><b class="num">${money(a.P)}</b></div><i>+</i>
      <div><span>Patrimonio</span><b class="num" style="color:${a.patrimonio >= 0 ? 'var(--in)' : 'var(--out)'}">${money(a.patrimonio)}</b></div></div>
      <p class="hint">${ok ? 'La ecuación cuadra.' : 'Revisa: la ecuación no cuadra.'} La columna gris es el corte al ${fdate(prev, true)}.</p></section>
    <section class="sec"><div class="panel pad"><table class="pl bg">
      <tr><td></td><td class="num hd">${fdate(hasta)}</td><td class="num hd muted">${fdate(prev)}</td></tr>
      ${sec('Activo corriente', a.activo.corriente, b.activo.corriente)}
      ${sec('Activo no corriente', a.activo.noCorriente, b.activo.noCorriente)}
      <tr class="tot"><td>Total activos</td><td class="num">${money(a.A)}</td><td class="num muted">${money(b.A)}</td></tr>
      ${sec('Pasivo corriente', a.pasivo.corriente, b.pasivo.corriente)}
      <tr class="tot"><td>Total pasivos</td><td class="num">${money(a.P)}</td><td class="num muted">${money(b.P)}</td></tr>
      ${a.patrimonioDet.map(([k, v], i) => `<tr class="sub"><td>${esc(k)}</td><td class="num">${money(v)}</td><td class="num muted">${money(b.patrimonioDet[i][1])}</td></tr>`).join('')}
      <tr class="tot"><td>Total patrimonio</td><td class="num">${money(a.patrimonio)}</td><td class="num muted">${money(b.patrimonio)}</td></tr>
      <tr class="tot"><td>Pasivo + patrimonio</td><td class="num">${money(a.P + a.patrimonio)}</td><td class="num muted">${money(b.P + b.patrimonio)}</td></tr>
    </table></div></section>
    ${a.ppe.length ? `<section class="sec"><div class="sec-h"><h2>Propiedad, planta y equipo</h2><button class="link" data-inf-go="par_activos">Administrar</button></div><div class="panel pad"><table class="pl">${a.ppe.map((x) => `<tr><td>${esc(x.nombre)}</td><td class="num">${money(x.costo - x.dep)}</td></tr><tr class="sub"><td>Costo ${money(x.costo)} · ${x.pendiente ? '<b style="color:var(--out)">sin vida útil: completa la ficha</b>' : 'depreciación ' + money(x.dep)}</td><td></td></tr>`).join('')}</table></div></section>` : ''}
    <p class="hint">"Patrimonio inicial y otros ajustes" es la diferencia entre lo que tienes y lo que debes que no viene de los resultados registrados en la app (saldos iniciales y años sin cerrar).</p>`;
  bindBack();
  $$('[data-inf-go]').forEach((x) => (x.onclick = () => { informe = x.dataset.infGo; render(); }));
}

// ---------- P&G COMPARATIVO POR AÑO ----------
let cmpYears = null, cmpMisma = false;
function renderPyGComp() {
  const years = [...new Set(S.movs.map((m) => +m.f.slice(0, 4)))].sort();
  cmpYears = cmpYears || years.slice(-3);
  const md = S.settings.hasta.slice(5);
  const data = pygComparativo(S.movs, cmpYears, cards(true).map((c) => c.name), S.activos, cmpMisma ? md : null);
  const keys = [['ingresos', 'Ingresos brutos'], ['costos', 'Costos'], ['bruta', 'Utilidad bruta', 1], ['gastos', 'Gastos operacionales'], ['operacional', 'Utilidad operacional', 1], ['financieros', 'Gastos financieros'], ['neta', 'Utilidad antes de pasivos', 1], ['pagoPas', 'Pago pasivos'], ['despues', 'Utilidad del periodo', 1]];
  const varp = (a, b) => (b ? `${a >= b ? '+' : ''}${Math.round(((a - b) / Math.abs(b)) * 100)}%` : '—');
  const last = data.length - 1;
  const conceptos = [...new Set(data.flatMap((d) => Object.keys(d.porGasto)))].sort((x, y) => (data[last].porGasto[y] || 0) - (data[last].porGasto[x] || 0));
  $('#app').innerHTML = back('P&G comparativo', cmpMisma ? `Del 1 ene al ${fdate('2000-' + md)} de cada año` : 'Años completos', '') +
    `<div class="chips" style="margin-bottom:10px">${years.map((y) => `<button class="chip ${cmpYears.includes(y) ? 'on' : ''}" data-y="${y}">${y}</button>`).join('')}</div>
    <div class="seg" style="margin-bottom:14px"><button data-m="0" class="${!cmpMisma ? 'on' : ''}">Año completo</button><button data-m="1" class="${cmpMisma ? 'on' : ''}">Hasta el ${fdate('2000-' + md)}</button></div>
    ${years.length < 2 ? '<p class="hint">Por ahora solo hay datos de un año. Cuando registres el siguiente, aparecerán las columnas para comparar.</p>' : ''}
    <section class="sec"><div class="panel pad" style="overflow-x:auto"><table class="pl cmp">
      <tr><td></td>${data.map((d) => `<td class="num hd">${d.y}</td>`).join('')}${data.length > 1 ? '<td class="num hd">Var.</td>' : ''}</tr>
      ${keys.map(([k, l, tot]) => `<tr class="${tot ? 'tot' : ''}"><td>${l}</td>${data.map((d) => `<td class="num">${money(d[k])}</td>`).join('')}${data.length > 1 ? `<td class="num muted">${varp(data[last][k], data[last - 1][k])}</td>` : ''}</tr>`).join('')}
    </table></div></section>
    <section class="sec"><div class="sec-h"><h2>Gastos por concepto</h2></div><div class="panel pad" style="overflow-x:auto"><table class="pl cmp">
      ${conceptos.map((c) => `<tr class="sub"><td>${esc(c)}</td>${data.map((d) => `<td class="num">${money(d.porGasto[c] || 0)}</td>`).join('')}${data.length > 1 ? `<td class="num muted">${varp(data[last].porGasto[c] || 0, data[last - 1].porGasto[c] || 0)}</td>` : ''}</tr>`).join('')}
    </table></div></section>
    ${data.length > 1 ? `<section class="sec"><div class="panel pad">${barChart({ id: 'chCmp', labels: data.map((d) => String(d.y)), height: 200, series: [{ name: 'Ingreso', color: SERIE.ing, values: data.map((d) => d.ingresos) }, { name: 'Costo', color: SERIE.cos, values: data.map((d) => d.costos) }, { name: 'Gastos', color: SERIE.gas, values: data.map((d) => d.gastos + d.financieros) }], line: { name: 'Utilidad', color: SERIE.util, values: data.map((d) => d.neta) } })}</div></section>` : ''}`;
  bindBack();
  $$('[data-y]').forEach((b) => (b.onclick = () => { const y = +b.dataset.y; cmpYears = cmpYears.includes(y) ? cmpYears.filter((x) => x !== y) : [...cmpYears, y].sort(); if (!cmpYears.length) cmpYears = [y]; renderPyGComp(); }));
  $$('[data-m]').forEach((b) => (b.onclick = () => { cmpMisma = b.dataset.m === '1'; renderPyGComp(); }));
}

// ---------- PARÁMETROS: GRUPOS Y CONCEPTOS ----------
const usoConcepto = (d, e) => S.movs.filter((m) => m.d === d && m.e === e).length;
const usoGrupo = (d) => S.movs.filter((m) => m.d === d).length;
function renderParGrupos() {
  $('#app').innerHTML = back('Grupos y conceptos', 'Toca un grupo para editarlo', '<button class="btn sm" id="gadd">Nuevo grupo</button>') +
    S.params.grupos.map((g) => `<section class="sec"><button class="row" data-g="${esc(g.id)}" style="padding:4px 0"><div class="t"><b style="font:650 1.05rem var(--display)">${esc(g.id)}</b><span>${CLASES[g.clase] || g.clase} · ${g.conceptos.filter((c) => c.activo !== false).length} conceptos${g.activo === false ? ' · inactivo' : ''}</span></div><span class="link">Editar</span></button>
      <div class="chips">${g.conceptos.map((c) => `<span class="pill${c.activo === false ? '' : ' green'}" style="${c.activo === false ? 'text-decoration:line-through' : ''}">${esc(c.n)}</span>`).join('')}</div></section>`).join('');
  $('#bk').onclick = () => { informe = 'ajustes'; render(); };
  $('#gadd').onclick = () => grupoForm(null);
  $$('[data-g]').forEach((b) => (b.onclick = () => grupoForm(S.params.grupos.find((g) => g.id === b.dataset.g))));
}
function renameEverywhere({ d, e, newD, newE }) {
  for (const m of S.movs) if (m.d === d && (e == null || m.e === e)) { if (newD) m.d = newD; if (newE != null) m.e = newE; }
  for (const p of S.programados) if (p.d === d && (e == null || p.e === e)) { if (newD) p.d = newD; if (newE != null) p.e = newE; }
  if (e != null && newE != null) for (const i of S.presupuesto.items) if (i.concepto === e) i.concepto = newE;
}
function grupoForm(g0) {
  const g = g0 ? JSON.parse(JSON.stringify(g0)) : { id: '', clase: 'gasto', activo: true, conceptos: [] };
  const draw = () => openSheet(`<h3>${g0 ? 'Editar grupo' : 'Nuevo grupo'}</h3><p class="sub">${g0 ? `${usoGrupo(g0.id)} movimientos usan este grupo.` : 'La clase decide en qué estado financiero aparece.'}</p>
    <label class="f"><span>Nombre del grupo</span><input id="gn" value="${esc(g.id)}" placeholder="Ej. SERVICIOS_GENERALES"></label>
    <label class="f"><span>Clase NIIF</span><select id="gc">${Object.entries(CLASES).map(([k, l]) => `<option value="${k}" ${g.clase === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f"><span>Conceptos</span></label>
    <div class="panel" style="padding:0 12px;margin-bottom:10px;background:var(--fog)">${g.conceptos.map((c, i) => `<div class="row"><div class="t"><b style="${c.activo === false ? 'text-decoration:line-through;opacity:.6' : ''}">${esc(c.n)}</b><span>${g0 ? usoConcepto(g0.id, c.n) + ' movimientos' : 'nuevo'}${c.sistema ? ' · del sistema' : ''}</span></div>${c.sistema ? '' : `<button class="btn sm ghost" data-ce="${i}">Editar</button>`}</div>`).join('') || '<div class="empty">Sin conceptos</div>'}</div>
    <div class="two" style="grid-template-columns:1fr auto"><input class="search" id="cn" placeholder="Nuevo concepto" style="margin:0"><button class="btn sm soft" id="cadd">Agregar</button></div>
    ${g0 ? `<label class="f" style="display:flex;gap:10px;align-items:center;margin-top:12px"><input type="checkbox" id="ga" ${g.activo !== false ? 'checked' : ''} style="width:auto"><span style="margin:0">Grupo activo (se ofrece en los formularios)</span></label>` : ''}
    <div class="actions">${g0 && !usoGrupo(g0.id) ? '<button class="btn danger" id="gdel">Eliminar</button>' : '<button class="btn ghost" id="gx">Cancelar</button>'}<button class="btn" id="gs">Guardar</button></div>`, (el) => {
    const keep = () => { g.id = $('#gn', el).value.trim().toUpperCase().replace(/\s+/g, '_'); g.clase = $('#gc', el).value; if ($('#ga', el)) g.activo = $('#ga', el).checked; };
    $('#cadd', el).onclick = () => { keep(); const n = $('#cn', el).value.trim().toUpperCase(); if (!n) return; if (g.conceptos.some((c) => c.n === n)) return toast('Ese concepto ya existe en el grupo'); g.conceptos.push({ n, activo: true }); draw(); };
    $$('[data-ce]', el).forEach((b) => (b.onclick = () => { keep(); conceptoForm(g, +b.dataset.ce, g0, draw); }));
    if ($('#gx', el)) $('#gx', el).onclick = () => { informe = 'par_grupos'; closeSheet(); };
    if ($('#gdel', el)) $('#gdel', el).onclick = () => { if (!confirm(`¿Eliminar el grupo ${g0.id}?`)) return; S.params.grupos = S.params.grupos.filter((x) => x !== g0); save(); setParams(S.params); closeSheet(); render(); };
    $('#gs', el).onclick = () => {
      keep();
      if (!g.id) return toast('Escribe el nombre del grupo');
      if (S.params.grupos.some((x) => x.id === g.id && x !== g0)) return toast('Ya existe un grupo con ese nombre');
      if (g0 && g0.id !== g.id) renameEverywhere({ d: g0.id, newD: g.id });
      for (const c of g.conceptos) if (c._from && c._from !== c.n) renameEverywhere({ d: g.id, e: c._from, newE: c.n });
      for (const c of g.conceptos) if (c._moveTo) { renameEverywhere({ d: g.id, e: c.n, newD: c._moveTo }); const dest = S.params.grupos.find((x) => x.id === c._moveTo); if (!dest.conceptos.some((y) => y.n === c.n)) dest.conceptos.push({ n: c.n, activo: true }); }
      g.conceptos = g.conceptos.filter((c) => !c._moveTo && !c._del).map(({ _from, ...c }) => c);
      if (g0) Object.assign(g0, g); else S.params.grupos.push(g);
      save(); setParams(S.params); closeSheet(); render(); toast('Grupo guardado');
    };
  });
  draw();
}
function conceptoForm(g, i, g0, back2) {
  const c = g.conceptos[i], uso = g0 ? usoConcepto(g0.id, c._from || c.n) : 0;
  openSheet(`<h3>${esc(c.n)}</h3><p class="sub">${uso} movimientos lo usan. Si lo renombras o lo mueves, el cambio se aplica a todos al guardar el grupo.</p>
    <label class="f"><span>Nombre</span><input id="xn" value="${esc(c.n)}"></label>
    <label class="f"><span>Mover al grupo</span><select id="xg"><option value="">(se queda en ${esc(g.id)})</option>${S.params.grupos.filter((x) => x.id !== g.id).map((x) => `<option ${c._moveTo === x.id ? 'selected' : ''}>${x.id}</option>`).join('')}</select></label>
    <label class="f" style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="xa" ${c.activo !== false ? 'checked' : ''} style="width:auto"><span style="margin:0">Activo (se ofrece en los formularios)</span></label>
    <div class="actions">${uso ? '' : '<button class="btn danger" id="xd">Quitar</button>'}<button class="btn" id="xs">Listo</button></div>`, (el) => {
    $('#xs', el).onclick = () => { const n = $('#xn', el).value.trim().toUpperCase(); if (!n) return toast('Escribe el nombre'); if (n !== c.n) { c._from = c._from || c.n; c.n = n; } c._moveTo = $('#xg', el).value || undefined; c.activo = $('#xa', el).checked; back2(); };
    if ($('#xd', el)) $('#xd', el).onclick = () => { c._del = true; g.conceptos.splice(i, 1); back2(); };
  });
}

// ---------- PARÁMETROS: MEDIOS DE PAGO ----------
const COLORES = ['#22c55e', '#a855f7', '#facc15', '#3b82f6', '#ef4444', '#14b8a6', '#f59e0b', '#2563eb', '#0ea5e9', '#ec4899', '#64748b'];
const TIPOS_M = [['efectivo', 'Efectivo'], ['banco', 'Banco'], ['billetera', 'Billetera digital'], ['tc', 'Tarjeta de crédito']];
const usoMedio = (n) => S.movs.filter((m) => m.g === n || m.e === n || m.e === 'CUOTA ' + n || m.e === 'AVANCE ' + n).length;
function renderParMedios() {
  $('#app').innerHTML = back('Medios de pago', `${S.accounts.length} registrados`, '<button class="btn sm" id="madd">Nuevo</button>') +
    `<div class="panel">${S.accounts.map((a) => `<button class="row" data-m="${esc(a.name)}"><div class="dot" style="background:${a.color};color:#fff">${esc(initials(a.name.replace(/^(TC|Cta Aho) /, '')))}</div>
      <div class="t"><b>${esc(a.name)}</b><span>${a.type === 'anticipo' ? 'Cruce de anticipos · del sistema' : a.type === 'tc' ? `Tarjeta · cupo ${money(a.cupo)} · corte ${a.corte} · pago ${a.pago}` : (TIPOS_M.find(([k]) => k === (a.sub || 'banco')) || [, 'Banco'])[1]}${a.activo === false ? ' · inactivo' : ''}</span></div></button>`).join('')}</div>`;
  $('#bk').onclick = () => { informe = 'ajustes'; render(); };
  $('#madd').onclick = () => medioForm(null);
  $$('[data-m]').forEach((b) => (b.onclick = () => { const a = S.accounts.find((x) => x.name === b.dataset.m); if (a.type !== 'anticipo') medioForm(a); }));
}
function medioForm(a0) {
  const a = a0 ? { ...a0, sub: a0.sub || (a0.type === 'tc' ? 'tc' : a0.name === 'EFECTIVO' ? 'efectivo' : 'banco') } : { name: '', type: 'bank', sub: 'banco', num: '', color: COLORES[0], activo: true, cupo: 0, corte: 1, pago: 15, usar: '' };
  const uso = a0 ? usoMedio(a0.name) : 0;
  // Saldo inicial: al crear o al editar. La fecha por defecto es hoy, o el final del periodo que estás viendo si ya pasó,
  // para que la tarjeta muestre el saldo de una vez.
  const si0 = a0 ? saldosIni(a0.name) : [];
  const fDef = today() > S.settings.hasta ? S.settings.hasta : today();
  const ini = { v: si0.length ? si0.reduce((x, m) => x + (+m.s || 0), 0) : '', f: si0.length ? si0[0].f : fDef };
  const otros = uso - si0.length; // movimientos distintos al saldo inicial
  const draw = () => openSheet(`<h3>${a0 ? 'Editar medio de pago' : 'Nuevo medio de pago'}</h3><p class="sub">${a0 ? `${uso} movimientos lo usan. Si cambias el nombre se actualizan todos.` : 'Aparecerá en los formularios y en tus saldos.'}</p>
    <label class="f"><span>Tipo</span><div class="seg" id="mt">${TIPOS_M.map(([k, l]) => `<button data-v="${k}" class="${a.sub === k ? 'on' : ''}" ${a0 && uso && (k === 'tc') !== (a.sub === 'tc') ? 'disabled' : ''}>${l}</button>`).join('')}</div></label>
    <label class="f"><span>Nombre</span><input id="mn" value="${esc(a.name)}" placeholder="${a.sub === 'tc' ? 'TC BANCO *1234' : 'Cta Aho BANCO *1234'}"></label>
    <label class="f"><span>Número (opcional)</span><input id="mnum" value="${esc(a.num || '')}"></label>
    <label class="f"><span>Últimos 4 dígitos (para reconocer los avisos del banco)</span><div class="two" style="grid-template-columns:1fr auto"><input id="ml4" class="num" inputmode="numeric" maxlength="4" value="${esc(a.last4 || '')}" placeholder="${esc((a.name.match(/\*(\d{4})/) || [])[1] || '1234')}"><button type="button" class="btn sm soft" id="mnfc">Leer con NFC</button></div>${a.brand ? `<div class="hint">${esc(a.brand)} vinculada por NFC</div>` : ''}</label>
    ${NATIVE ? `<label class="f"><span>App para pagar</span><button type="button" class="tpick" id="mapp">${a.app ? `<b>${esc(a.appN || a.app)}</b>` : '<span>Elegir app del banco</span>'}<span>›</span></button></label>` : ''}
    ${a.sub === 'tc' ? `<div class="two"><label class="f"><span>Cupo</span><input id="mcupo" class="num" inputmode="numeric" value="${a.cupo || ''}"></label><label class="f"><span>Usar</span><input id="musar" value="${esc(a.usar || '')}" placeholder="Del 1 al 14"></label></div>
      <div class="two"><label class="f"><span>Día de corte</span><input id="mcorte" class="num" inputmode="numeric" value="${a.corte || ''}"></label><label class="f"><span>Día de pago</span><input id="mpago" class="num" inputmode="numeric" value="${a.pago || ''}"></label></div>` : ''}
    ${a.sub !== 'efectivo' && a.sub !== 'anticipo' ? `<label class="f"><span>Diseño de la tarjeta</span><div class="skins">${SKINS.map(([k, l]) => `<button type="button" class="sk${(a.skin || '') === k ? ' on' : ''}" data-sk="${k}"><span class="wcard mini${k ? ' skin skin-' + k : ''}${SKIN_OSCURO.has(k) ? ' dark' : ''}" style="--c:${a.color}">${k ? (SKIN_ARTE[k] || '') + '<i class="emv"></i>' : ''}</span><small>${l}</small></button>`).join('')}</div></label>
    <label class="f"><span>Franquicia</span><div class="seg" id="mbr">${['', 'Visa', 'Mastercard', 'Amex'].map((v) => `<button type="button" data-br="${v}" class="${(a.brand || '') === v ? 'on' : ''}">${v || 'Ninguna'}</button>`).join('')}</div></label>` : ''}
    ${a.sub !== 'tc' && a.sub !== 'efectivo' && a.sub !== 'anticipo' ? gmfSelector(gmfTipoDe(a), 'mgmf') : ''}
    <label class="f"><span>${a.skin ? 'Color en listas' : 'Color'}</span><div class="chips">${COLORES.map((c) => `<button class="chip" data-c="${c}" style="background:${c};width:34px;height:34px;padding:0;${a.color === c ? 'outline:3px solid var(--ink);outline-offset:2px' : ''}" aria-label="Color ${c}"></button>`).join('')}</div></label>
    ${!a0 || si0.length <= 1 ? `<div class="two"><label class="f"><span>${a.sub === 'tc' ? 'Cupo disponible inicial' : 'Saldo inicial'}${a0 ? '' : ' (opcional)'}</span><input id="msi" class="num" inputmode="numeric" value="${ini.v === '' ? '' : ini.v}" placeholder="${a.sub === 'tc' ? 'Disponible' : 'Saldo'}"></label><label class="f"><span>Saldo a la fecha</span><input id="msif" type="date" value="${ini.f}"></label></div>
    ${a.sub === 'tc' ? '<div class="hint" style="margin-top:-6px">En tarjetas se escribe lo disponible: la deuda es el cupo menos lo disponible.</div>' : ''}` : `<div class="hint">Este medio tiene ${si0.length} saldos iniciales; ajústalos desde sus movimientos.</div>`}
    ${a0 ? `<label class="f" style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="ma" ${a.activo !== false ? 'checked' : ''} style="width:auto"><span style="margin:0">Activo (se ofrece en los formularios)</span></label>` : ''}
    ${a0 ? `<div class="hint" style="margin:4px 0 10px">${otros > 0 ? `No se puede eliminar: tiene ${otros} movimiento${otros === 1 ? '' : 's'} además del saldo inicial. Para que no aparezca en el inicio ni en los formularios, desmarca <b>Activo</b>.` : 'Puedes eliminarlo: solo tiene su saldo inicial.'}</div>` : ''}
    <div class="actions">${a0 && otros <= 0 ? '<button class="btn danger" id="mdel">Eliminar</button>' : '<button class="btn ghost" id="mx">Cancelar</button>'}<button class="btn" id="ms">Guardar</button></div>`, (el) => {
    const keep = () => {
      a.name = $('#mn', el).value.trim(); a.num = $('#mnum', el).value.trim(); a.last4 = $('#ml4', el).value.replace(/\D/g, '').slice(0, 4);
      const n = (id) => ($(id, el) ? +String($(id, el).value).replace(/\D/g, '') || 0 : 0);
      if (a.sub === 'tc') { a.cupo = n('#mcupo'); a.corte = n('#mcorte'); a.pago = n('#mpago'); a.usar = $('#musar', el).value.trim(); }
      if ($('#ma', el)) a.activo = $('#ma', el).checked;
      // el saldo se guarda aparte para que no se borre al cambiar tipo, color o diseño
      if ($('#msi', el)) { const v = String($('#msi', el).value).trim(); ini.v = v === '' ? '' : +v.replace(/[^\d]/g, '') || 0; ini.f = $('#msif', el).value || ini.f; }
    };
    $$('#mt [data-v]', el).forEach((b) => (b.onclick = () => { keep(); a.sub = b.dataset.v; a.type = a.sub === 'tc' ? 'tc' : 'bank'; draw(); }));
    $$('[data-c]', el).forEach((b) => (b.onclick = () => { keep(); a.color = b.dataset.c; draw(); }));
    $$('[data-sk]', el).forEach((b) => (b.onclick = () => { keep(); a.skin = b.dataset.sk; const k = SKINS.find((x) => x[0] === a.skin); if (k && k[2]) a.color = k[2]; draw(); }));
    $$('[data-br]', el).forEach((b) => (b.onclick = () => { keep(); a.brand = b.dataset.br; draw(); }));
    $$('#mgmf [data-gmf]', el).forEach((b) => (b.onclick = () => { keep(); a.gmfTipo = b.dataset.gmf; delete a.gmf; draw(); }));
    $('#mnfc', el).onclick = () => { keep(); leerNfc((r) => { a.last4 = r.last4; a.brand = r.brand; toast(`${r.brand} terminada en ${r.last4}`); draw(); }); };
    if ($('#mapp', el)) $('#mapp', el).onclick = () => { keep(); elegirAppBanco(a, () => draw()); };
    if ($('#mx', el)) $('#mx', el).onclick = closeSheet;
    if ($('#mdel', el)) $('#mdel', el).onclick = () => {
      if (usoMedio(a0.name) - saldosIni(a0.name).length > 0) return toast('Tiene movimientos: desmárcalo como Activo');
      if (!confirm(`¿Eliminar ${a0.name}${si0.length ? ' y su saldo inicial' : ''}? Desaparece del inicio, de los formularios y de los saldos.`)) return;
      const o = a0.name, ids = new Set(saldosIni(o).map((m) => m.id));
      S.movs = S.movs.filter((m) => !ids.has(m.id));
      S.accounts = S.accounts.filter((x) => x !== a0);
      // quita sus conceptos automáticos y las referencias que lo usaban
      for (const g of S.params.grupos) g.conceptos = g.conceptos.filter((c) => !(c.n === o || c.n === 'CUOTA ' + o || c.n === 'AVANCE ' + o) || S.movs.some((m) => m.e === c.n));
      for (const p of S.programados || []) if (p.medio === o) p.medio = '';
      for (const f of S.activos || []) if (f.medio === o) f.medio = '';
      save(); setParams(S.params); closeSheet(); render(); toast(`${o} eliminado`);
    };
    $('#ms', el).onclick = () => {
      keep();
      if (!a.name) return toast('Escribe el nombre');
      if (S.accounts.some((x) => x.name.toUpperCase() === a.name.toUpperCase() && x !== a0)) return toast('Ya existe un medio con ese nombre');
      if (a.sub === 'tc' && !a.cupo) return toast('Escribe el cupo de la tarjeta');
      const si = ini.v === '' ? null : ini.v;
      if (si && isClosed(ini.f || fDef)) return toast(`El año ${(ini.f || fDef).slice(0, 4)} está cerrado. Elige otra fecha para el saldo.`);
      if (a0 && a0.name !== a.name) {
        const o = a0.name, n2 = a.name;
        for (const m of S.movs) { if (m.g === o) m.g = n2; if (m.e === o) m.e = n2; if (m.e === 'CUOTA ' + o) m.e = 'CUOTA ' + n2; if (m.e === 'AVANCE ' + o) m.e = 'AVANCE ' + n2; }
        for (const p of S.programados) if (p.medio === o) p.medio = n2;
        for (const d of S.detectados || []) if (d.p) { if (d.p.cuenta === o) d.p.cuenta = n2; if (d.p.tarjeta === o) d.p.tarjeta = n2; }
        for (const f of S.activos || []) if (f.medio === o) f.medio = n2;
        for (const g of S.params.grupos) for (const c of g.conceptos) { if (c.n === o) c.n = n2; if (c.n === 'CUOTA ' + o) c.n = 'CUOTA ' + n2; if (c.n === 'AVANCE ' + o) c.n = 'AVANCE ' + n2; }
      }
      if (a0) Object.assign(a0, a); else S.accounts.push(a);
      const addC = (gid, n) => { const g = S.params.grupos.find((x) => x.id === gid); if (g && !g.conceptos.some((c) => c.n === n)) g.conceptos.push({ n, activo: true }); };
      if (a.type === 'tc') { addC('PASIVOS', 'CUOTA ' + a.name); addC('PASIVOS', 'AVANCE ' + a.name); } else { addC('TRASLADO_DE_FONDOS', a.name); addC('PRESTAMOS', a.name); }
      // saldo inicial: se crea, se actualiza o se quita (si se deja vacío o en cero)
      const f = ini.f || fDef;
      const prev = saldosIni(a.name);
      if (prev.length === 1) { if (si) Object.assign(prev[0], { f, n: si, s: si, m: 'Saldo inicial ' + a.name }); else S.movs = S.movs.filter((m) => m !== prev[0]); }
      else if (!prev.length && si) S.movs.push({ id: uid(), f, d: 'TRASLADO_DE_FONDOS', e: 'SALDOS_INICIALES', t: PD, g: a.name, h: '', i: '', m: 'Saldo inicial ' + a.name, n: si, o: 0, p: 0, q: 0, r: 0, s: si });
      save(); setParams(S.params); afterDataChange(); closeSheet(); render();
      toast(si && f < S.settings.desde ? 'Medio guardado. Su saldo inicial es anterior al periodo y ya está incluido' : 'Medio de pago guardado');
    };
  });
  draw();
}


// ---------- COMPRA DE ACTIVOS EN UN SOLO PASO ----------
// El movimiento de compra (grupo de clase Activo) es el activo; para propiedad, planta y equipo
// se crea además la ficha con vida útil y valor residual, enlazada al movimiento.
const VIDA = { 'EQUIPO CELULAR': 3, MOTOCICLETA: 5 };
function compraActivoForm(pre = {}) {
  const gruposActivo = S.params.grupos.filter((g) => g.clase === 'activo' && g.activo !== false);
  const c = { d: PPE_GRUPO, e: conceptosDe(PPE_GRUPO)[0] || 'EQUIPO CELULAR', nombre: '', valor: 0, fecha: today(), pago: 'contado', medio: '', h: '', i: '', cuota: 0, medioCuota: '', anios: 3, residual: 0, desc: '' };
  c.anios = VIDA[c.e] || 5;
  if (pre.valor) c.valor = pre.valor; if (pre.fecha) c.fecha = pre.fecha; if (pre.medio) c.medio = pre.medio; if (pre.desc) c.desc = pre.desc;
  const n = (v) => +String(v || '').replace(/\D/g, '') || 0;
  const html = () => {
    const ppe = c.d === PPE_GRUPO, meses = Math.max(1, Math.round(c.anios * 12));
    const depMes = c.valor > c.residual ? (c.valor - c.residual) / meses : 0;
    const medios = [...banks(), ...cards()];
    return `<h3>Nuevo activo</h3><p class="sub">Compras que quedan en tu balance como activo, no como gasto.</p>
    <div class="chips" style="margin-bottom:16px">${Object.entries(PLANTILLAS).map(([k, v]) => `<button type="button" class="chip ${k === 'activo' ? 'on' : ''}" data-pl="${k}">${v.label}</button>`).join('')}</div>
    <label class="f"><span>Grupo (clase Activo)</span><div class="chips">${gruposActivo.map((g) => `<button type="button" class="chip ${c.d === g.id ? 'on' : ''}" data-gr="${esc(g.id)}">${esc(g.id === PPE_GRUPO ? 'Propiedad, planta y equipo' : g.id === 'PRESTAMOS' ? 'Préstamo a un tercero' : g.id)}</button>`).join('')}<button type="button" class="chip" data-gr="__ant">Anticipo a proveedor</button></div></label>
    <label class="f"><span>${ppe ? 'Tipo de activo' : 'Concepto'}</span><div class="chips">${conceptosDe(c.d).map((x) => `<button type="button" class="chip ${c.e === x ? 'on' : ''}" data-ce="${esc(x)}">${esc(x)}</button>`).join('') || '<span class="hint">Este grupo no tiene conceptos. Agrégalos en Ajustes → Parámetros.</span>'}</div></label>
    ${ppe ? `<label class="f"><span>Nombre del activo</span><input id="cn" value="${esc(c.nombre)}" placeholder="${c.e === 'MOTOCICLETA' ? 'Ej. Moto Yamaha FZ' : 'Ej. iPhone 15'}"></label>` : ''}
    <label class="f"><span>${ppe ? 'Costo total del activo' : 'Valor'}</span><input id="cv" class="money num" inputmode="numeric" value="${c.valor || ''}" placeholder="$0"></label>
    <label class="f"><span>Fecha de compra</span><input type="date" id="cf" value="${c.fecha}"></label>
    <label class="f"><span>¿Cómo lo pagaste?</span><div class="seg" id="cp">
      <button type="button" data-p="contado" class="${c.pago === 'contado' ? 'on' : ''}">De contado</button>
      <button type="button" data-p="credito" class="${c.pago === 'credito' ? 'on' : ''}">A crédito o cuotas</button>
      ${ppe ? `<button type="button" data-p="propio" class="${c.pago === 'propio' ? 'on' : ''}">Ya era mío</button>` : ''}</div>
      <div class="hint">${c.pago === 'contado' ? 'Sale hoy de la cuenta o tarjeta que elijas.' : c.pago === 'credito' ? 'Queda la deuda en cuentas por pagar con el vendedor o financiador. Las cuotas las pagas desde ahí.' : 'Lo tenías antes de usar la app: entra al balance a su valor de hoy sin mover dinero.'}</div></label>
    ${c.pago === 'contado' ? `<label class="f"><span>Pagado con</span><div class="chips">${medios.map((a) => `<button type="button" class="chip ${c.medio === a.name ? 'on' : ''}" data-md="${esc(a.name)}">${esc(a.name)}</button>`).join('')}</div></label>` : ''}
    ${c.pago !== 'propio' ? `<label class="f"><span>${c.pago === 'credito' ? 'Vendedor o financiador' : 'Vendedor (opcional)'}</span><button type="button" class="tpick" id="ct">${c.i ? `<b>${esc(c.i)}</b>` : '<span>Elegir del maestro</span>'}<span>›</span></button></label>` : ''}
    ${c.pago === 'credito' ? `<div class="two"><label class="f"><span>Cuota inicial pagada</span><input id="cc" class="num" inputmode="numeric" value="${c.cuota || ''}" placeholder="0"></label><label class="f"><span>Queda debiendo</span><input id="cdeb" class="num" readonly value="${money(Math.max(0, c.valor - c.cuota))}" style="background:var(--fog)"></label></div>
      <label class="f"><span>Cuota inicial pagada con (si pagaste cuota inicial)</span><div class="chips">${medios.map((a) => `<button type="button" class="chip ${c.medioCuota === a.name ? 'on' : ''}" data-mc="${esc(a.name)}">${esc(a.name)}</button>`).join('')}</div></label>` : ''}
    ${ppe ? `<div class="two"><label class="f"><span>Vida útil (años)</span><input id="ca" class="num" inputmode="decimal" value="${c.anios}"></label><label class="f"><span>Valor residual</span><input id="cr" class="num" inputmode="numeric" value="${c.residual || ''}" placeholder="0"></label></div>
      <div class="verdict good" id="cdep" style="margin-top:-4px">${depMes ? `Depreciación: <b>${money(depMes)}</b> al mes durante ${meses} meses. Va al estado de resultados como gasto y se resta del activo en el balance.` : 'Escribe el costo para ver la depreciación mensual.'}</div>` : ''}
    <label class="f"><span>Descripción (opcional)</span><input id="cd" value="${esc(c.desc)}"></label>
    <div class="actions"><button class="btn ghost" id="cx">Cancelar</button><button class="btn" id="cs">Registrar compra</button></div>`;
  };
  const read = (el) => {
    if ($('#cn', el)) c.nombre = $('#cn', el).value.trim();
    c.valor = n($('#cv', el).value); c.fecha = $('#cf', el).value; c.desc = $('#cd', el).value.trim();
    if ($('#cc', el)) c.cuota = n($('#cc', el).value);
    if ($('#ca', el)) c.anios = parseFloat(String($('#ca', el).value).replace(',', '.')) || 0;
    if ($('#cr', el)) c.residual = n($('#cr', el).value);
  };
  const mount = (el) => {
    const re = () => openSheet(html(), mount);
    $$('[data-pl]', el).forEach((b) => (b.onclick = () => { if (b.dataset.pl !== 'activo') movForm(null, b.dataset.pl); }));
    $$('[data-gr]', el).forEach((b) => (b.onclick = () => {
      const g = b.dataset.gr;
      if (g === '__ant') return movForm(null, 'anticipo', ANT_ENT);
      if (g === 'PRESTAMOS') return movForm(null, 'prestamo');
      read(el); c.d = g; c.e = conceptosDe(g)[0] || ''; if (g !== PPE_GRUPO && c.pago === 'propio') c.pago = 'contado'; re();
    }));
    $$('[data-ce]', el).forEach((b) => (b.onclick = () => { read(el); c.e = b.dataset.ce; c.anios = VIDA[c.e] || c.anios; re(); }));
    $$('#cp [data-p]', el).forEach((b) => (b.onclick = () => { read(el); c.pago = b.dataset.p; re(); }));
    $$('[data-md]', el).forEach((b) => (b.onclick = () => { read(el); c.medio = b.dataset.md; re(); }));
    $$('[data-mc]', el).forEach((b) => (b.onclick = () => { read(el); c.medioCuota = b.dataset.mc; re(); }));
    // Actualiza cálculos en el sitio, sin redibujar (no se pierde lo que estás escribiendo)
    const upd = () => {
      read(el);
      const meses = Math.max(1, Math.round(c.anios * 12)), dm = c.valor > c.residual ? (c.valor - c.residual) / meses : 0;
      const dep = $('#cdep', el); if (dep) dep.innerHTML = dm ? `Depreciación: <b>${money(dm)}</b> al mes durante ${meses} meses. Va al estado de resultados como gasto y se resta del activo en el balance.` : 'Escribe el costo para ver la depreciación mensual.';
      const deb = $('#cdeb', el); if (deb) deb.value = money(Math.max(0, c.valor - c.cuota));
    };
    ['#cv', '#cc', '#ca', '#cr'].forEach((id) => { const x = $(id, el); if (x) x.oninput = upd; });
    if ($('#ct', el)) $('#ct', el).onclick = () => { read(el); pickTercero(c.h, (t) => { c.h = t ? t.id : ''; c.i = t ? t.n : ''; re(); }, { tipo: 'Proveedor' }); };
    $('#cx', el).onclick = closeSheet;
    $('#cs', el).onclick = () => {
      read(el);
      const ppe = c.d === PPE_GRUPO;
      if (!c.e) return toast('Elige el tipo de activo');
      if (ppe && !c.nombre) return toast('Escribe el nombre del activo');
      if (!c.valor) return toast('Escribe el costo');
      if (isClosed(c.fecha)) return toast(`El año ${c.fecha.slice(0, 4)} está cerrado`);
      if (c.pago === 'contado' && !c.medio) return toast('Elige con qué lo pagaste');
      if (c.pago === 'credito' && !c.h) return toast('Elige el vendedor o financiador: ahí queda la deuda');
      if (c.pago === 'credito' && c.cuota >= c.valor) return toast('La cuota inicial debe ser menor que el costo; si lo pagaste todo, es de contado');
      if (c.pago === 'credito' && c.cuota && !c.medioCuota) return toast('Elige con qué pagaste la cuota inicial');
      if (ppe && (c.anios <= 0)) return toast('Escribe la vida útil en años');
      if (ppe && c.residual >= c.valor) return toast('El valor residual debe ser menor que el costo');
      let movId = null;
      if (c.pago !== 'propio') {
        const m = { id: uid(), f: c.fecha, d: c.d, e: c.e, t: c.pago === 'contado' ? PD : CAUS, g: c.pago === 'contado' ? c.medio : '', h: c.h, i: c.i, m: (c.nombre || c.e) + (c.desc ? ' · ' + c.desc : ''), n: c.valor, o: 0, p: 0, r: 0 };
        m.q = calcGMF(m, S.movs); m.s = totalOf(m); S.movs.push(m); movId = m.id;
        if (c.pago === 'credito' && c.cuota) {
          const ci = { id: uid(), f: c.fecha, d: c.d, e: c.e, t: CART, g: c.medioCuota, h: c.h, i: c.i, m: 'Cuota inicial ' + (c.nombre || c.e), n: c.cuota, o: 0, p: 0, r: 0 };
          ci.q = calcGMF(ci, S.movs); ci.s = totalOf(ci); S.movs.push(ci);
        }
      }
      if (pre._det && movId) marcarDetectado(pre._det, movId);
      if (ppe) S.activos.push({ id: uid(), nombre: c.nombre, concepto: c.e, fecha: c.fecha, costo: c.valor, vidaMeses: Math.max(1, Math.round(c.anios * 12)), residual: c.residual, ...(movId ? { movId } : {}) });
      save(); closeSheet(); render();
      toast(ppe ? `${c.nombre} quedó en tu balance · depreciación ${money((c.valor - c.residual) / Math.max(1, Math.round(c.anios * 12)))} al mes` : 'Activo registrado');
    };
    if (!sheetRedibujo) setTimeout(() => { const f = $('#cn', el) || $('#cv', el); if (f && !f.value) f.focus(); }, 250);
  };
  openSheet(html(), mount);
}

// ---------- PARÁMETROS: ACTIVOS FIJOS (propiedad, planta y equipo) ----------
function renderParActivos() {
  const h = S.settings.hasta;
  const pend = comprasSinFicha(S.movs, S.activos);
  $('#app').innerHTML = back('Activos fijos', 'Depreciación en línea recta', '<button class="btn sm" id="aadd">Nuevo</button>') +
    (pend.length ? `<section class="sec"><div class="verdict bad">Tienes ${pend.length} compra${pend.length === 1 ? '' : 's'} de propiedad, planta y equipo sin vida útil. Ya están en el balance al costo, pero no se deprecian hasta que completes la ficha.</div>
      <div class="panel">${pend.map((m) => `<div class="row"><div class="dot cz">${esc(initials(m.m || m.e))}</div><div class="t"><b>${esc(m.m || m.e)}</b><span class="num">${fdate(m.f, true)} · ${money(m.n)} · ${m.t === CAUS ? 'a crédito' : 'de contado'}</span></div><button class="btn sm soft" data-comp="${m.id}">Completar</button></div>`).join('')}</div></section>` : '') +
    (S.activos.length ? `<div class="panel">${S.activos.map((a) => { const d = depreciacion(a, h); return `<button class="row" data-a="${a.id}"><div class="dot mv">${esc(initials(a.nombre))}</div><div class="t"><b>${esc(a.nombre)}</b><span class="num">Costo ${money(a.costo)} · ${Math.round(a.vidaMeses / 12 * 10) / 10} años · ${money((a.costo - (a.residual || 0)) / a.vidaMeses)}/mes</span></div><div style="text-align:right"><div class="v num">${money(a.costo - d)}</div><div class="hint num" style="margin:0">dep. ${money(d)}</div></div></button>`; }).join('')}</div>`
      : pend.length ? '' : `<div class="panel"><div class="empty"><b>Registra tu celular o tu moto</b>Con el costo, la fecha y la vida útil, la app calcula la depreciación de cada mes y la lleva al estado de resultados y al balance.</div></div>`) +
    `<p class="hint">Los mantenimientos de rutina (aceite, llantas, balineras) son gasto en Servicios generales. Solo una mejora que alargue la vida útil se suma al costo del activo.</p>`;
  $('#bk').onclick = () => { informe = 'ajustes'; render(); };
  $('#aadd').onclick = () => compraActivoForm();
  $$('[data-a]').forEach((b) => (b.onclick = () => activoForm(S.activos.find((a) => a.id === b.dataset.a))));
  $$('[data-comp]').forEach((b) => (b.onclick = () => { const m = S.movs.find((x) => x.id === b.dataset.comp); activoForm(null, { movId: m.id, nombre: m.m || m.e, costo: m.n, fecha: m.f, concepto: m.e }); }));
}
function activoForm(a0, pre) {
  const a = a0 ? { ...a0 } : { id: uid(), nombre: '', concepto: 'EQUIPO CELULAR', fecha: today(), costo: 0, vidaMeses: 36, residual: 0, financiado: 0, acreedor: '', acreedorN: '', ...(pre || {}) };
  if (pre && !a0) a.vidaMeses = (VIDA[a.concepto] || 5) * 12;
  const linked = !!a.movId;
  const draw = () => openSheet(`<h3>${a0 ? esc(a.nombre) : 'Nuevo activo fijo'}</h3><p class="sub">NIIF para Pymes, sección 17: se registra al costo y se deprecia durante su vida útil.</p>
    <label class="f"><span>Nombre</span><input id="an" value="${esc(a.nombre)}" placeholder="Ej. iPhone 13 Pro"></label>
    <label class="f"><span>Tipo</span><div class="seg" id="ac">${['EQUIPO CELULAR', 'MOTOCICLETA', 'OTRO'].map((x) => `<button data-v="${x}" class="${a.concepto === x ? 'on' : ''}">${x === 'EQUIPO CELULAR' ? 'Celular' : x === 'MOTOCICLETA' ? 'Moto' : 'Otro'}</button>`).join('')}</div></label>
    <div class="two"><label class="f"><span>Fecha de compra</span><input type="date" id="af" value="${a.fecha}" ${linked ? 'readonly' : ''}></label><label class="f"><span>Costo total</span><input id="aco" class="num" inputmode="numeric" value="${a.costo || ''}" ${linked ? 'readonly' : ''}></label></div>
    ${linked ? '<p class="hint" style="margin-top:-8px">Enlazado a su movimiento de compra: el costo y la fecha se cambian editando ese movimiento.</p>' : ''}
    <div class="two"><label class="f"><span>Vida útil (años)</span><input id="av" class="num" inputmode="decimal" value="${a.vidaMeses / 12}"></label><label class="f"><span>Valor residual</span><input id="ar" class="num" inputmode="numeric" value="${a.residual || ''}" placeholder="0"></label></div>
    ${linked ? '' : `<details class="more" ${a.financiado ? 'open' : ''}><summary>Comprado a cuotas (sin movimiento de compra)</summary>
      <label class="f"><span>Valor financiado (lo que quedó debiendo)</span><input id="afi" class="num" inputmode="numeric" value="${a.financiado || ''}"></label>
      <label class="f"><span>Acreedor</span><button type="button" class="tpick" id="aac">${a.acreedorN ? `<b>${esc(a.acreedorN)}</b>` : '<span>Elegir del maestro</span>'}<span>›</span></button></label>
      <p class="hint">Registra cada cuota en el grupo PASIVOS, concepto CUOTA EQUIPO FINANCIADO, con este acreedor. Así baja la deuda sin contar como gasto.</p></details>`}
    <div class="actions">${a0 ? '<button class="btn danger" id="adel">Eliminar</button>' : '<button class="btn ghost" id="ax">Cancelar</button>'}<button class="btn" id="as">Guardar</button></div>`, (el) => {
    const keep = () => { const n = (id) => +String($(id, el).value).replace(/[^\d]/g, '') || 0; a.nombre = $('#an', el).value.trim(); a.fecha = $('#af', el).value; a.costo = n('#aco'); a.vidaMeses = Math.max(1, Math.round((parseFloat(String($('#av', el).value).replace(',', '.')) || 0) * 12)); a.residual = n('#ar'); a.financiado = $('#afi', el) ? n('#afi') : 0; };
    $$('#ac [data-v]', el).forEach((b) => (b.onclick = () => { keep(); a.concepto = b.dataset.v; draw(); }));
    if ($('#aac', el)) $('#aac', el).onclick = () => { keep(); pickTercero(a.acreedor, (t) => { a.acreedor = t ? t.id : ''; a.acreedorN = t ? t.n : ''; draw(); }, { tipo: 'Proveedor' }); };
    if ($('#ax', el)) $('#ax', el).onclick = closeSheet;
    if ($('#adel', el)) $('#adel', el).onclick = () => { if (!confirm(`¿Eliminar ${a0.nombre}? Se quita del balance y su depreciación del P&G.`)) return; S.activos = S.activos.filter((x) => x !== a0); save(); closeSheet(); render(); };
    $('#as', el).onclick = () => {
      keep();
      if (!a.nombre || !a.costo) return toast('Escribe el nombre y el costo');
      if (a.residual >= a.costo) return toast('El valor residual debe ser menor que el costo');
      if (a0) Object.assign(a0, a); else S.activos.push(a);
      save(); closeSheet(); render(); toast(`Guardado · depreciación ${money((a.costo - a.residual) / a.vidaMeses)} al mes`);
    };
  });
  draw();
}

// ---------- CIERRE DE AÑO ----------
function cierreSheet() {
  const years = [...new Set(S.movs.map((m) => m.f.slice(0, 4)))].sort();
  const abierto = years.find((y) => !isClosed(y + '-01-01')) || String(new Date().getFullYear());
  const p = pygS(`${abierto}-01-01`, `${abierto}-12-31`);
  const sit = situacion({ movs: S.movs, accounts: S.accounts, terceros: S.terceros, activos: S.activos, cierres: S.cierres }, `${abierto}-12-31`);
  const cerrados = Object.entries(S.cierres).filter(([, c]) => c.cerrado);
  openSheet(`<h3>Cerrar ${abierto} y comenzar ${+abierto + 1}</h3><p class="sub">El resultado del año pasa a "Resultados de ejercicios anteriores" y los movimientos de ${abierto} quedan bloqueados. Los saldos de bancos, tarjetas y cartera siguen al año nuevo.</p>
    <div class="panel pad" style="background:var(--fog);margin-bottom:14px"><div class="kv">
      <span>Ingresos ${abierto}</span><b class="num">${money(p.ingresos)}</b><span>Resultado del ejercicio</span><b class="num" style="color:${p.neta >= 0 ? 'var(--in)' : 'var(--out)'}">${money(p.neta)}</b>
      <span>Patrimonio al 31 dic</span><b class="num">${money(sit.patrimonio)}</b></div></div>
    ${today() < `${abierto}-12-31` ? `<div class="verdict bad">Aún no termina ${abierto}. Ciérralo a partir del 31 de diciembre, cuando ya tengas todos los movimientos del año.</div>` : ''}
    <p class="hint">Antes de cerrar, exporta un respaldo. Puedes reabrir el año después si necesitas corregir algo.</p>
    <button class="btn block" id="cok">Cerrar ${abierto} y comenzar ${+abierto + 1}</button>
    ${cerrados.length ? `<div class="sec-h" style="margin-top:20px"><h2>Años cerrados</h2></div><div class="panel">${cerrados.map(([y, c]) => `<div class="row"><div class="t"><b>${y}</b><span class="num">Resultado ${money(c.resultado)} · cerrado el ${fdate(c.fecha, true)}</span></div><button class="btn sm ghost" data-re="${y}">Reabrir</button></div>`).join('')}</div>` : ''}`, (el) => {
    $('#cok', el).onclick = () => {
      if (!confirm(`¿Cerrar ${abierto}? Quedará bloqueado para cambios.`)) return;
      S.cierres[abierto] = { cerrado: true, resultado: p.neta, patrimonio: sit.patrimonio, fecha: today() };
      const ny = +abierto + 1;
      S.settings.desde = `${ny}-01-01`; S.settings.hasta = `${ny}-01-31`;
      const ing = presupuestoMes(S.movs, S.presupuesto, `${abierto}-12`, 0).ing;
      if (!S.presupuesto.ingresos[`${ny}-01`]) S.presupuesto.ingresos[`${ny}-01`] = { ...ing };
      save(); closeSheet(); informe = null; go('inicio'); toast(`¡Bienvenido a ${ny}! ${abierto} quedó cerrado.`);
    };
    $$('[data-re]', el).forEach((b) => (b.onclick = () => { if (!confirm(`¿Reabrir ${b.dataset.re}?`)) return; S.cierres[b.dataset.re].cerrado = false; save(); closeSheet(); toast(`${b.dataset.re} reabierto`); render(); }));
  });
}

// ---------- ARCHIVO DE CAMBIOS (depuración verificada) ----------
// Aplica reclasificaciones y ajustes preparados desde el Excel. Antes de guardar comprueba que
// los saldos de bancos y tarjetas y el P&G de cada mes queden idénticos; si algo cambia, no aplica nada.
function huella(D) {
  setParams(D.params);
  const months = [...new Set(D.movs.map((m) => m.f.slice(0, 7)))].sort();
  const acc = D.accounts.filter((a) => a.type !== 'anticipo');
  const out = {};
  for (const ym of months) {
    const a = ym + '-01', b = lastOfMonth(a);
    const p = pyg(D.movs, a, b, D.activos || []);
    out[ym] = { bal: balances(D.movs, acc, a, b).map((x) => Math.round(x.saldo)), pyg: [p.ingresos, p.costos, p.gastos, p.financieros, p.neta].map(Math.round), rep: reporteAnual(D.movs, +ym.slice(0, 4), D.activos || []).map((x) => [x.ing, x.cos, x.gas].map(Math.round)) };
  }
  setParams(S.params);
  return out;
}
function aplicarOps(D, ops) {
  const log = [];
  setParams(D.params);
  const grp = (id) => D.params.grupos.find((g) => g.id === id);
  for (const o of ops) {
    if (o.op === 'grupo') {
      let g = grp(o.id); if (!g) { g = { id: o.id, clase: o.clase, activo: true, conceptos: [] }; D.params.grupos.push(g); log.push(`Grupo nuevo ${o.id}`); }
      g.clase = o.clase || g.clase;
      for (const n of o.conceptos || []) if (!g.conceptos.some((c) => c.n === n)) g.conceptos.push({ n, activo: true, ...([ANT_REC, ANT_ENT].includes(n) ? { sistema: true } : {}) });
    } else if (o.op === 'renombrarConcepto') {
      let n = 0; for (const m of D.movs) if (m.e === o.de && (!o.grupo || m.d === o.grupo)) { m.e = o.a; n++; }
      for (const p of D.programados || []) if (p.e === o.de) p.e = o.a;
      for (const i of D.presupuesto.items) if (i.concepto === o.de) i.concepto = o.a;
      for (const g of D.params.grupos) for (const c of g.conceptos) if (c.n === o.de) c.n = o.a;
      log.push(`Concepto ${o.de} → ${o.a} (${n} movimientos)`);
    } else if (o.op === 'moverConcepto') {
      let n = 0; for (const m of D.movs) if (m.e === o.concepto && m.d === o.de) { m.d = o.a; n++; }
      for (const p of D.programados || []) if (p.e === o.concepto && p.d === o.de) p.d = o.a;
      const from = grp(o.de), to = grp(o.a);
      if (from) from.conceptos = from.conceptos.filter((c) => c.n !== o.concepto);
      if (to && !to.conceptos.some((c) => c.n === o.concepto)) to.conceptos.push({ n: o.concepto, activo: true });
      log.push(`${o.concepto}: ${o.de} → ${o.a} (${n} movimientos)`);
    } else if (o.op === 'quitarConcepto') {
      const g = grp(o.grupo); if (g && !D.movs.some((m) => m.d === o.grupo && m.e === o.concepto)) g.conceptos = g.conceptos.filter((c) => c.n !== o.concepto);
    } else if (o.op === 'cuadrar') {
      // Lleva los saldos de un tercero al valor indicado con ajustes que solo mueven cartera/anticipos
      const corte = o.fecha || today();
      const c = cartera(D.movs, D.terceros, corte), an = anticipos(D.movs, D.terceros, corte);
      const cur = (arr) => (arr.find((x) => x.id === o.h) || { saldo: 0 });
      const nom = o.n || (D.terceros.find((t) => t.id === o.h) || {}).n || o.h;
      const add = (d, e, s2, txt) => { D.movs.push({ id: 'aj-' + uid(), f: corte, d, e, t: AJUSTE, g: '', h: o.h, i: nom, m: o.motivo || txt, n: s2, o: 0, p: 0, q: 0, r: 0, s: s2 }); };
      if (o.cxc != null) { const x = cur(c.cxc), dif = x.saldo - o.cxc; if (Math.abs(dif) > 0.5) { add(x.prestamo ? 'PRESTAMOS' : 'INGRESO', 'AJUSTE DE CARTERA', dif, 'AJUSTE DE SALDO POR COBRAR'); log.push(`${nom}: por cobrar ${money(x.saldo)} → ${money(o.cxc)}`); } else log.push(`✓ ${nom}: por cobrar ya estaba en ${money(o.cxc)}`); }
      if (o.cxp != null) { const x = cur(c.cxp), dif = x.saldo - o.cxp; if (Math.abs(dif) > 0.5) { add('GASTOS_VARIOS', 'AJUSTE DE CARTERA', dif, 'AJUSTE DE SALDO POR PAGAR'); log.push(`${nom}: por pagar ${money(x.saldo)} → ${money(o.cxp)}`); } else log.push(`✓ ${nom}: por pagar ya estaba en ${money(o.cxp)}`); }
      if (o.anticipoRec != null) { const x = cur(an.recibidos), dif = x.saldo - o.anticipoRec; if (Math.abs(dif) > 0.5) { add('SERVICIOS_GENERALES', ANT_REC, dif, 'AJUSTE DE ANTICIPO RECIBIDO'); log.push(`${nom}: anticipo recibido ${money(x.saldo)} → ${money(o.anticipoRec)}`); } else log.push(`✓ ${nom}: anticipo recibido ya estaba en ${money(o.anticipoRec)}`); }
      if (o.anticipoEnt != null) { const x = cur(an.entregados), dif = x.saldo - o.anticipoEnt; if (Math.abs(dif) > 0.5) { add('SERVICIOS_GENERALES', ANT_ENT, dif, 'AJUSTE DE ANTICIPO ENTREGADO'); log.push(`${nom}: anticipo entregado ${money(x.saldo)} → ${money(o.anticipoEnt)}`); } }
    } else if (o.op === 'set') {
      const m = D.movs.find((x) => x.id === o.id);
      if (m && Object.entries(o.set).every(([k, v]) => m[k] === v)) { log.push(`✓ Ya estaba: ${o.motivo || o.id}`); continue; }
      if (!m || Object.entries(o.match || {}).some(([k, v]) => (typeof v === 'number' ? Math.abs((+m[k] || 0) - v) > 0.5 : m[k] !== v))) { log.push(`⚠ Omitido ${o.id}: el registro ya no coincide`); continue; }
      Object.assign(m, o.set); log.push(o.motivo || `Registro ${o.id} actualizado`);
    } else if (o.op === 'medio') {
      // Ajusta la presentación de un medio de pago (diseño, franquicia, últimos 4). No toca movimientos.
      const ends = [].concat(o.termina || []);
      const a = D.accounts.find((x) => (!o.tipo || x.type === o.tipo) && (x.name === o.nombre || ends.some((t) => x.last4 === t || x.name.replace(/\s/g, '').endsWith('*' + t))));
      if (!a) { log.push(`⚠ No encontré el medio ${o.nombre || '*' + ends.join(' o *')}`); continue; }
      const k = SKINS.find((x) => x[0] === (o.set || {}).skin);
      Object.assign(a, o.set || {}, k && k[2] && !(o.set || {}).color ? { color: k[2] } : {});
      log.push(o.motivo || `${a.name}: diseño actualizado`);
    } else if (o.op === 'del') {
      const i = D.movs.findIndex((x) => x.id === o.id);
      if (i < 0) { log.push(`✓ Ya no estaba: ${o.motivo || o.id}`); continue; }
      const m = D.movs[i];
      if (Object.entries(o.match || {}).some(([k, v]) => (typeof v === 'number' ? Math.abs((+m[k] || 0) - v) > 0.5 : m[k] !== v))) { log.push(`⚠ Omitido ${o.id}: el registro ya no coincide`); continue; }
      D.movs.splice(i, 1); log.push(o.motivo || `Registro ${o.id} eliminado`);
    } else if (o.op === 'add') {
      if (D.movs.some((x) => x.id === o.mov.id)) continue;
      D.movs.push({ ...o.mov }); log.push(o.motivo || `Registro agregado ${o.mov.id}`);
    }
  }
  setParams(S.params);
  return log;
}
function paqueteSheet(pq) {
  if ((S.paquetes || []).includes(pq.id)) return toast('Este archivo de cambios ya se aplicó');
  const D = JSON.parse(JSON.stringify(S));
  const before = huella(D);
  const log = aplicarOps(D, pq.ops);
  const after = huella(D);
  // Un archivo puede corregir el P&G (pq.permitePyg) pero nunca los saldos de bancos y tarjetas
  const diffs = Object.keys({ ...before, ...after }).filter((k) => pq.permitePyg ? JSON.stringify((before[k] || {}).bal) !== JSON.stringify((after[k] || {}).bal) : JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  const pygCambia = pq.permitePyg ? Object.keys({ ...before, ...after }).sort().filter((k) => JSON.stringify((before[k] || {}).pyg) !== JSON.stringify((after[k] || {}).pyg)).map((k) => ({ ym: k, a: (before[k] || { pyg: [0, 0, 0, 0, 0] }).pyg, b: (after[k] || { pyg: [0, 0, 0, 0, 0] }).pyg })) : [];
  setParams(D.params);
  const corte = pq.corte || '9999-12-31';
  const c1 = cartera(D.movs, D.terceros, corte), an = anticipos(D.movs, D.terceros, corte);
  setParams(S.params);
  const c0 = cartera(S.movs, S.terceros, corte), an0 = anticipos(S.movs, S.terceros, corte);
  const antRows = [...new Set([...an0.recibidos, ...an.recibidos].map((x) => x.id))].map((id) => { const a0 = an0.recibidos.find((x) => x.id === id), a1 = an.recibidos.find((x) => x.id === id); return { n: (a1 || a0).n, v0: a0 ? a0.saldo : 0, v1: a1 ? a1.saldo : 0 }; }).filter((x) => Math.round(x.v0) !== Math.round(x.v1) || x.v1);
  const saldo = (arr, id) => Math.round((arr.find((x) => x.id === id) || { saldo: 0 }).saldo);
  const tocados = [...new Set([...c0.cxc, ...c0.cxp, ...c1.cxc, ...c1.cxp].map((x) => x.id))].filter((id) => saldo(c0.cxc, id) !== saldo(c1.cxc, id) || saldo(c0.cxp, id) !== saldo(c1.cxp, id));
  const nombre = (id) => ([...c0.cxc, ...c0.cxp, ...c1.cxc, ...c1.cxp].find((x) => x.id === id) || {}).n || id;
  openSheet(`<h3>${esc(pq.titulo || 'Archivo de cambios')}</h3><p class="sub">${log.length} cambios. Revisa antes de aplicar.</p>
    <div class="verdict ${diffs.length ? 'bad' : 'good'}">${diffs.length ? `<b>No se puede aplicar:</b> cambiaría los saldos ${pq.permitePyg ? 'de bancos o tarjetas' : 'o el P&G'} en ${diffs.join(', ')}.` : pq.permitePyg ? '<b>Verificado:</b> los saldos de bancos y tarjetas de todos los meses quedan idénticos. Solo cambia el Estado de resultados donde se indica abajo.' : '<b>Verificado:</b> los saldos de bancos y tarjetas y el P&G de todos los meses quedan idénticos.'}</div>
    ${pygCambia.length ? `<div class="sec-h"><h2>Estado de resultados que cambia</h2></div><div class="panel" style="padding:4px 12px;margin-bottom:12px"><table class="pl"><tr><td><b>Mes</b></td><td class="num"><b>Ingresos</b></td><td class="num"><b>Gastos y fin.</b></td><td class="num"><b>Utilidad</b></td></tr>${pygCambia.map((x) => `<tr><td>${MESL[+x.ym.slice(5) - 1]} ${x.ym.slice(0, 4)}</td><td class="num">${money(x.a[0])}<br>→ ${money(x.b[0])}</td><td class="num">${money(x.a[2] + x.a[3])}<br>→ ${money(x.b[2] + x.b[3])}</td><td class="num">${money(x.a[4])}<br>→ <b>${money(x.b[4])}</b></td></tr>`).join('')}</table></div>` : ''}
    <div class="sec-h"><h2>Saldos de cartera que cambian${pq.corte ? ` (al ${fdate(pq.corte, true)})` : ''}</h2></div>
    <div class="panel" style="padding:4px 12px;margin-bottom:12px"><table class="pl">${tocados.map((id) => `<tr><td>${esc(nombre(id))}</td><td class="num muted">${money(saldo(c0.cxc, id) - saldo(c0.cxp, id))}</td><td class="num">${money(saldo(c1.cxc, id) - saldo(c1.cxp, id))}</td></tr>`).join('')}
      ${antRows.map((x) => `<tr><td>${esc(x.n)} · anticipo recibido (le debes)</td><td class="num muted">${money(x.v0)}</td><td class="num">${money(x.v1)}</td></tr>`).join('')}</table>
      <p class="hint">Positivo: te deben. Negativo: tú debes. Gris: antes.</p></div>
    <details class="more"><summary>Ver los ${log.length} cambios</summary><div style="font-size:.85rem;color:var(--ink-2)">${log.map((l) => `<div style="padding:4px 0;border-bottom:1px solid var(--line)">${esc(l)}</div>`).join('')}</div></details>
    <div class="actions"><button class="btn ghost" id="px">Cancelar</button><button class="btn" id="pok" ${diffs.length ? 'disabled' : ''}>Aplicar cambios</button></div>`, (el) => {
    $('#px', el).onclick = closeSheet;
    $('#pok', el).onclick = () => {
      try { localStorage.setItem('jym.backup.prepaquete', JSON.stringify(S)); } catch {}
      D.paquetes = [...(D.paquetes || []), pq.id];
      S = D; setParams(S.params); save(); afterDataChange(); closeSheet(); render();
      toast('Cambios aplicados. Puedes deshacerlos en Ajustes.');
    };
  });
}
function deshacerPaquete() {
  const b = localStorage.getItem('jym.backup.prepaquete'); if (!b) return toast('No hay cambios para deshacer');
  if (!confirm('¿Volver a como estaban tus datos antes del último archivo de cambios? Se pierde lo que hayas registrado después.')) return;
  S = JSON.parse(b); migrate(); save(); localStorage.removeItem('jym.backup.prepaquete'); render(); toast('Cambios deshechos');
}

// ======================================================================
// SEGURIDAD: BLOQUEO CON PIN, HUELLA O ROSTRO
// La configuración vive aparte (jym.lock), no viaja en los respaldos. El PIN se guarda como
// derivación PBKDF2-SHA256 con sal aleatoria, nunca en texto.
// ======================================================================
const LOCK_KEY = 'jym.lock';
const lockCfg = () => { try { return JSON.parse(localStorage.getItem(LOCK_KEY)) || {}; } catch { return {}; } };
const saveLock = (c) => localStorage.setItem(LOCK_KEY, JSON.stringify(c));
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
async function hashPin(pin, saltB64) {
  const salt = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, key, 256));
}
async function setPin(pin) {
  const c = lockCfg(); c.salt = b64(crypto.getRandomValues(new Uint8Array(16))); c.hash = await hashPin(pin, c.salt); saveLock(c);
}
const checkPin = async (pin) => { const c = lockCfg(); return !!c.hash && (await hashPin(pin, c.salt)) === c.hash; };
let locked = false, hiddenAt = 0, onUnlock = [];
async function bioStatus() { if (!NATIVE) return { weak: false }; try { return await Jym.biometryStatus(); } catch { return { weak: false }; } }
function showLock(after) {
  const c = lockCfg();
  if (!c.on || !c.hash) { after && after(); return; }
  if (after) onUnlock.push(after);
  if (locked) return;
  locked = true;
  const el = $('#lock'); el.hidden = false;
  let pin = '', fails = +(sessionStorage.getItem('jym.fails') || 0), waitUntil = 0;
  const draw = (msg = '') => {
    el.innerHTML = `<div class="lk"><img src="./icon.svg" alt="" width="56" height="56"><h2>JyM Contable</h2><p>${msg || 'Escribe tu PIN para entrar'}</p>
      <div class="dots">${[0, 1, 2, 3, 4, 5].slice(0, Math.max(4, c.len || 4)).map((i) => `<i class="${i < pin.length ? 'on' : ''}"></i>`).join('')}</div>
      <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-k="${n}">${n}</button>`).join('')}
        <button data-k="bio" ${c.bio ? '' : 'style="visibility:hidden"'} aria-label="Usar huella o rostro"><svg viewBox="0 0 24 24"><path d="M12 11v4M8.5 8.5a5 5 0 0 1 8 3.5v2M7 12v2a5 5 0 0 0 3 4.6M17 17.5A5 5 0 0 1 14 19M5 9a8 8 0 0 1 14 0M4 13v-1"/></svg></button>
        <button data-k="0">0</button><button data-k="del" aria-label="Borrar">⌫</button></div>
      <button class="link" id="lkforgot" style="margin-top:16px">¿Olvidaste tu PIN?</button></div>`;
    $$('[data-k]', el).forEach((b) => (b.onclick = () => key(b.dataset.k)));
    $('#lkforgot', el).onclick = () => draw(c.bio ? 'Desbloquea con tu huella o rostro y luego cambia el PIN en Ajustes.' : 'Sin huella configurada no hay forma de recuperar el PIN. Si reinstalas la app, restaura tu último respaldo.');
  };
  const done = () => {
    locked = false; el.hidden = true; el.innerHTML = ''; sessionStorage.removeItem('jym.fails');
    const fns = onUnlock; onUnlock = []; fns.forEach((f) => f());
  };
  const key = async (k) => {
    if (k === 'bio') return bio();
    if (Date.now() < waitUntil) return draw(`Demasiados intentos. Espera ${Math.ceil((waitUntil - Date.now()) / 1000)} s`);
    if (k === 'del') { pin = pin.slice(0, -1); return draw(); }
    if (pin.length >= 6) return;
    pin += k; draw();
    if (pin.length === (c.len || 4)) {
      if (await checkPin(pin)) return done();
      fails++; sessionStorage.setItem('jym.fails', fails); pin = '';
      if (fails % 5 === 0) waitUntil = Date.now() + 30000 * (fails / 5);
      draw(fails % 5 === 0 ? 'Demasiados intentos. Espera 30 segundos.' : 'PIN incorrecto');
    }
  };
  const bio = async () => {
    if (!c.bio || !NATIVE) return;
    try { await Jym.authenticate({ title: 'Desbloquear JyM Contable', negative: 'Usar PIN' }); done(); } catch { draw(); }
  };
  draw();
  if (c.bio) setTimeout(bio, 300);
}
function lockOnResume() {
  const c = lockCfg();
  if (c.on && hiddenAt && Date.now() - hiddenAt >= (c.after || 0) * 1000) showLock();
}
async function applySecure() { if (NATIVE) try { await Jym.setSecure({ on: !!lockCfg().secure }); } catch {} }
function pinSheet(title, cb) {
  let p1 = '';
  const ask = (msg) => openSheet(`<h3>${title}</h3><p class="sub">${msg}</p><label class="f"><span>PIN (4 a 6 números)</span><input id="pn1" type="password" inputmode="numeric" maxlength="6" autocomplete="off"></label><button class="btn block" id="pok">Continuar</button>`, (el) => {
    const i = $('#pn1', el); setTimeout(() => i.focus(), 200);
    $('#pok', el).onclick = async () => {
      const v = i.value.replace(/\D/g, '');
      if (v.length < 4) return toast('El PIN debe tener entre 4 y 6 números');
      if (/^(\d)\1+$/.test(v) || '0123456789'.includes(v) || '9876543210'.includes(v)) return toast('Elige un PIN menos obvio');
      if (!p1) { p1 = v; return ask('Escríbelo otra vez para confirmar.'); }
      if (v !== p1) { p1 = ''; return ask('No coinciden. Escríbelo de nuevo.'); }
      await setPin(v); const c = lockCfg(); c.len = v.length; saveLock(c); closeSheet(); cb && cb();
    };
  });
  ask('Lo pedirá la app al abrirse.');
}
async function renderSeguridad(el) {
  const c = lockCfg(), bs = await bioStatus();
  const bioLabel = bs.face && bs.fingerprint ? 'huella o rostro' : bs.face ? 'rostro' : 'huella';
  el.innerHTML = `<div class="panel pad">
    <label class="f" style="display:flex;gap:10px;align-items:center;margin:0 0 6px"><input type="checkbox" id="lkon" ${c.on ? 'checked' : ''} style="width:auto"><span style="margin:0;font-size:.95rem;color:var(--ink)">Bloquear la app</span></label>
    ${c.on ? `
      ${NATIVE && bs.weak ? `<label class="f" style="display:flex;gap:10px;align-items:center;margin:10px 0 6px"><input type="checkbox" id="lkbio" ${c.bio ? 'checked' : ''} style="width:auto"><span style="margin:0;font-size:.95rem;color:var(--ink)">Desbloquear con ${bioLabel}</span></label>`
        : `<p class="hint">${NATIVE ? 'Este celular no tiene huella o rostro configurados para apps. Configúralos en los ajustes de Android y vuelve aquí.' : 'La huella y el rostro funcionan en la app instalada.'}</p>`}
      ${NATIVE && bs.weak && bs.face && !bs.strong ? '<p class="hint">Si tu celular usa reconocimiento facial con la cámara normal, Android puede mostrar solo la huella.</p>' : ''}
      <label class="f" style="margin-top:12px"><span>Pedir desbloqueo al volver a la app</span><div class="seg" id="lkafter">${[[0, 'Siempre'], [60, 'Tras 1 min'], [300, 'Tras 5 min']].map(([v, l]) => `<button data-v="${v}" class="${(c.after || 0) === v ? 'on' : ''}">${l}</button>`).join('')}</div></label>
      ${NATIVE ? `<label class="f" style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="lksec" ${c.secure ? 'checked' : ''} style="width:auto"><span style="margin:0;font-size:.95rem;color:var(--ink)">Ocultar en apps recientes (también bloquea capturas de pantalla)</span></label>` : ''}
      <button class="btn ghost block" id="lkpin">Cambiar PIN</button>` : '<p class="hint" style="margin:0">Pide PIN, huella o rostro cada vez que abras la app.</p>'}</div>`;
  $('#lkon', el).onchange = async (e) => {
    if (e.target.checked) pinSheet('Crea tu PIN', () => { const x = lockCfg(); x.on = true; x.after = x.after || 0; saveLock(x); toast('Bloqueo activado'); renderSeguridad(el); });
    else {
      e.target.checked = true;
      verifyThen(() => { const x = lockCfg(); x.on = false; x.bio = false; x.secure = false; saveLock(x); applySecure(); toast('Bloqueo desactivado'); renderSeguridad(el); });
    }
  };
  if ($('#lkbio', el)) $('#lkbio', el).onchange = async (e) => {
    const x = lockCfg();
    if (e.target.checked) { try { await Jym.authenticate({ title: 'Activar desbloqueo biométrico', negative: 'Cancelar' }); x.bio = true; saveLock(x); toast('Listo'); } catch { e.target.checked = false; } }
    else { x.bio = false; saveLock(x); }
  };
  $$('#lkafter [data-v]', el).forEach((b) => (b.onclick = () => { const x = lockCfg(); x.after = +b.dataset.v; saveLock(x); renderSeguridad(el); }));
  if ($('#lksec', el)) $('#lksec', el).onchange = (e) => { const x = lockCfg(); x.secure = e.target.checked; saveLock(x); applySecure(); };
  if ($('#lkpin', el)) $('#lkpin', el).onclick = () => verifyThen(() => pinSheet('Nuevo PIN', () => toast('PIN cambiado')));
}
// Pide el PIN actual (o biometría) antes de cambiar la seguridad
function verifyThen(fn) {
  const c = lockCfg();
  openSheet(`<h3>Confirma que eres tú</h3><p class="sub">Escribe tu PIN actual.</p><label class="f"><span>PIN</span><input id="vp" type="password" inputmode="numeric" maxlength="6"></label>
    <div class="actions">${c.bio && NATIVE ? '<button class="btn ghost" id="vb">Usar huella o rostro</button>' : ''}<button class="btn" id="vok">Confirmar</button></div>`, (el) => {
    setTimeout(() => $('#vp', el).focus(), 200);
    $('#vok', el).onclick = async () => { if (await checkPin($('#vp', el).value)) { closeSheet(); fn(); } else toast('PIN incorrecto'); };
    if ($('#vb', el)) $('#vb', el).onclick = async () => { try { await Jym.authenticate({ title: 'Confirma que eres tú', negative: 'Cancelar' }); closeSheet(); fn(); } catch {} };
  });
}

// ======================================================================
// DETECCIÓN DE PAGOS: avisos de bancos, SMS y Gmail → push → clasificar → registrar
// ======================================================================
const SUGERIDAS = /bancolombia|bbva|nequi|daviplata|davivienda|lulo|nu\b|banco|bank|mensajes|messages|sms|gmail|correo/i;
// Agrega avisos (compartidos, pegados o traídos del correo) a la bandeja, agrupando repetidos y traslados
function ingest(items) {
  S.detectados = S.detectados || [];
  const known = new Set(S.detectados.map((d) => d.id));
  let n = 0;
  for (const it of items) {
    if (!it || known.has(it.id)) continue;
    known.add(it.id);
    const d = { ...it, p: parseAviso(it, moneyAcc(), S.esperando, S.settings.nombre), estado: 'pendiente' };
    if (!d.p.monto) continue;
    const dup = S.detectados.find((x) => x.estado !== 'ignorado' && x.estado !== 'duplicado' && esDuplicado(x, d));
    if (dup) { d.estado = 'duplicado'; d.de = dup.id; }
    else {
      const par = S.detectados.find((x) => x.estado === 'pendiente' && !x.par && esParTraslado(x, d));
      if (par) { d.par = par.id; par.par = d.id; d.p.tipo = 'traslado'; par.p.tipo = 'traslado'; }
      else n++;
      const pg = progParaAviso(d);
      if (pg) { d.prog = pg; d.p.tipo = 'programado'; }
    }
    S.detectados.push(d);
  }
  if (S.detectados.length > 400) S.detectados = S.detectados.slice(-400);
  return n;
}
async function importDetected() {
  if (!NATIVE || !S) return null;
  try {
    const r = await Jym.getPending();
    const items = Array.isArray(r.items) ? r.items : [];
    const n = ingest(items);
    if (items.length) { save(); await Jym.clearPending({ ids: items.map((i) => i.id) }); }
    return { nuevos: n, launch: r.launch };
  } catch { return null; }
}

// ---------- Correo de tus bancos (script en la cuenta de Google del usuario) ----------
const CORREO_KEY = 'jym.correo'; // enlace privado: solo en este celular, nunca en respaldos
const correoCfg = () => { try { return JSON.parse(localStorage.getItem(CORREO_KEY)) || {}; } catch { return {}; } };
const setCorreo = (c) => localStorage.setItem(CORREO_KEY, JSON.stringify(c));
// Revisión en segundo plano (Android): el trabajo nativo consulta el script y muestra la notificación
const conCorreo = (c) => c.modo === 'imap' ? !!c.email : !!c.url;
const minCorreo = (c) => (conCorreo(c) ? (c.min == null ? 15 : c.min) : 0);
const remitentesExtra = (c) => String(c.extra || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
function correoNativo(extra = {}) {
  if (!NATIVE) return;
  const c = correoCfg();
  Jym.setCorreo({ modo: c.modo === 'imap' ? 'imap' : 'script', url: c.modo === 'imap' ? '' : (c.url || ''), desde: c.desde || 0, minutos: minCorreo(c), remitentes: remitentesExtra(c), ...extra }).catch?.(() => {});
}
const ERR_MAIL = {
  auth: 'El correo o la contraseña de aplicación no son correctos. Si cambiaste la contraseña de aplicación o la borraste en tu cuenta, crea una nueva y vuelve a conectar.',
  host: 'No se encontró el servidor de ese correo. Si es un correo de empresa, escribe su servidor IMAP en "Servidor (opcional)".',
  red: 'Sin conexión con el servidor de correo. Revisa tu internet e inténtalo de nuevo.',
  datos: 'Escribe tu correo y la contraseña de aplicación.',
};
const errMail = (e) => ERR_MAIL[e && e.code] || ('No se pudo leer el correo' + (e && e.message ? ': ' + e.message : ''));
async function permisoNotif() {
  if (!NATIVE) return true;
  try { const p = await LocalNotifications.checkPermissions(); if (p.display === 'granted') return true; const r = await LocalNotifications.requestPermissions(); return r.display === 'granted'; } catch { return false; }
}
// Devuelve el JSON del script o lanza un Error con una explicación clara de lo que respondió Google
async function pedirCorreo(url) {
  let status = 0, data;
  try {
    if (NATIVE) {
      const r = await CapacitorHttp.get({ url, responseType: 'text', headers: { Accept: 'application/json' } });
      status = r.status; data = r.data;
    } else { const r = await fetch(url); status = r.status; data = await r.text(); }
  } catch (e) { throw new Error('Sin conexión con Google (' + ((e && e.message) || 'error de red') + ')'); }
  if (data && typeof data === 'object') return data;
  const txt = String(data || '');
  try { return JSON.parse(txt); } catch {}
  if (/doGet/i.test(txt)) throw new Error('El script no tiene la función doGet: pega el código completo, guarda y crea una implementación nueva.');
  if (/accounts\.google|ServiceLogin|Iniciar sesi|Sign in/i.test(txt)) throw new Error('Google pide iniciar sesión: en la implementación, "Quién tiene acceso" debe ser "Cualquier persona" (no "con cuenta de Google").');
  if (/permiso|permission|autoriz|authoriz/i.test(txt)) throw new Error('El script no está autorizado: en el editor ejecuta "instalar" y acepta los permisos.');
  if (status === 404) throw new Error('Google no encontró ese enlace (404). Copia de nuevo la URL que termina en /exec.');
  const t = txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
  throw new Error(`Google respondió ${status || ''} ${t || 'sin datos'}`.trim());
}
let correoBusy = false;
async function syncCorreo(force) {
  const c = correoCfg();
  if (!conCorreo(c) || !S || correoBusy) return null;
  if (c.modo === 'imap' && !NATIVE) return null;
  if (!force && c.last && Date.now() - c.last < 60 * 1000) return null;
  correoBusy = true;
  try {
    let r;
    if (c.modo === 'imap') {
      try { const x = await Jym.mailFetch({ desde: c.desde || 0, remitentes: remitentesExtra(c) }); r = { ok: true, items: x.items || [] }; }
      catch (e) { throw new Error(errMail(e)); }
    } else {
      const sep = c.url.includes('?') ? '&' : '?';
      r = await pedirCorreo(`${c.url}${sep}desde=${c.desde || 0}`);
    }
    if (!r || !r.ok) { setCorreo({ ...c, last: Date.now(), err: r && r.error === 'clave' ? 'El enlace no es válido. Cópialo de nuevo desde el script.' : 'No se pudo leer el correo' }); return null; }
    const items = r.items || [];
    const n = ingest(items);
    const desde = Math.max(c.desde || 0, ...items.map((i) => i.ts));
    setCorreo({ ...c, desde, last: Date.now(), err: '' });
    correoNativo();
    if (items.length) { save(); updateBadge(); if (tab === 'inicio' || tab === 'movs') render(); }
    return n;
  } catch (e) {
    setCorreo({ ...c, last: Date.now(), err: (e && e.message) || 'Sin conexión o el enlace no respondió' });
    return null;
  } finally { correoBusy = false; }
}

// En un traslado detectado por las dos puntas se muestra solo la salida
const pendientes = () => (S.detectados || []).filter((d) => d.estado === 'pendiente' && !(d.par && d.p.dir === 'in' && (S.detectados.find((x) => x.id === d.par) || {}).estado === 'pendiente')).sort((a, b) => b.ts - a.ts);
const parDe = (d) => d.par && (S.detectados || []).find((x) => x.id === d.par);
function detectRow(d) {
  const p = d.p || {};
  return `<button class="row" data-det="${d.id}"><div class="dot ${p.dir === 'in' ? 'in' : 'out'}">${esc(initials(d.app))}</div>
    <div class="t"><b>${esc(parDe(d) ? `Traslado a ${parDe(d).p.cuenta || parDe(d).app}` : (p.comercio || d.title || d.app))}</b><span>${esc([d.app, p.cuenta || (p.last4 ? '*' + p.last4 : ''), fdate(p.fecha)].filter(Boolean).join(' · '))}</span></div>
    <div class="v num ${p.dir === 'in' ? 'in' : 'out'}">${p.dir === 'in' ? '+' : '-'}${money(p.monto)}</div></button>`;
}
function bandejaSheet() {
  const l = pendientes();
  openSheet(`<h3>Por clasificar</h3><p class="sub">Avisos de tus bancos (correo, compartidos o pegados). Tócalos para registrarlos.</p>
    <div class="panel" style="padding:0 12px">${l.map(detectRow).join('') || '<div class="empty"><b>Todo clasificado</b>No hay movimientos pendientes.</div>'}</div>
    ${l.length > 1 ? '<button class="btn ghost block" id="ignall" style="margin-top:12px">Ignorar todos</button>' : ''}`, (el) => {
    $$('[data-det]', el).forEach((b) => (b.onclick = () => clasificar(b.dataset.det)));
    if ($('#ignall', el)) $('#ignall', el).onclick = () => { if (!confirm('¿Ignorar todos los pendientes?')) return; l.forEach((d) => (d.estado = 'ignorado')); save(); closeSheet(); render(); };
  });
}
// ---------- Aviso del banco ↔ gasto programado ----------
// Si un pago detectado (correo, aviso compartido o factura) coincide con un gasto programado pendiente
// por valor (o por nombre y valor parecido) y fecha cercana, se registran como un solo pago.
const palabras = (x) => new Set(String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4));
function progParaAviso(d) {
  const p = d.p || {};
  if (p.dir !== 'out' || !p.monto) return null;
  const f = p.fecha || today();
  const nom = palabras([p.comercio, d.title, p.texto].join(' '));
  let best = null, bestScore = 0;
  for (const pr of S.programados || []) {
    if (!pr.activo) continue;
    for (const o of occurrences(pr, addDays(f, 20))) {
      if (o.st.pagadoId || o.st.omitida) continue;
      const dias = Math.abs((new Date(o.pago) - new Date(f)) / 864e5);
      if (dias > 20) continue;
      const v = +pr.valor || 0, dv = Math.abs(p.monto - v);
      const montoOk = dv <= Math.max(1000, v * 0.02), montoCerca = v && dv <= v * 0.15;
      const tn = (S.terceros.find((t) => t.id === pr.h) || {}).n;
      const comun = [...palabras([pr.nombre, pr.i, pr.e, tn].join(' '))].some((w) => nom.has(w));
      if (!(montoOk || (comun && montoCerca))) continue;
      const score = (montoOk ? 3 : 0) + (comun ? 2 : 0) - dias / 20;
      if (score > bestScore) { bestScore = score; best = { pid: pr.id, key: o.key }; }
    }
  }
  return best;
}
const progDe = (d) => {
  if (!d || !d.prog) return null;
  const pr = (S.programados || []).find((x) => x.id === d.prog.pid);
  const o = pr && occurrences(pr, addDays(today(), 400)).find((x) => x.key === d.prog.key);
  return pr && o && !o.st.pagadoId && !o.st.omitida ? { p: pr, o } : null;
};
// Aviso pendiente que corresponde a un pago programado que se acaba de registrar
function avisoDePago(pid, key, valor, fecha, medio) {
  return (S.detectados || []).find((d) => d.estado === 'pendiente' && d.p && d.p.dir === 'out' && (
    (d.prog && d.prog.pid === pid && d.prog.key === key) ||
    (Math.abs(d.p.monto - valor) <= Math.max(1000, valor * 0.02) && Math.abs((new Date(d.p.fecha || today()) - new Date(fecha)) / 864e5) <= 4 && (!d.p.cuenta || !medio || d.p.cuenta === medio))));
}

const TIPOS_CLAS = [['gasto', 'Gasto', 'Compra o pago de un servicio'], ['activo', 'Activo', 'Compra de un bien: celular, moto…'], ['pagotc', 'Pago de pasivo', 'Pago a tarjeta o deuda'], ['traslado', 'Traslado', 'Entre tus cuentas o retiro'], ['ingreso', 'Ingreso', 'Te pagaron o te transfirieron'], ['avance', 'Avance', 'Avance de tarjeta de crédito'], ['cartera', 'Pago o cobro de cartera', 'Abono a una cuenta por pagar o por cobrar']];
function clasificar(id) {
  const d = (S.detectados || []).find((x) => x.id === id); if (!d) return pendientes().length ? bandejaSheet() : null;
  const p = d.p || {};
  if (d.estado === 'registrado') { const m = S.movs.find((x) => x.id === d.movId); return m ? movDetail(m.id) : toast('Ya se registró'); }
  openSheet(`<h3>${p.dir === 'in' ? '+' : '-'}${money(p.monto)}</h3><p class="sub">${esc(d.app)} · ${fdate(p.fecha, true)}</p>
    <div class="panel pad" style="background:var(--fog);margin-bottom:14px;font-size:.88rem;color:var(--ink-2)">${esc(p.texto)}</div>
    ${parDe(d) ? `<div class="verdict good" style="margin:0 0 12px">Parece un traslado entre tus cuentas: sale de ${esc(p.dir === 'out' ? p.cuenta : parDe(d).p.cuenta) || '—'} y llega a ${esc(p.dir === 'out' ? parDe(d).p.cuenta : p.cuenta) || '—'}.</div>` : ''}${p.factura && p.factura.revisar ? '<div class="verdict bad" style="margin:0 0 12px">Revisa el valor: no pude confirmar que el total cuadre con el subtotal, los impuestos o el pago.</div>' : ''}${p.factura ? `<div class="panel pad" style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><b style="font-size:.9rem">Productos</b>${NATIVE || !(p.factura.items || []).length ? `<button class="link" id="clprod">${(p.factura.items || []).length ? 'Volver a leer' : 'Leer productos con una foto'}</button>` : ''}</div><p class="hint" style="margin:6px 0 0">${(p.factura.items || []).length ? esc(p.factura.items.join(', ')) : 'El código QR no trae los productos. Toma una foto de la factura para agregarlos al detalle, o escríbelos al registrar.'}</p>${d.leido ? '<button class="link" id="clleido" style="margin-top:8px">Ver texto leído</button>' : ''}</div>` : ''}<div class="kv" style="margin-bottom:14px"><span>Cuenta o tarjeta</span><b>${esc(p.cuenta || (p.last4 ? 'termina en ' + p.last4 + ' (sin vincular)' : 'no identificada'))}</b>${p.comercio ? `<span>Comercio o persona</span><b>${esc(p.comercio)}</b>` : ''}</div>
    <div class="sec-h"><h2>¿Qué fue?</h2></div>
    ${progDe(d) ? `<div class="panel" style="padding:0 12px;margin-bottom:10px;border:1.5px solid var(--cobalt)"><button class="row" data-cl="prog"><div class="t"><b>Pago de ${esc(progDe(d).p.nombre)} <i class="pill green" style="font-style:normal;margin-left:6px">programado</i></b><span>${money(progDe(d).p.valor)} · vence ${fdate(progDe(d).o.pago, true)}. Lo registra como pagado y no se repite.</span></div><span class="link">›</span></button></div>` : ''}
    <div class="panel" style="padding:0 12px">${TIPOS_CLAS.map(([k, l, s]) => `<button class="row" data-cl="${k}"><div class="t"><b>${l}${k === p.tipo && !progDe(d) ? ' <i class="pill green" style="font-style:normal;margin-left:6px">sugerido</i>' : ''}</b><span>${s}</span></div><span class="link">›</span></button>`).join('')}</div>
    <div class="actions"><button class="btn ghost" id="clign">Ignorar</button><button class="btn ghost" id="clx">Después</button></div>`, (el) => {
    $('#clx', el).onclick = closeSheet;
    if ($('#clprod', el)) $('#clprod', el).onclick = () => productosConFoto(d);
    if ($('#clleido', el)) $('#clleido', el).onclick = () => openSheet(`<h3>Texto leído de la factura</h3><p class="sub">Así quedó la factura después de leerla. Si algún dato salió mal, puedes copiarlo y enviarlo para mejorar el lector.</p><pre class="leido">${esc(d.leido)}</pre><button class="btn block" id="lfcp">Copiar texto leído</button><button class="btn ghost block" id="lfback" style="margin-top:8px">Volver</button>`, (e2) => { $('#lfcp', e2).onclick = () => copiar(d.leido); $('#lfback', e2).onclick = () => clasificar(d.id); });
    $('#clign', el).onclick = () => { d.estado = 'ignorado'; const pr = parDe(d); if (pr && pr.estado === 'pendiente') pr.estado = 'ignorado'; save(); closeSheet(); render(); toast('Movimiento ignorado'); };
    $$('[data-cl]', el).forEach((b) => (b.onclick = () => {
      const k = b.dataset.cl, desc = [p.comercio, `(aviso ${d.app})`].filter(Boolean).join(' ');
      if (k === 'prog') { const x = progDe(d); return payAsk(x.p.id, x.o.key, true, { medio: p.cuenta, valor: Math.round(p.monto * 100) / 100, fecha: p.fecha, detId: d.id }); }
      let base = { n: Math.round(p.monto * 100) / 100, f: p.fecha, m: desc, _det: d.id };
      if (p.factura) {
        // Factura: subtotal, IVA (5 % o 19 % según la proporción) e impoconsumo por separado
        const fc = p.factura, sub = Math.round((p.monto - (fc.iva || 0) - (fc.impoconsumo || 0)) * 100) / 100 || p.monto, iva5 = fc.iva && sub && fc.iva / sub < 0.1; // valor = total pagado − impuestos (ya descuenta el descuento e incluye la propina)
        const tN = terceroPorNit(fc.nit);
        base = { n: sub, o: iva5 ? fc.iva : 0, p: iva5 ? 0 : fc.iva || 0, r: fc.impoconsumo || 0, f: fc.fecha || p.fecha, m: detalleFactura(fc) || (fc.nit ? 'Factura NIT ' + fc.nit : 'Factura'), i: tN ? tN.n : /^NIT /.test(p.comercio) ? '' : p.comercio, ...(tN ? { h: tN.id } : {}), _det: d.id };
      }
      if (k === 'activo') return compraActivoForm({ valor: Math.round(p.monto), fecha: p.fecha, medio: p.cuenta, desc: p.factura ? ((p.factura.items || [])[0] || p.comercio) : p.comercio, _det: d.id });
      if (k === 'pagotc') return movForm(null, 'pagotc', p.tarjeta ? 'CUOTA ' + p.tarjeta : '', { ...base, g: p.cuenta && !cards().some((c) => c.name === p.cuenta) ? p.cuenta : '' });
      if (k === 'avance') return movForm(null, 'avance', p.cuenta && cards().some((c) => c.name === p.cuenta) ? 'AVANCE ' + p.cuenta : '', base);
      if (k === 'traslado') {
        const par = parDe(d);
        if (par) { const sal = p.dir === 'out' ? p : par.p, ent = p.dir === 'out' ? par.p : p; return movForm(null, 'traslado', ent.cuenta || '', { ...base, g: sal.cuenta || '' }); }
        return movForm(null, 'traslado', /retiro/i.test(p.texto) ? 'EFECTIVO' : p.dir === 'in' ? p.cuenta : '', { ...base, g: p.dir === 'in' ? '' : p.cuenta });
      }
      if (k === 'ingreso') return movForm(null, 'ingreso', '', { ...base, g: p.cuenta });
      if (k === 'cartera') return movForm(null, p.dir === 'in' ? 'ingreso' : 'gasto', '', { ...base, g: p.cuenta, t: CART });
      return movForm(null, 'gasto', '', { ...base, g: p.cuenta });
    }));
  });
}
function marcarDetectado(detId, movId) {
  const d = (S.detectados || []).find((x) => x.id === detId); if (!d) return;
  d.estado = 'registrado'; d.movId = movId;
  for (const x of S.detectados) if (x.de === detId) x.estado = 'duplicado';
  const fc = d.p && d.p.factura, mv = S.movs.find((x) => x.id === movId);
  if (fc && fc.nit && mv && mv.i) { S.facNits = S.facNits || {}; S.facNits[fc.nit] = mv.i; }
  // Si el tercero se acaba de crear con el nombre de la factura, queda con el NIT de la factura como identificación
  if (fc && fc.nit && mv && mv.h && !terceroPorNit(fc.nit)) {
    const t = S.terceros.find((x) => x.id === mv.h);
    if (t && /^T/.test(t.id) && S.movs.filter((x) => x.h === t.id).length === 1) {
      const [b, dv] = String(fc.nit).split('-'); t.id = nitBase(b); if (dv) t.dv = dv; t.per = t.per || 'P.J'; t.tipo = t.tipo || 'Proveedor'; mv.h = t.id;
    }
  }
  const par = parDe(d);
  if (par && par.estado === 'pendiente') { par.estado = 'registrado'; par.movId = movId; }
}
async function revisarDetectados(abrir) {
  const r = await importDetected(); if (!r) return;
  updateBadge();
  if (r.launch) { const go2 = () => clasificar(r.launch); locked ? onUnlock.push(go2) : go2(); }
  else if (abrir !== false && r.nuevos && tab === 'inicio') render();
}
function agregarAviso(texto, app = 'Pegado') {
  const it = { id: 'p' + Date.now().toString(36), ts: Date.now(), pkg: 'pegado', app, title: '', text: texto };
  const pre = { p: parseAviso(it, moneyAcc(), S.esperando, S.settings.nombre), ts: it.ts };
  if ((S.detectados || []).some((x) => x.estado !== 'ignorado' && x.estado !== 'duplicado' && esDuplicado(x, pre)) && !confirm('Parece el mismo movimiento de un aviso anterior. ¿Registrarlo de todas formas?')) return;
  ingest([it]);
  const d = S.detectados.find((x) => x.id === it.id); if (!d) return toast('No encontré un valor en el texto');
  if (d.estado === 'duplicado') d.estado = 'pendiente';
  save(); updateBadge(); clasificar(d.id);
}
function pegarAvisoSheet() {
  openSheet(`<h3>Registrar desde un aviso</h3><p class="sub">Pega el texto del SMS, correo o aviso de tu banco. La app saca el valor, la tarjeta y el comercio.</p>
    <label class="f"><textarea id="tt" rows="5" placeholder="Bancolombia le informa Compra por $45.900,00 en EXITO… T.Cred *9976"></textarea></label>
    <button class="btn block" id="tgo">Continuar</button>`, (s2) => {
    $('#tgo', s2).onclick = () => {
      const v = $('#tt', s2).value.trim();
      if (!parseAviso({ title: '', text: v, ts: Date.now(), app: '' }, moneyAcc(), null, S.settings.nombre).monto) return toast('No encontré un valor en el texto');
      agregarAviso(v);
    };
  });
}
async function renderDeteccion(el) {
  const c = correoCfg();
  const on = conCorreo(c);
  const quien = c.modo === 'imap' ? `Conectado como <b>${esc(c.email)}</b>.` : 'Conectado con el script de Google.';
  const estado = on
    ? `<div class="verdict ${c.err ? 'bad' : 'good'}" style="margin:0 0 10px">${c.err ? esc(c.err) : quien}${c.last ? ` Última revisión: ${new Date(c.last).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}</div>`
    : '<p class="hint" style="margin:0 0 10px">Conecta el correo donde te llegan las alertas de tus bancos (compras, pagos, transferencias y dinero recibido). Los movimientos aparecen solos en "Por clasificar" y, si quieres, JyM te avisa con una notificación.</p>';
  el.innerHTML = `<div class="panel pad">
    <h3 style="margin:0 0 8px;font-size:1rem">Correo de tus bancos</h3>${estado}
    ${on && NATIVE ? `<label class="f" style="margin-bottom:10px"><span>Notificarme cuando llegue un movimiento</span><select id="cmin">${[[15, 'Sí, revisar cada 15 minutos'], [30, 'Sí, cada 30 minutos'], [60, 'Sí, cada hora'], [0, 'No, solo al abrir la app']].map(([v, l]) => `<option value="${v}" ${minCorreo(c) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
    ${on ? `<button class="btn soft block" id="csync">Revisar correos ahora</button>
      ${c.modo === 'imap' ? '<button class="btn ghost block" id="cextra" style="margin-top:8px">Otros bancos o remitentes</button><button class="btn ghost block" id="cmail" style="margin-top:8px">Cambiar de correo</button><button class="btn ghost block danger" id="cout" style="margin-top:8px">Cerrar sesión del correo</button>'
        : '<button class="btn ghost block" id="cmail" style="margin-top:8px">Cambiar a correo y contraseña de aplicación</button><button class="btn ghost block" id="cconf" style="margin-top:8px">Cambiar enlace o desconectar el script</button>'}`
      : `<button class="btn block" id="cmail">Conectar mi correo</button>
      <button class="btn ghost block" id="cconf" style="margin-top:8px">Usar un script de Google (avanzado)</button>`}
    </div>
    <div class="panel pad" style="margin-top:12px">
    <h3 style="margin:0 0 8px;font-size:1rem">Compartir o pegar un aviso</h3>
    <p class="hint" style="margin:0 0 12px">Para un SMS o aviso que no llegue al correo: ábrelo, toca <b>Compartir</b> y elige <b>JyM Contable</b>, o copia el texto y pégalo aquí.</p>
    <button class="btn soft block" id="dpaste">Pegar un aviso</button>
    <button class="btn ghost block" id="dhist" style="margin-top:8px">Ver historial</button></div>`;
  if ($('#csync', el)) $('#csync', el).onclick = async () => { toast('Revisando correos…'); const n = await syncCorreo(true); const c2 = correoCfg(); toast(c2.err ? c2.err : n ? `${n} movimiento${n === 1 ? '' : 's'} nuevo${n === 1 ? '' : 's'}` : 'No hay correos nuevos'); renderDeteccion(el); };
  if ($('#cmin', el)) $('#cmin', el).onchange = async (ev) => { const m = +ev.target.value; if (m && !(await permisoNotif())) { toast('Activa las notificaciones de JyM en los ajustes del celular'); } setCorreo({ ...correoCfg(), min: m }); correoNativo(); toast(m ? `Te avisaré cada vez que llegue un movimiento (revisión cada ${m === 60 ? 'hora' : m + ' min'})` : 'Solo se revisará al abrir la app'); };
  if ($('#cconf', el)) $('#cconf', el).onclick = () => correoSheet(() => renderDeteccion(el));
  if ($('#cmail', el)) $('#cmail', el).onclick = () => mailSheet(() => renderDeteccion(el));
  if ($('#cout', el)) $('#cout', el).onclick = () => cerrarCorreo(() => renderDeteccion(el));
  if ($('#cextra', el)) $('#cextra', el).onclick = () => extraSheet(() => renderDeteccion(el));
  $('#dpaste', el).onclick = pegarAvisoSheet;
  $('#dhist', el).onclick = () => { const l = [...(S.detectados || [])].sort((a, b) => b.ts - a.ts).slice(0, 80);
    openSheet(`<h3>Historial</h3><p class="sub">Últimos avisos recibidos.</p><div class="panel" style="padding:0 12px">${l.map((d) => detectRow(d).replace('</b><span>', `</b><span>${{ pendiente: 'Por clasificar', registrado: 'Registrado', ignorado: 'Ignorado', duplicado: 'Aviso repetido' }[d.estado]} · `)).join('') || '<div class="empty">Aún no hay avisos</div>'}</div>`, (s2) => $$('[data-det]', s2).forEach((b) => (b.onclick = () => clasificar(b.dataset.det)))); };
}
// Conexión directa al buzón con contraseña de aplicación (sirve para cualquier usuario)
let mailTmp = '';
const refrescarDet = () => { const box = $('#detBox'); if (box) renderDeteccion(box); if (W && W.paso === 4) renderOnb(); };
function mailSheet(done) {
  if (!NATIVE) return toast('Disponible en la app instalada en el celular');
  const c = correoCfg();
  openSheet(`<h3>Conectar mi correo</h3><p class="sub">JyM lee solo los correos de tus bancos, directamente desde este celular. Tu contraseña queda guardada cifrada aquí y no se envía a ningún otro lugar.</p>
    <label class="f">Correo donde te llegan las alertas<input id="me" type="email" inputmode="email" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="tucorreo@gmail.com" value="${esc(mailTmp || (c.modo === 'imap' ? c.email || '' : ''))}"></label>
    <label class="f">Contraseña de aplicación<input id="mp" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="16 letras, p. ej. abcd efgh ijkl mnop">
      <span class="hint">No es la contraseña normal de tu correo. <a href="#" id="mhelp">¿Cómo la creo?</a></span></label>
    <details style="margin:-4px 0 12px"><summary class="hint">Servidor (opcional, solo para correos de empresa)</summary>
      <label class="f" style="margin-top:8px">Servidor IMAP<input id="mh" autocapitalize="off" spellcheck="false" placeholder="imap.tuempresa.com" value="${esc(c.modo === 'imap' && c.hostManual ? c.host || '' : '')}"></label></details>
    <label class="f">¿Desde cuándo traer correos?<select id="cdes"><option value="0">Solo los nuevos, desde ahora</option><option value="1">Desde ayer</option><option value="3">Últimos 3 días</option><option value="7">Últimos 7 días</option></select></label>
    <p class="hint">Si ya registraste a mano los movimientos de esos días, elige "Solo los nuevos" para no repetirlos.</p>
    <div class="verdict bad" id="cerr" hidden style="margin:0 0 10px;word-break:break-word"></div>
    <button class="btn block" id="mok">Conectar</button>`, (el) => {
    const err = (m) => { const box = $('#cerr', el); box.hidden = false; box.textContent = m; };
    $('#mhelp', el).onclick = (ev) => { ev.preventDefault(); mailTmp = $('#me', el).value; ayudaClaveApp(mailTmp); };
    $('#mok', el).onclick = async () => {
      const email = $('#me', el).value.trim().toLowerCase(), pass = $('#mp', el).value.replace(/\s+/g, ''), host = $('#mh', el).value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err('Escribe un correo válido.');
      if (/@(outlook|hotmail|live)\./.test(email) && !host) return err('Outlook y Hotmail ya no permiten contraseñas de aplicación para leer el correo. Usa un Gmail, Yahoo o iCloud donde te lleguen las alertas, o el script de Google.');
      if (pass.length < 8) return err('Pega la contraseña de aplicación que creaste (en Gmail son 16 letras).');
      const b = $('#mok', el); b.disabled = true; b.textContent = 'Conectando…'; $('#cerr', el).hidden = true;
      try {
        const r = await Jym.mailConnect({ email, password: pass, host });
        const dias = +$('#cdes', el).value;
        const desde = dias === 0 ? Date.now() : Date.now() - dias * 864e5;
        const prev = correoCfg();
        setCorreo({ modo: 'imap', email: r.email, host: r.host, hostManual: !!host, desde: prev.modo === 'imap' && prev.email === r.email ? prev.desde : desde, min: prev.min, extra: prev.extra, last: 0, err: '' });
        await permisoNotif(); correoNativo({ reset: correoCfg().desde });
        mailTmp = ''; closeSheet(); toast('Correo conectado'); await syncCorreo(true); refrescarDet();
      } catch (e) { b.disabled = false; b.textContent = 'Conectar'; err(errMail(e)); }
    };
  });
}
function ayudaClaveApp(email) {
  const d = (String(email).split('@')[1] || 'gmail.com').toLowerCase();
  const yahoo = /yahoo|ymail|rocketmail/.test(d), icloud = /icloud|me\.com|mac\.com/.test(d);
  const url = yahoo ? 'https://login.yahoo.com/account/security' : icloud ? 'https://account.apple.com' : 'https://myaccount.google.com/apppasswords';
  const pasos = yahoo
    ? '<li>Entra a la seguridad de tu cuenta de Yahoo.</li><li>Toca <b>Generar contraseña de aplicación</b>, ponle de nombre "JyM" y cópiala.</li>'
    : icloud
      ? '<li>Entra a tu cuenta de Apple → <b>Inicio de sesión y seguridad</b>.</li><li>Toca <b>Contraseñas específicas de app</b>, crea una llamada "JyM" y cópiala.</li>'
      : '<li>Tu cuenta de Google debe tener la <b>verificación en dos pasos</b> activada (Seguridad → Verificación en dos pasos).</li><li>Abre <b>Contraseñas de aplicaciones</b> con el botón de abajo.</li><li>Escribe de nombre "JyM Contable" y toca <b>Crear</b>.</li><li>Copia las 16 letras que aparecen (con o sin espacios) y pégalas en JyM.</li>';
  openSheet(`<h3>Crear una contraseña de aplicación</h3><p class="sub">Es una contraseña especial que solo sirve para que una app lea tu correo. Puedes borrarla cuando quieras desde tu cuenta, y JyM dejará de tener acceso.</p>
    <ol class="steps" style="padding-left:20px;line-height:1.55;color:var(--ink-2)">${pasos}</ol>
    <button class="btn block" id="hgo">Abrir mi cuenta</button><button class="btn ghost block" id="hback" style="margin-top:8px">Volver</button>`, (el) => {
    $('#hgo', el).onclick = () => openUrl(url);
    $('#hback', el).onclick = () => mailSheet();
  });
}
function cerrarCorreo(done) {
  const c = correoCfg();
  if (!confirm(`¿Cerrar sesión de ${c.email || 'tu correo'}? JyM borra de este celular el correo y la contraseña de aplicación y deja de revisar. Los movimientos ya traídos se conservan.`)) return;
  (NATIVE ? Jym.mailDisconnect() : Promise.resolve()).catch(() => {}).finally(() => {
    localStorage.removeItem(CORREO_KEY);
    toast('Sesión del correo cerrada'); refrescarDet();
  });
}
function extraSheet(done) {
  const c = correoCfg();
  openSheet(`<h3>Otros bancos o remitentes</h3><p class="sub">JyM ya reconoce Bancolombia, BBVA, Nequi, Daviplata, Davivienda, Bre-B, Banco de Bogotá, Occidente, Popular, AV Villas, Colpatria, Itaú, Falabella, Caja Social, Lulo, Nu, RappiPay, Movii, Dale, Agrario y otros. Si tu banco no aparece, escribe una palabra de la dirección que envía las alertas.</p>
    <label class="f">Remitentes adicionales (separados por coma)<input id="xr" autocapitalize="off" spellcheck="false" placeholder="ej: mibanco, alertas@cooperativa.com" value="${esc(c.extra || '')}"></label>
    <button class="btn block" id="xok">Guardar</button>`, (el) => {
    $('#xok', el).onclick = () => { setCorreo({ ...correoCfg(), extra: $('#xr', el).value.trim() }); correoNativo(); closeSheet(); toast('Guardado'); done && done(); };
  });
}
function correoSheet(done) {
  const c = correoCfg();
  const [base0, k0] = (c.url || '').split(/[?&]k=/);
  openSheet(`<h3>Conectar el correo</h3><p class="sub">Quedan guardados solo en este celular.</p>
    <label class="f">URL de la aplicación web<textarea id="curl" rows="3" placeholder="https://script.google.com/macros/s/…/exec">${esc(base0 || '')}</textarea>
      <span class="hint">En el script: Implementar → Gestionar implementaciones → la implementación activa (no la de prueba) → copiar URL. Termina en /exec.</span></label>
    <label class="f">Clave<input id="ckey" value="${esc(k0 || '')}" placeholder="La que muestra instalar en el registro" autocapitalize="off" autocomplete="off" spellcheck="false"></label>
    ${c.url ? '' : `<label class="f">¿Desde cuándo traer correos?<select id="cdes"><option value="0">Solo los nuevos, desde ahora</option><option value="1">Desde ayer</option><option value="3">Últimos 3 días</option><option value="7">Últimos 7 días</option></select></label>
    <p class="hint">Si ya registraste a mano los movimientos de esos días, elige "Solo los nuevos" para no repetirlos.</p>`}
    <div class="verdict bad" id="cerr" hidden style="margin:0 0 10px;word-break:break-word"></div>
    <button class="btn block" id="cok">Probar y guardar</button>
    ${c.url ? '<button class="btn ghost block" id="coff" style="margin-top:8px">Desconectar</button>' : ''}`, (el) => {
    const err = (m) => { const box = $('#cerr', el); box.hidden = false; box.textContent = m; };
    $('#cok', el).onclick = async () => {
      let raw = $('#curl', el).value.replace(/\s+/g, '');
      let key = $('#ckey', el).value.replace(/\s+/g, '').replace(/^\??k=/, '');
      const mk = raw.match(/[?&]k=(\w+)/); if (mk) { if (!key) key = mk[1]; raw = raw.replace(/[?&]k=\w+.*/, ''); }
      raw = raw.replace(/[?#].*$/, '');
      if (!/^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[\w-]+\/(exec|dev)$/.test(raw)) return err('La URL debe ser como https://script.google.com/macros/s/…/exec');
      if (/\/dev$/.test(raw)) return err('Esa es la URL de prueba (/dev). Copia la de la implementación activa, que termina en /exec.');
      const id = raw.match(/macros\/s\/([\w-]+)\//)[1];
      if (!/^\w{20,}$/.test(key)) return err('Pega la clave que muestra "instalar" en el registro de ejecución.');
      const url = raw + '?k=' + key;
      const b = $('#cok', el); b.disabled = true; b.textContent = 'Probando…'; $('#cerr', el).hidden = true;
      try {
        const r = await pedirCorreo(url + '&desde=' + Date.now());
        if (!r || !r.ok) throw new Error(r && r.error === 'clave' ? 'La clave no coincide con la del script. Ejecuta "instalar" y copia la clave que aparece.' : 'Respuesta inesperada del script');
        const dias = $('#cdes', el) ? +$('#cdes', el).value : null;
        const desde = dias === null ? c.desde : dias === 0 ? Date.now() : Date.now() - dias * 864e5;
        if (NATIVE && c.modo === 'imap') await Jym.mailDisconnect().catch(() => {});
        setCorreo({ ...c, modo: 'script', email: '', url, desde, last: 0, err: '' });
        await permisoNotif(); correoNativo({ reset: desde || Date.now() });
        closeSheet(); toast('Correo conectado'); await syncCorreo(true); done && done();
      } catch (e) { b.disabled = false; b.textContent = 'Probar y guardar'; err(((e && e.message) || 'No hubo respuesta. Revisa tu conexión a internet e inténtalo de nuevo.') + (id.length < 60 && /sesi/.test((e && e.message) || '') ? ' Además, el código de esa URL es corto, como el de la implementación de prueba: en Gestionar implementaciones elige la implementación activa con número de versión.' : '')); }
    };
    if ($('#coff', el)) $('#coff', el).onclick = () => { if (!confirm('¿Desconectar el correo? Los movimientos ya traídos se conservan.')) return; localStorage.removeItem(CORREO_KEY); correoNativo({ url: '', minutos: 0 }); closeSheet(); toast('Correo desconectado'); done && done(); };
  });
}
function instruccionesCorreo() {
  openSheet(`<h3>Instalar el lector de correos</h3><p class="sub">Se hace una sola vez y queda en tu cuenta de Google. Es más cómodo desde un computador, pero también se puede en el celular con Chrome en "Sitio de escritorio".</p>
    <ol class="steps" style="padding-left:20px;line-height:1.55;color:var(--ink-2)">
      <li>Toca <b>Copiar código</b>.</li>
      <li>Abre <b>script.google.com</b> con la cuenta de Gmail donde te llegan las alertas → <b>Nuevo proyecto</b>. Borra lo que trae, pega el código y guarda (ícono de disquete). Ponle de nombre "JyM correo".</li>
      <li><b>Implementar → Nueva implementación</b> → engranaje → <b>Aplicación web</b>. Ejecutar como: <b>Yo</b>. Quién tiene acceso: <b>Cualquier persona</b>. Toca <b>Implementar</b>.</li>
      <li>Google pide autorizar: elige tu cuenta. Como el script es tuyo y no está publicado, dirá "Google no verificó esta app": toca <b>Configuración avanzada → Ir a JyM correo</b> → <b>Permitir</b>.</li>
      <li>Al terminar, Google muestra la <b>URL de la aplicación web</b> (termina en <b>/exec</b>). Cópiala. Si la cerraste, está en <b>Implementar → Gestionar implementaciones</b>, en la implementación activa (no en "Implementación de prueba").</li>
      <li>Arriba, en la lista de funciones, elige <b>instalar</b> y toca <b>Ejecutar</b>. En el registro aparece tu <b>clave</b>.</li>
      <li>Vuelve aquí → <b>Conectar el correo</b> → pega la URL y la clave.</li>
    </ol>
    <p class="hint">Activa en cada banco las alertas por correo de compras, transferencias y pagos. Si un banco usa un remitente distinto, crea en Gmail un filtro que le ponga la etiqueta <b>JyM</b> y también se leerá.</p>
    <button class="btn block" id="ccopy">Copiar código</button>
    <button class="btn ghost block" id="cshare" style="margin-top:8px">Compartir el código (para abrirlo en el computador)</button>`, (el) => {
    $('#ccopy', el).onclick = async () => { try { await navigator.clipboard.writeText(SCRIPT_CORREO); toast('Código copiado'); } catch { const t = document.createElement('textarea'); t.value = SCRIPT_CORREO; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); toast('Código copiado'); } };
    $('#cshare', el).onclick = async () => {
      if (!NATIVE) return toast('Disponible en la app instalada');
      try { const f = await Filesystem.writeFile({ path: 'jym-correo.gs.txt', data: SCRIPT_CORREO, directory: Directory.Cache, encoding: Encoding.UTF8 }); await Share.share({ title: 'Script JyM correo', files: [f.uri] }); } catch { toast('No se pudo compartir'); }
    };
  });
}
// Al volver de la app del banco después de "Pagar con esta tarjeta"
function preguntarPago() {
  const e = S && S.esperando; if (!e) return;
  if (Date.now() - e.ts > 30 * 60 * 1000) { S.esperando = null; save(); return; }
  if (Date.now() - e.ts < 8000) return;
  S.esperando = null; save();
  const go2 = () => openSheet(`<h3>¿Hiciste un pago con ${esc(e.acc)}?</h3><p class="sub">Regístralo ahora para no olvidarlo.</p>
    <div class="panel" style="padding:0 12px">
      <button class="row" data-pp="gasto"><div class="t"><b>Sí, registrar un gasto</b><span>Pagado con ${esc(e.acc)}</span></div><span class="link">›</span></button>
      <button class="row" data-pp="activo"><div class="t"><b>Sí, compré un activo</b><span>Celular, moto, equipo…</span></div><span class="link">›</span></button>
      <button class="row" data-pp="aviso"><div class="t"><b>Pegar el aviso del banco</b><span>Toma el valor y el comercio del texto</span></div><span class="link">›</span></button>
    </div><div class="actions"><button class="btn ghost block" id="ppno">No, no pagué</button></div>`, (el) => {
    $('#ppno', el).onclick = closeSheet;
    $$('[data-pp]', el).forEach((b) => (b.onclick = () => {
      const k = b.dataset.pp;
      if (k === 'activo') return compraActivoForm({ medio: e.acc });
      if (k === 'aviso') return pegarAvisoSheet();
      movForm(null, 'gasto', '', { g: e.acc, f: today() });
    }));
  });
  locked ? onUnlock.push(go2) : go2();
}

// ======================================================================
// PAGAR CON TARJETA Y VINCULACIÓN NFC
// ======================================================================
async function pagarCon(a) {
  if (!NATIVE) return toast('Disponible en la app instalada');
  const abrir = async (pkg) => {
    try { await Jym.openApp({ pkg }); S.esperando = { acc: a.name, ts: Date.now() }; save(); toast(`Al volver te pregunto por el pago`); }
    catch { toast('No se pudo abrir la app. Elige otra.'); elegirAppBanco(a, abrir); }
  };
  if (a.app) return abrir(a.app);
  elegirAppBanco(a, abrir);
}
async function elegirAppBanco(a, cb) {
  const { apps } = await Jym.listApps();
  openSheet(`<h3>¿Con qué app pagas con ${esc(a.name)}?</h3><p class="sub">Se abrirá cada vez que toques "Pagar". Puedes cambiarla en Ajustes → Medios de pago.</p>
    <div class="panel" style="padding:0 12px">${apps.sort((x, y) => (SUGERIDAS.test(y.label) - SUGERIDAS.test(x.label)) || x.label.localeCompare(y.label)).map((x) => `<button class="row" data-pk="${esc(x.pkg)}"><div class="t"><b>${esc(x.label)}</b><span>${SUGERIDAS.test(x.label) ? 'Sugerida' : ''}</span></div></button>`).join('')}</div>`, (el) => {
    $$('[data-pk]', el).forEach((b) => (b.onclick = () => { a.app = b.dataset.pk; a.appN = b.querySelector('b').textContent; save(); closeSheet(); cb && cb(a.app); }));
  });
}
async function leerNfc(cb) {
  if (!NATIVE) return toast('El NFC funciona en la app instalada');
  let st; try { st = await Jym.nfcStatus(); } catch { st = {}; }
  if (!st.available) return toast('Este celular no tiene NFC');
  if (!st.enabled) return toast('Activa el NFC en los ajustes rápidos del celular');
  openSheet(`<h3>Acerca la tarjeta</h3><p class="sub">Pon la tarjeta contra la parte de atrás del celular y no la muevas hasta que vibre. Solo se leen la franquicia y los últimos 4 dígitos; el número completo no se guarda.</p>
    <div class="nfcw"><div class="nfcr"></div><svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/></svg></div>
    <button class="btn ghost block" id="nx">Cancelar</button>`, (el) => { $('#nx', el).onclick = () => { Jym.stopCard().catch(() => {}); closeSheet(); }; });
  try { const r = await Jym.readCard(); closeSheet(); cb(r); }
  catch (e) { closeSheet(); toast(e.message || 'No se pudo leer la tarjeta'); }
}

// ---------- AJUSTES, RESPALDO Y ACTUALIZACIONES ----------
let latest = null;
async function checkUpdate(manual) {
  if (!REPO || REPO.includes('OWNER')) { if (manual) toast('El repositorio de actualizaciones aún no está configurado'); return null; }
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    const v = (j.tag_name || '').replace(/^v/, '');
    const apk = (j.assets || []).find((a) => a.name.endsWith('.apk'));
    latest = { v, url: apk ? apk.browser_download_url : j.html_url, notes: j.body || '' };
    if (manual) toast(newer(v, VERSION) ? `Hay una versión nueva: ${v}` : 'Tienes la última versión');
    return latest;
  } catch { if (manual) toast('No se pudo consultar. Revisa tu conexión.'); return null; }
}
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
function showUpdateBanner() {
  if (!NATIVE) return; // la versión web siempre está al día
  const el = $('#updBanner'); if (!el || !latest || !newer(latest.v, VERSION)) return;
  el.innerHTML = `<div class="banner"><p>Versión <b>${esc(latest.v)}</b> disponible<br><span style="opacity:.7">Tienes la ${VERSION}</span></p><button class="btn sm" id="updGo" style="background:var(--amber);color:var(--ink)">Actualizar</button></div>`;
  $('#updGo').onclick = () => openUrl(latest.url);
}
const openUrl = (url) => (NATIVE ? Browser.open({ url }) : window.open(url, '_blank'));
async function exportBackup() {
  const name = `jym-respaldo-${today()}.json`, data = JSON.stringify(S);
  if (NATIVE) {
    const w = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: 'Respaldo JyM Contable', files: [w.uri] });
  } else {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' })); a.download = name; a.click();
  }
}
async function renderAjustes() {
  let native = '';
  if (NATIVE) { try { const i = await CapApp.getInfo(); native = `${i.version} (compilación ${i.build})`; } catch {} }
  $('#app').innerHTML = back('Ajustes y versión') + `
    <section class="sec"><div class="panel pad"><div class="kv">
      <span>Versión de la app</span><b class="num">${VERSION}</b>
      ${native ? `<span>Versión instalada (Android)</span><b class="num">${esc(native)}</b>` : ''}
      <span>Última publicada</span><b class="num" id="lv">${latest ? esc(latest.v) : 'consultando…'}</b>
      <span>Movimientos guardados</span><b class="num">${S.movs.length}</b></div>
      <button class="btn soft block" id="chk" style="margin-top:14px">Buscar actualización</button></div></section>
    <section class="sec"><div class="sec-h"><h2>Parámetros</h2></div><div class="panel menu">
      <button class="row" data-par="par_grupos"><div class="t"><b>Grupos y conceptos</b><span>${S.params.grupos.length} grupos · clase NIIF de cada uno</span></div><span class="link">›</span></button>
      <button class="row" data-par="par_medios"><div class="t"><b>Medios de pago</b><span>${moneyAcc().length} cuentas, billeteras y tarjetas</span></div><span class="link">›</span></button>
      <button class="row" data-par="par_activos"><div class="t"><b>Activos fijos</b><span>${S.activos.length ? S.activos.length + ' registrados' : 'Celular, moto… con su depreciación'}</span></div><span class="link">›</span></button>
      <button class="row" data-par="cierre"><div class="t"><b>Comenzar año nuevo</b><span>Cerrar el año y pasar el resultado al patrimonio</span></div><span class="link">›</span></button></div></section>
    <section class="sec"><div class="sec-h"><h2>4x1000</h2></div><div id="gmfBox"></div></section>
    <section class="sec"><div class="sec-h"><h2>Seguridad</h2></div><div id="segBox"></div></section>
    <section class="sec"><div class="sec-h"><h2>Sincronizar entre celulares</h2></div><div id="syncBox"></div></section>
    <section class="sec"><div class="sec-h"><h2>Avisos de tus bancos</h2></div><div id="detBox"></div></section>
    <section class="sec"><div class="sec-h"><h2>Apariencia</h2></div><div class="panel pad">
      <label class="f" style="margin:0"><span>Modo noche</span><div class="seg" id="tema">${[['auto', 'Automático'], ['claro', 'Claro'], ['oscuro', 'Oscuro']].map(([k, l]) => `<button data-v="${k}" class="${S.settings.tema === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="hint">Automático sigue el modo claro u oscuro de tu celular.</div></label></div></section>
    <section class="sec"><div class="sec-h"><h2>Tus datos</h2></div><div class="panel pad">
      <p class="hint" style="margin:0 0 12px">Tus datos viven solo en este celular. Exporta un respaldo con frecuencia y guárdalo en OneDrive.</p>
      <div class="actions" style="margin:0"><button class="btn ghost" id="exp">Exportar respaldo</button><button class="btn ghost" id="imp">Restaurar respaldo</button></div>
      <button class="btn soft block" id="impc" style="margin-top:10px">Importar presupuesto y terceros</button>
      <p class="hint" style="margin:6px 0 0">Para el archivo <b>JyM-complemento</b>: agrega el presupuesto y completa el maestro de terceros sin tocar tus movimientos.</p>
      <button class="btn soft block" id="impp" style="margin-top:10px">Aplicar archivo de cambios</button>
      <p class="hint" style="margin:6px 0 0">Para los archivos <b>JyM-cambios</b> que te preparo: reclasificaciones y ajustes verificados.</p>
      ${localStorage.getItem('jym.backup.prepaquete') ? '<button class="btn ghost block" id="undop" style="margin-top:10px">Deshacer el último archivo de cambios</button>' : ''}</div></section>
    <section class="sec"><div class="sec-h"><h2>Tarjetas de crédito</h2></div><div class="panel pad">
      ${cards().map((c, i) => `<div class="two"><label class="f"><span>Cupo ${esc(c.name)}</span><input class="num" data-cupo="${i}" inputmode="numeric" value="${c.cupo}"></label>
        <label class="f"><span>Día de pago</span><input class="num" data-pagod="${i}" inputmode="numeric" value="${c.pago}"></label></div>`).join('')}
      <button class="btn soft block" id="savecup">Guardar cupos</button></div></section>
    <section class="sec"><label class="f"><span>Tu nombre</span><input id="nom" value="${esc(S.settings.nombre || '')}"></label></section>`;
  bindBack();
  $('#chk').onclick = async () => { await checkUpdate(true); $('#lv').textContent = latest ? latest.v : '—'; if (latest && newer(latest.v, VERSION)) openSheet(`<h3>Versión ${esc(latest.v)}</h3><p class="sub">Tienes la ${VERSION}. Descarga e instala la nueva APK; tus datos se conservan.</p><p style="white-space:pre-wrap;font-size:.9rem">${esc(latest.notes)}</p><button class="btn block" id="dl">Descargar e instalar</button>`, (el) => ($('#dl', el).onclick = () => openUrl(latest.url))); };
  $$('#tema [data-v]').forEach((b) => (b.onclick = () => { S.settings.tema = b.dataset.v; save(); applyTheme(); renderAjustes(); }));
  renderGmf($('#gmfBox')); renderSeguridad($('#segBox')); renderDeteccion($('#detBox')); renderSyncBox();
  $$('[data-par]').forEach((b) => (b.onclick = () => { if (b.dataset.par === 'cierre') return cierreSheet(); informe = b.dataset.par; render(); window.scrollTo(0, 0); }));
  $('#impp').onclick = () => pickFile(() => toast('Ese archivo es un respaldo completo. Usa "Restaurar respaldo".'));
  if ($('#undop')) $('#undop').onclick = deshacerPaquete;
  $('#impc').onclick = () => pickFile(() => toast('Ese archivo es un respaldo completo. Usa "Restaurar respaldo".'));
  $('#exp').onclick = () => exportBackup().catch(() => toast('No se pudo exportar'));
  $('#imp').onclick = () => pickFile((d) => { if (!confirm('Esto reemplaza los datos actuales del celular por los del archivo. ¿Continuar?')) return; initData(d); afterDataChange(); toast('Respaldo restaurado'); render(); });
  $('#savecup').onclick = () => {
    const cs = cards();
    $$('[data-cupo]').forEach((x) => (cs[+x.dataset.cupo].cupo = +x.value.replace(/\D/g, '') || 0));
    $$('[data-pagod]').forEach((x) => (cs[+x.dataset.pagod].pago = +x.value.replace(/\D/g, '') || cs[+x.dataset.pagod].pago));
    save(); toast('Cupos guardados');
  };
  $('#nom').onchange = (e) => { S.settings.nombre = e.target.value; save(); };
  if (!latest) checkUpdate(false).then(() => { const lv = $('#lv'); if (lv) lv.textContent = latest ? latest.v : 'sin conexión'; });
}

// ---------- Arranque ----------
// Animación de apertura (está en index.html para que se vea desde el primer instante): dura ~3 s y se salta tocándola
let gmfCorregidos = null;
function hideSplash() {
  const sp = document.getElementById('splash'); if (!sp) return;
  const quitar = () => { if (!sp.isConnected || sp.classList.contains('out')) return; sp.classList.add('out'); setTimeout(() => { sp.remove(); document.documentElement.classList.remove('cargando'); }, 320); };
  sp.addEventListener('click', quitar);
  const t0 = window.__splashT0 || Date.now();
  setTimeout(quitar, Math.max(0, 3050 - (Date.now() - t0)));
}
load();
applyTheme();
if (S) processDue();
render();
hideSplash();
if (gmfCorregidos) { save(); setTimeout(() => toast(`Se agregó el 4x1000 que faltaba en ${gmfCorregidos.n} movimiento${gmfCorregidos.n === 1 ? '' : 's'} (${money(gmfCorregidos.valor)})`), 3300); }
applySecure();
correoNativo();
  showLock(() => { revisarDetectados(); syncCorreo(true); });
setupNotifications().then(() => S && scheduleAll());
checkUpdate(false).then(() => tab === 'inicio' && showUpdateBanner());
// Versión web (iPhone): guarda la app para que abra sin internet y pide que el navegador no borre los datos
if (!NATIVE && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
if (!NATIVE && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if (S) setTimeout(() => syncNow(), 1500);
// Con la app abierta, revisa cada 5 segundos si el otro celular guardó algo (consulta liviana: solo el número de revisión)
setInterval(() => {
  const c = syncCfg();
  if (!S || !c.url || syncBusy || document.visibilityState !== 'visible' || !navigator.onLine) return;
  syncHttp(c, 'GET', 'rev').then((i) => { const b = syncBase(); if (i && i.ok && (!b || i.rev !== b.rev)) syncNow(); }).catch(() => {});
}, 5000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S) syncNow(); else if (document.visibilityState === 'hidden' && syncPend) { clearTimeout(syncT); syncNow(); } });
if (NATIVE) {
  CapApp.addListener('pause', () => { hiddenAt = Date.now(); });
  CapApp.addListener('resume', () => { lockOnResume(); if (S && processDue()) { render(); scheduleAll(); } else render(); revisarDetectados(); preguntarPago(); syncCorreo(); });
  Jym.addListener('detectTap', () => revisarDetectados()).catch?.(() => {});
  CapApp.addListener('backButton', () => {
    if (locked) return CapApp.minimizeApp();
    if (!$('#sheetWrap').hidden) return closeSheet();
    if (informe) { informe = null; return render(); }
    if (tab !== 'inicio') return go('inicio');
    CapApp.minimizeApp();
  });
}
window.__jym = { get S() { return S; }, initData, render, go, _t: { agregarAviso, ingest, syncCorreo, paqueteSheet, clasificar, payAsk, renderPresupuesto, finW: () => { W = null; }, syncNow, syncForm, syncCfg, save } };

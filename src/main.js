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
} from './engine.js';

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
function load() { try { S = JSON.parse(localStorage.getItem(KEY)); } catch { S = null; } }
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
function initData(seed) {
  S = {
    movs: seed.movs || [], terceros: seed.terceros || [], conceptos: seed.conceptos || {},
    accounts: seed.accounts || DEFAULT_ACCOUNTS, programados: seed.programados || [],
    settings: seed.settings || { desde: firstOfMonth(today()), hasta: lastOfMonth(today()), nombre: '' },
  };
  save();
}
const accNames = () => S.accounts.map((a) => a.name);
const banks = () => S.accounts.filter((a) => a.type === 'bank');
const cards = () => S.accounts.filter((a) => a.type === 'tc');

// ---------- Clasificación visual de un movimiento ----------
function kind(m) {
  const d = (m.d || '').toUpperCase(), t = (m.t || '').toUpperCase();
  if (t === CAUS) return 'cz';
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
$$('#tabbar [data-tab]').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
$('#fab').addEventListener('click', () => S && movForm());

function render() {
  if (!S) return renderWelcome();
  $('#tabbar').hidden = false;
  ({ inicio: renderHome, movs: renderMovs, prog: renderProg, mas: renderMas }[tab] || renderHome)();
  updateBadge();
}
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 2600); }

// ---------- Hoja inferior ----------
function openSheet(html, mount) {
  $('#sheet').innerHTML = html; $('#sheetWrap').hidden = false;
  $('#sheet').scrollTop = 0;
  mount && mount($('#sheet'));
}
function closeSheet() { $('#sheetWrap').hidden = true; $('#sheet').innerHTML = ''; }
$('#sheetWrap .scrim').addEventListener('click', closeSheet);

// ---------- Bienvenida / importación ----------
function renderWelcome() {
  $('#tabbar').hidden = true;
  $('#app').innerHTML = `<div class="welcome">
    <img src="/icon.svg" alt="" />
    <h1>Tu contabilidad, en el bolsillo.</h1>
    <p style="color:var(--ink-2);margin:0 0 26px">Carga el archivo de datos que exportamos de tu Excel <b>JyM Contables</b> para empezar con tus saldos, movimientos y terceros.</p>
    <button class="btn block" id="imp">Cargar archivo de datos</button>
    <button class="btn ghost block" id="blank" style="margin-top:10px">Empezar sin datos</button>
    <p class="hint" style="text-align:center;margin-top:18px">Versión ${VERSION}</p></div>`;
  $('#imp').onclick = () => pickFile((seed) => { initData(seed); afterDataChange(); toast('Datos cargados'); go('inicio'); });
  $('#blank').onclick = () => { initData({}); afterDataChange(); go('inicio'); };
}
function pickFile(cb) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => {
    try { const data = JSON.parse(await inp.files[0].text()); if (!Array.isArray(data.movs)) throw 0; cb(data); }
    catch { toast('El archivo no es un respaldo de JyM Contable'); }
  };
  inp.click();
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
function walletCard(b) {
  const light = ['#facc15', '#F5B83D', '#f59e0b'].includes((b.color || '').toLowerCase()) ? ' dark' : '';
  if (b.type === 'tc') {
    const used = Math.max(0, Math.min(1, (b.deuda || 0) / (b.cupo || 1)));
    return `<button class="wcard${light}" style="--c:${b.color}" data-acc="${esc(b.name)}">
      <div><div class="wn">${esc(b.name)}</div><div class="wk">Usar ${esc(b.usar || '')} · paga el ${b.pago}</div></div>
      <div><div class="wk">Deuda</div><div class="wv num">${money(b.deuda)}</div>
      <div class="bar"><i style="width:${(used * 100).toFixed(0)}%"></i></div>
      <div class="wk" style="margin-top:4px">Disponible ${money(b.saldo)} de ${money(b.cupo)}</div></div></button>`;
  }
  return `<button class="wcard${light}" style="--c:${b.color}" data-acc="${esc(b.name)}">
    <div><div class="wn">${esc(b.name)}</div><div class="wk">${esc(b.num || 'Cuenta')}</div></div>
    <div><div class="wk">Saldo</div><div class="wv num">${money(b.saldo)}</div></div></button>`;
}
function renderHome() {
  const { desde, hasta } = S.settings;
  const bal = balances(S.movs, S.accounts, desde, hasta);
  const liquido = bal.filter((b) => b.type === 'bank').reduce((a, b) => a + b.saldo, 0);
  const deuda = bal.filter((b) => b.type === 'tc').reduce((a, b) => a + b.deuda, 0);
  const p = pyg(S.movs, desde, hasta);
  const egresos = p.costos + p.gastos + p.financieros;
  const mx = Math.max(p.ingresos, egresos, 1);
  const pend = pendingBills();
  const ultimos = [...S.movs].filter((m) => m.f <= hasta).sort((a, b) => (b.f + b.id).localeCompare(a.f + a.id)).slice(0, 6);
  $('#app').innerHTML = `
    <div class="top"><div><h1>Hola${S.settings.nombre ? ', ' + esc(S.settings.nombre) : ''}</h1><p>${fdate(today(), true)}</p></div>${rangeChip()}</div>
    <div id="updBanner"></div>
    <section class="hero">
      <div class="lbl">Dinero disponible al ${fdate(hasta)}</div>
      <div class="big num"><small>COP</small>${money(liquido)}</div>
      <div class="split"><div>Deuda en tarjetas<b class="num neg">${money(deuda)}</b></div>
      <div>Patrimonio líquido<b class="num">${money(liquido - deuda)}</b></div></div>
    </section>
    <div class="wallet">${bal.map(walletCard).join('')}</div>
    ${pend.length ? `<section class="sec"><div class="sec-h"><h2>Facturas por confirmar</h2><button class="link" data-go="prog">Ver todas</button></div>${pend.slice(0, 3).map(billCard).join('')}</section>` : ''}
    <section class="sec"><div class="sec-h"><h2>Resultado del periodo</h2><button class="link" data-go="mas">Estado de resultados</button></div>
      <div class="flow">
        <div><div class="k">Ingresos</div><div class="q num" style="color:var(--in)">${money(p.ingresos)}</div><div class="meter"><i style="width:${(p.ingresos / mx * 100).toFixed(0)}%;background:var(--in)"></i></div></div>
        <div><div class="k">Costos y gastos</div><div class="q num" style="color:var(--out)">${money(egresos)}</div><div class="meter"><i style="width:${(egresos / mx * 100).toFixed(0)}%;background:var(--out)"></i></div></div>
      </div>
      <p class="hint" style="margin-top:8px">${p.neta >= 0 ? 'Utilidad' : 'Pérdida'} del periodo: <b class="num" style="color:${p.neta >= 0 ? 'var(--in)' : 'var(--out)'}">${money(p.neta)}</b></p>
    </section>
    <section class="sec"><div class="sec-h"><h2>Últimos movimientos</h2><button class="link" data-go="movs">Ver todos</button></div>
      <div class="panel">${ultimos.map(movRow).join('') || '<div class="empty"><b>Sin movimientos</b>Toca + para registrar el primero.</div>'}</div></section>`;
  bindRange(); bindCommon();
  $$('[data-acc]').forEach((b) => (b.onclick = () => accountSheet(b.dataset.acc)));
  showUpdateBanner();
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
    </div></div><div class="panel" style="padding:0">${ms.map(movRow).join('') || '<div class="empty">Sin movimientos en el periodo</div>'}</div>`, (el) => {
    $$('[data-mov]', el).forEach((x) => (x.onclick = () => movDetail(x.dataset.mov)));
  });
}

// ---------- MOVIMIENTOS ----------
let movQuery = '', movMonth = null;
function renderMovs() {
  movMonth = movMonth || S.settings.hasta.slice(0, 7);
  const months = [...new Set(S.movs.map((m) => m.f.slice(0, 7)))].sort().reverse();
  if (!months.includes(movMonth)) months.unshift(movMonth);
  const q = movQuery.toLowerCase();
  const list = S.movs.filter((m) => (q ? true : m.f.startsWith(movMonth)) && (!q || [m.d, m.e, m.g, m.i, m.m, String(Math.round(m.s))].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => (b.f + b.id).localeCompare(a.f + a.id)).slice(0, 400);
  const byDay = {};
  list.forEach((m) => (byDay[m.f] = byDay[m.f] || []).push(m));
  $('#app').innerHTML = `<div class="top"><div><h1>Movimientos</h1><p>${S.movs.length} registros</p></div>
      <select class="range" id="mm" aria-label="Mes">${months.map((m) => `<option value="${m}" ${m === movMonth ? 'selected' : ''}>${MES[+m.slice(5) - 1]} ${m.slice(0, 4)}</option>`).join('')}</select></div>
    <input class="search" id="mq" type="search" placeholder="Buscar concepto, tercero, cuenta o valor" value="${esc(movQuery)}">
    ${Object.entries(byDay).map(([d, ms]) => {
      const net = ms.reduce((a, m) => a + (kind(m) === 'in' ? m.s : kind(m) === 'out' ? -m.s : 0), 0);
      return `<div class="day"><span>${fdate(d, true)}</span><span class="num">${net ? money(net) : ''}</span></div><div class="panel">${ms.map(movRow).join('')}</div>`;
    }).join('') || '<div class="empty"><b>Nada por aquí</b>No hay movimientos con ese filtro.</div>'}`;
  $('#mm').onchange = (e) => { movMonth = e.target.value; renderMovs(); };
  const mq = $('#mq');
  mq.oninput = () => { movQuery = mq.value; clearTimeout(mq.t); mq.t = setTimeout(() => { renderMovs(); const n = $('#mq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 250); };
  bindCommon();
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
    <div class="actions"><button class="btn danger" id="del">Eliminar</button><button class="btn" id="ed">Editar</button></div>`, (el) => {
    $('#ed', el).onclick = () => movForm(m);
    $('#del', el).onclick = () => {
      if (!confirm('¿Eliminar este movimiento? No se puede deshacer.')) return;
      S.movs = S.movs.filter((x) => x.id !== id); save(); closeSheet(); render(); toast('Movimiento eliminado');
    };
  });
}

// ---------- Formulario de movimiento ----------
const PLANTILLAS = {
  gasto: { label: 'Gasto', d: 'GASTOS_VARIOS', t: PD },
  ingreso: { label: 'Ingreso', d: 'INGRESO', t: PD },
  pagotc: { label: 'Pago tarjeta', d: 'PASIVOS', t: PD, pre: 'CUOTA ' },
  avance: { label: 'Avance', d: 'PASIVOS', t: PD, pre: 'AVANCE ' },
  traslado: { label: 'Traslado', d: 'TRASLADO_DE_FONDOS', t: PD },
  prestamo: { label: 'Préstamo', d: 'PRESTAMOS', t: CAUS },
};
const GRUPOS = ['GASTOS_VARIOS', 'SERVICIOS_PUBLICOS', 'COSTOS_SERVICIOS', 'GASTOS_FINANCIEROS', 'SERVICIOS_GENERALES', 'INGRESO', 'PASIVOS', 'TRASLADO_DE_FONDOS', 'PRESTAMOS'];
function conceptosDe(d) {
  const base = S.conceptos[d] || [];
  const used = S.movs.filter((m) => m.d === d).map((m) => m.e);
  return [...new Set([...base, ...used])].filter(Boolean);
}
function movForm(m0) {
  const m = m0 ? { ...m0 } : { id: uid(), f: today(), d: 'GASTOS_VARIOS', e: '', t: PD, g: '', h: '', i: '', m: '', n: 0, o: 0, p: 0, q: 0, r: 0, s: 0 };
  let plantilla = m0 ? null : 'gasto';
  const html = () => {
    const P = plantilla && PLANTILLAS[plantilla];
    const isTC = P && P.pre;
    const conceptoField = isTC
      ? `<label class="f"><span>Tarjeta</span><div class="chips">${cards().map((c) => `<button type="button" class="chip ${m.e === P.pre + c.name ? 'on' : ''}" data-e="${esc(P.pre + c.name)}">${esc(c.name)}</button>`).join('')}</div></label>`
      : plantilla === 'prestamo' ? ''
      : plantilla === 'traslado'
        ? `<label class="f"><span>Cuenta destino</span><div class="chips">${banks().map((c) => `<button type="button" class="chip ${m.e === c.name ? 'on' : ''}" data-e="${esc(c.name)}">${esc(c.name)}</button>`).join('')}</div></label>`
        : `<label class="f"><span>Concepto</span><input id="fe" list="dle" value="${esc(m.e)}" placeholder="Ej. MERCADO"><datalist id="dle">${conceptosDe(m.d).map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
           <div class="chips" style="margin-top:8px">${conceptosDe(m.d).slice(0, 10).map((c) => `<button type="button" class="chip ${m.e === c ? 'on' : ''}" data-e="${esc(c)}">${esc(c)}</button>`).join('')}</div></label>`;
    const medioLbl = plantilla === 'traslado' ? 'Cuenta origen' : plantilla === 'avance' ? 'Cuenta donde recibes el avance' : m.t === CART ? 'Medio de pago / cobro' : 'Forma de pago';
    const medios = plantilla === 'pagotc' || plantilla === 'avance' || plantilla === 'traslado' ? banks() : S.accounts;
    const needMedio = m.t !== CAUS;
    return `<h3>${m0 ? 'Editar movimiento' : 'Nuevo movimiento'}</h3><p class="sub">Se guarda con las mismas columnas de tu BASEDATOS.</p>
      ${m0 ? '' : `<div class="chips" style="margin-bottom:16px">${Object.entries(PLANTILLAS).map(([k, v]) => `<button type="button" class="chip ${plantilla === k ? 'on' : ''}" data-pl="${k}">${v.label}</button>`).join('')}</div>`}
      <label class="f"><span>Valor</span><input id="fn" class="money num" inputmode="decimal" value="${m.n ? m.n : ''}" placeholder="$0"></label>
      ${!P || plantilla === 'gasto' ? `<label class="f"><span>Grupo</span><select id="fd">${GRUPOS.map((g) => `<option ${g === m.d ? 'selected' : ''}>${g}</option>`).join('')}</select></label>` : ''}
      ${conceptoField}
      ${!P || ['gasto', 'ingreso', 'prestamo'].includes(plantilla) ? `<label class="f"><span>Tipo de pago</span><div class="seg" id="ft">
        <button type="button" data-t="${PD}" class="${m.t === PD ? 'on' : ''}">Pago directo</button><button type="button" data-t="${CAUS}" class="${m.t === CAUS ? 'on' : ''}">${plantilla === 'prestamo' ? 'Presté' : 'Causación'}</button><button type="button" data-t="${CART}" class="${m.t === CART ? 'on' : ''}">${plantilla === 'prestamo' ? 'Me pagaron' : 'Cartera'}</button></div>
        <div class="hint">${m.t === CAUS ? (plantilla === 'prestamo' ? 'Sale de la cuenta elegida y queda por cobrar.' : 'Queda por pagar/cobrar; no mueve dinero todavía.') : m.t === CART ? 'Pago o cobro de algo causado antes.' : 'Mueve dinero hoy.'}</div></label>` : ''}
      ${plantilla === 'prestamo' && m.t === CAUS ? `<label class="f"><span>Cuenta de donde sale</span><div class="chips">${banks().map((c) => `<button type="button" class="chip ${m.e === c.name ? 'on' : ''}" data-e="${esc(c.name)}">${esc(c.name)}</button>`).join('')}</div></label>` : ''}
      ${needMedio && !(plantilla === 'prestamo' && m.t === CAUS) ? `<label class="f"><span>${medioLbl}</span><div class="chips">${medios.map((c) => `<button type="button" class="chip ${m.g === c.name ? 'on' : ''}" data-g="${esc(c.name)}">${esc(c.name)}</button>`).join('')}</div></label>` : ''}
      <div class="two"><label class="f"><span>Fecha</span><input type="date" id="ff" value="${m.f}"></label>
      <label class="f"><span>Tercero</span><input id="fi" list="dlt" value="${esc(m.i)}" placeholder="Opcional"><datalist id="dlt">${S.terceros.map((t) => `<option value="${esc(t.n)}">`).join('')}</datalist></label></div>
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
    m.f = v('#ff').value; m.i = v('#fi').value.trim(); m.m = v('#fm').value.trim();
    m.o = numv('#fo'); m.p = numv('#fp'); m.r = numv('#fr'); m.qManual = v('#fq') && v('#fq').value !== '' ? numv('#fq') : null;
    const t = S.terceros.find((x) => x.n === m.i); m.h = t ? t.id : (m.h && m0 && m0.i === m.i ? m.h : '');
  };
  const mount = (el) => {
    $$('[data-pl]', el).forEach((b) => (b.onclick = () => { read(el); plantilla = b.dataset.pl; const P = PLANTILLAS[plantilla]; m.d = P.d; m.t = P.t; m.e = ''; m.g = ''; rerender(); }));
    $$('[data-e]', el).forEach((b) => (b.onclick = () => { read(el); m.e = b.dataset.e; rerender(); }));
    $$('[data-g]', el).forEach((b) => (b.onclick = () => { read(el); m.g = b.dataset.g; rerender(); }));
    $$('#ft [data-t]', el).forEach((b) => (b.onclick = () => { read(el); m.t = b.dataset.t; if (plantilla === 'prestamo') { m.e = ''; m.g = ''; } rerender(); }));
    const fd = $('#fd', el); if (fd) fd.onchange = () => { read(el); m.e = ''; rerender(); };
    $('#fx', el).onclick = closeSheet;
    $('#fs', el).onclick = () => {
      read(el);
      if (!m.n) return toast('Escribe el valor');
      if (!m.e && m.d !== 'TRASLADO_DE_FONDOS' && plantilla !== 'prestamo') return toast('Elige el concepto');
      if (plantilla === 'traslado' && !m.e) return toast('Elige la cuenta destino');
      if (m.t !== CAUS && !m.g && !(plantilla === 'prestamo')) return toast('Elige la forma de pago');
      if (plantilla === 'prestamo' && m.t === CAUS && !m.e) return toast('Elige la cuenta de donde sale');
      if (plantilla === 'prestamo' && !m.i) return toast('Escribe a quién le prestaste');
      if (plantilla === 'prestamo' && m.t === CART) m.e = 'ABONO A CAPITAL';
      m.q = m.qManual != null ? m.qManual : calcGMF(m); delete m.qManual;
      m.s = Math.round(totalOf(m) * 100) / 100;
      ensureTercero(m);
      const ix = S.movs.findIndex((x) => x.id === m.id);
      if (ix >= 0) S.movs[ix] = m; else S.movs.push(m);
      save(); closeSheet(); render(); toast(m0 ? 'Cambios guardados' : 'Movimiento registrado');
    };
    const fn = $('#fn', el); if (!m0) setTimeout(() => fn.focus(), 250);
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
      const mv = { id: uid(), f: o.causa, d: p.d, e: p.e, t: CAUS, g: '', h: p.h || '', i: p.i || p.nombre, m: p.nombre, n: p.valor, o: 0, p: 0, q: 0, r: 0 };
      mv.s = totalOf(mv); ensureTercero(mv); S.movs.push(mv);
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
    <div class="two"><label class="f"><span>Grupo</span><select id="pd">${GRUPOS.filter((g) => !['INGRESO', 'TRASLADO_DE_FONDOS', 'PRESTAMOS'].includes(g)).map((g) => `<option ${g === p.d ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    <label class="f"><span>Concepto</span><input id="pe" list="dpe" value="${esc(p.e)}"><datalist id="dpe">${conceptosDe(p.d).map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label></div>
    <label class="f"><span>Proveedor</span><input id="pi" list="dpt" value="${esc(p.i)}" placeholder="Ej. CODISERT SA"><datalist id="dpt">${S.terceros.map((x) => `<option value="${esc(x.n)}">`).join('')}</datalist></label>
    <div class="two"><label class="f"><span>Fecha de causación</span><input type="date" id="pc" value="${p.causa}"></label>
    <label class="f"><span>Fecha de pago</span><input type="date" id="pp" value="${p.pago}"></label></div>
    <label class="f"><span>Se repite</span><select id="pf">${[['unica', 'Una sola vez'], ['mensual', 'Cada mes'], ['bimestral', 'Cada 2 meses'], ['trimestral', 'Cada 3 meses'], ['semestral', 'Cada 6 meses'], ['anual', 'Cada año']].map(([k, l]) => `<option value="${k}" ${p.frec === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    ${p0 ? `<label class="f" style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="pa" ${p.activo ? 'checked' : ''} style="width:auto"> <span style="margin:0">Activo</span></label>` : ''}
    <div class="actions">${p0 ? '<button class="btn danger" id="pdel">Eliminar</button>' : '<button class="btn ghost" id="px">Cancelar</button>'}<button class="btn" id="ps">Guardar</button></div>`;
  openSheet(html(), (el) => {
    $('#pd', el).onchange = () => { const dl = $('#dpe', el); dl.innerHTML = conceptosDe($('#pd', el).value).map((c) => `<option value="${esc(c)}">`).join(''); };
    if ($('#px', el)) $('#px', el).onclick = closeSheet;
    if ($('#pdel', el)) $('#pdel', el).onclick = () => { if (!confirm('¿Eliminar este programado? Los movimientos ya registrados se conservan.')) return; S.programados = S.programados.filter((x) => x.id !== p.id); save(); afterDataChange(); closeSheet(); render(); };
    $('#ps', el).onclick = () => {
      p.nombre = $('#pn', el).value.trim(); p.valor = parseFloat(String($('#pv', el).value).replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0;
      p.d = $('#pd', el).value; p.e = $('#pe', el).value.trim() || p.nombre.toUpperCase(); p.i = $('#pi', el).value.trim();
      const tr = S.terceros.find((x) => x.n === p.i); p.h = tr ? tr.id : '';
      p.causa = $('#pc', el).value; p.pago = $('#pp', el).value; p.frec = $('#pf', el).value;
      if ($('#pa', el)) p.activo = $('#pa', el).checked;
      if (!p.nombre || !p.valor) return toast('Escribe el nombre y el valor');
      if (p.pago < p.causa) return toast('La fecha de pago no puede ser antes de la causación');
      const ix = S.programados.findIndex((x) => x.id === p.id); if (ix >= 0) S.programados[ix] = p; else S.programados.push(p);
      save(); const n = processDue(); afterDataChange(); closeSheet(); render();
      toast(n ? `Programado guardado · ${n} causación${n > 1 ? 'es' : ''} registrada${n > 1 ? 's' : ''}` : 'Programado guardado');
    };
  });
}
// Flujo de confirmación de pago: ¿ya pagaste? -> ¿con qué medio? -> registro
function payAsk(pid, key, direct = false) {
  const p = S.programados.find((x) => x.id === pid); if (!p) return;
  const o = occurrences(p, addDays(today(), 400)).find((x) => x.key === key); if (!o || o.st.pagadoId) return;
  if (!direct) {
    return openSheet(`<h3>¿Ya pagaste ${esc(p.nombre)}?</h3><p class="sub">${money(p.valor)} · vence ${fdate(o.pago, true)}</p>
      <div class="actions"><button class="btn ghost" id="no">Todavía no</button><button class="btn" id="si">Sí, ya pagué</button></div>`, (el) => {
      $('#no', el).onclick = () => { snooze(pid, key); closeSheet(); };
      $('#si', el).onclick = () => payAsk(pid, key, true);
    });
  }
  let medio = p.medio || '';
  const html = () => `<h3>¿Con qué la pagaste?</h3><p class="sub">${esc(p.nombre)} · ${money(p.valor)}</p>
    <label class="f"><span>Medio de pago</span><div class="chips">${S.accounts.map((a) => `<button class="chip ${medio === a.name ? 'on' : ''}" data-g="${esc(a.name)}">${esc(a.name)}</button>`).join('')}</div></label>
    <div class="two"><label class="f"><span>Valor pagado</span><input id="vv" class="num" inputmode="decimal" value="${p.valor}"></label><label class="f"><span>Fecha de pago</span><input type="date" id="vf" value="${today()}"></label></div>
    <button class="btn block" id="reg" ${medio ? '' : 'disabled'}>Registrar pago</button>`;
  const mount = (el) => {
    $$('[data-g]', el).forEach((b) => (b.onclick = () => { medio = b.dataset.g; openSheet(html(), mount); }));
    $('#reg', el).onclick = () => {
      const val = parseFloat(String($('#vv', el).value).replace(/[^\d.,]/g, '').replace(',', '.')) || p.valor;
      const mv = { id: uid(), f: $('#vf', el).value || today(), d: p.d, e: p.e, t: CART, g: medio, h: p.h || '', i: p.i || p.nombre, m: 'Pago ' + p.nombre, n: val, o: 0, p: 0, r: 0 };
      mv.q = calcGMF(mv); mv.s = totalOf(mv); ensureTercero(mv); S.movs.push(mv);
      p.medio = medio; p.occ = p.occ || {}; p.occ[key] = { ...(p.occ[key] || {}), pagadoId: mv.id };
      save(); afterDataChange(); closeSheet(); render(); toast(`Pago registrado con ${medio}`);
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
        if (!o.st.causadoId && causaAt > now) list.push({ id: nid(p.id + o.key + 'c'), title: `Se causa ${p.nombre}`, body: `${money(p.valor)} queda por pagar. Fecha de pago: ${fdate(o.pago, true)}.`, schedule: { at: causaAt, allowWhileIdle: true }, extra: { pid: p.id, key: o.key, kind: 'causa' } });
        let when = at(o.pago, 9);
        if (o.st.snooze) when = at(o.st.snooze, 9);
        if (when <= now) { when = at(t, 9); if (when <= now) when = at(addDays(t, 1), 9); }
        list.push({ id: nid(p.id + o.key + 'p'), title: `¿Ya pagaste ${p.nombre}?`, body: `${money(p.valor)} · vence ${fdate(o.pago, true)}. Toca para registrar el pago.`, actionTypeId: 'PAGO', schedule: { at: when, allowWhileIdle: true }, extra: { pid: p.id, key: o.key, kind: 'pago' } });
      }
    }
    if (list.length) await LocalNotifications.schedule({ notifications: list.slice(0, 60) });
  } catch (e) { console.warn('notificaciones', e); }
}
async function setupNotifications() {
  if (!NATIVE) return;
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
function renderMas() {
  if (informe === 'pyg') return renderPyG();
  if (informe === 'cxc' || informe === 'cxp') return renderCartera(informe);
  if (informe === 'saldos') return renderSaldos();
  if (informe === 'ajustes') return renderAjustes();
  const ico = {
    saldos: '<path d="M3 10h18M5 10V18M9 10v8M15 10v8M19 10v8M3 20h18M12 3l9 5H3z"/>',
    pyg: '<path d="M4 19V10M10 19V5M16 19v-7M21 19H3"/>',
    cxc: '<path d="M12 3v18M7 8h7a3 3 0 0 1 0 6H8"/>',
    cxp: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    ajustes: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>',
  };
  const items = [['saldos', 'Bancos y tarjetas', 'Saldo inicial, ingresos, egresos y saldo'], ['pyg', 'Estado de resultados', 'Ingresos, costos, gastos y utilidad'], ['cxc', 'Cuentas por cobrar', 'Préstamos y servicios pendientes de cobro'], ['cxp', 'Cuentas por pagar', 'Facturas causadas sin pagar'], ['ajustes', 'Ajustes y versión', `Versión ${VERSION} · respaldo · actualizaciones`]];
  $('#app').innerHTML = `<div class="top"><div><h1>Informes</h1><p>Mismo cálculo de tu Excel</p></div>${rangeChip()}</div>
    <div class="panel menu">${items.map(([k, t, s]) => `<button class="row" data-inf="${k}"><div class="ic"><svg viewBox="0 0 24 24">${ico[k]}</svg></div><div class="t"><b>${t}</b><span>${s}</span></div></button>`).join('')}</div>`;
  bindRange();
  $$('[data-inf]').forEach((b) => (b.onclick = () => { informe = b.dataset.inf; render(); window.scrollTo(0, 0); }));
}
const back = (title, sub) => `<div class="top"><div><button class="link" id="bk">‹ Informes</button><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${rangeChip()}</div>`;
function bindBack() { $('#bk').onclick = () => { informe = null; render(); }; bindRange(); }
function renderSaldos() {
  const { desde, hasta } = S.settings;
  const bal = balances(S.movs, S.accounts, desde, hasta);
  const table = (rows, tc) => `<div class="panel">${rows.map((b) => `<button class="row" data-acc="${esc(b.name)}"><div class="dot" style="background:${b.color};color:#fff">${esc(initials(b.name.replace(/^(TC|Cta Aho) /, '')))}</div>
      <div class="t"><b>${esc(b.name)}</b><span class="num">Inicial ${money(b.ini)} · +${money(b.ing)} · -${money(b.egr)}</span></div>
      <div style="text-align:right"><div class="v num">${money(b.saldo)}</div>${tc ? `<div class="hint num" style="margin:0;color:var(--out)">Deuda ${money(b.deuda)}</div>` : ''}</div></button>`).join('')}</div>`;
  const tb = bal.filter((b) => b.type === 'bank'), tt = bal.filter((b) => b.type === 'tc');
  $('#app').innerHTML = back('Bancos y tarjetas', `Corte al ${fdate(hasta, true)}`) +
    `<section class="sec"><div class="sec-h"><h2>Bancos</h2><b class="num">${money(tb.reduce((a, b) => a + b.saldo, 0))}</b></div>${table(tb)}</section>
     <section class="sec"><div class="sec-h"><h2>Tarjetas de crédito</h2><b class="num" style="color:var(--out)">${money(tt.reduce((a, b) => a + b.deuda, 0))}</b></div>${table(tt, true)}</section>`;
  bindBack(); $$('[data-acc]').forEach((b) => (b.onclick = () => accountSheet(b.dataset.acc)));
}
function renderPyG() {
  const { desde, hasta } = S.settings;
  const p = pyg(S.movs, desde, hasta);
  const g = Object.entries(p.porGasto).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const mx = g.length ? g[0][1] : 1;
  const sub = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr class="sub"><td>${esc(k)}</td><td class="num">${money(v)}</td></tr>`).join('');
  $('#app').innerHTML = back('Estado de resultados', `${fdate(desde, true)} – ${fdate(hasta, true)}`) +
    `<section class="sec"><div class="panel pad"><table class="pl">
      <tr><td>Ingresos brutos</td><td class="num">${money(p.ingresos)}</td></tr>${sub(p.porIngreso)}
      <tr><td>Costos</td><td class="num">${money(p.costos)}</td></tr>${sub(p.porCosto)}
      <tr class="tot"><td>Utilidad bruta</td><td class="num">${money(p.bruta)}</td></tr>
      <tr><td>Gastos operacionales</td><td class="num">${money(p.gastos)}</td></tr>
      <tr class="tot"><td>Utilidad operacional</td><td class="num">${money(p.operacional)}</td></tr>
      <tr><td>Gastos financieros (incluye 4x1000)</td><td class="num">${money(p.financieros)}</td></tr>
      <tr class="tot"><td>${p.neta >= 0 ? 'Utilidad' : 'Pérdida'} del periodo</td><td class="num" style="color:${p.neta >= 0 ? 'var(--in)' : 'var(--out)'}">${money(p.neta)}</td></tr></table></div></section>
    <section class="sec"><div class="sec-h"><h2>¿En qué se fue el gasto?</h2></div><div class="panel pad">
      ${g.map(([k, v]) => `<div class="hbar"><span>${esc(k)}</span><div class="tr"><i style="width:${(v / mx * 100).toFixed(1)}%"></i></div><b class="num">${money(v)}</b></div>`).join('') || '<div class="empty">Sin gastos en el periodo</div>'}</div></section>`;
  bindBack();
}
function renderCartera(which) {
  const c = cartera(S.movs, S.terceros)[which];
  const tot = c.reduce((a, b) => a + b.saldo, 0);
  $('#app').innerHTML = back(which === 'cxc' ? 'Cuentas por cobrar' : 'Cuentas por pagar', `Total ${money(tot)}`) +
    `<div class="panel">${c.map((x) => `<button class="row" data-ter="${esc(x.id)}"><div class="dot ${which === 'cxc' ? 'in' : 'out'}">${esc(initials(x.n))}</div>
      <div class="t"><b>${esc(x.n)}</b><span class="num">Causado ${money(x.causado)} · ${which === 'cxc' ? 'cobrado' : 'pagado'} ${money(x.pagado)}</span></div>
      <div class="v num">${money(x.saldo)}</div></button>`).join('') || `<div class="empty"><b>Todo al día</b>No hay saldos pendientes.</div>`}</div>`;
  bindBack();
  $$('[data-ter]').forEach((b) => (b.onclick = () => {
    const x = c.find((y) => y.id === b.dataset.ter);
    const last = [...x.movs].sort((a, d) => d.f.localeCompare(a.f))[0];
    openSheet(`<h3>${esc(x.n)}</h3><p class="sub">Saldo ${which === 'cxc' ? 'por cobrar' : 'por pagar'}: <b class="num">${money(x.saldo)}</b></p>
      <button class="btn block" id="abono" style="margin-bottom:14px">${which === 'cxc' ? 'Registrar cobro' : 'Registrar pago'}</button>
      <div class="panel" style="padding:0">${[...x.movs].sort((a, d) => d.f.localeCompare(a.f)).map(movRow).join('')}</div>`, (el) => {
      $$('[data-mov]', el).forEach((y) => (y.onclick = () => movDetail(y.dataset.mov)));
      $('#abono', el).onclick = () => movForm({ id: uid(), f: today(), d: last.d, e: last.e, t: CART, g: '', h: x.id, i: x.n, m: which === 'cxc' ? 'Cobro' : 'Pago', n: Math.round(x.saldo), o: 0, p: 0, q: 0, r: 0, s: 0 });
    });
  }));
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
    <section class="sec"><div class="sec-h"><h2>Tus datos</h2></div><div class="panel pad">
      <p class="hint" style="margin:0 0 12px">Tus datos viven solo en este celular. Exporta un respaldo con frecuencia y guárdalo en OneDrive.</p>
      <div class="actions" style="margin:0"><button class="btn ghost" id="exp">Exportar respaldo</button><button class="btn ghost" id="imp">Restaurar respaldo</button></div></div></section>
    <section class="sec"><div class="sec-h"><h2>Tarjetas de crédito</h2></div><div class="panel pad">
      ${cards().map((c, i) => `<div class="two"><label class="f"><span>Cupo ${esc(c.name)}</span><input class="num" data-cupo="${i}" inputmode="numeric" value="${c.cupo}"></label>
        <label class="f"><span>Día de pago</span><input class="num" data-pagod="${i}" inputmode="numeric" value="${c.pago}"></label></div>`).join('')}
      <button class="btn soft block" id="savecup">Guardar cupos</button></div></section>
    <section class="sec"><label class="f"><span>Tu nombre</span><input id="nom" value="${esc(S.settings.nombre || '')}"></label></section>`;
  bindBack();
  $('#chk').onclick = async () => { await checkUpdate(true); $('#lv').textContent = latest ? latest.v : '—'; if (latest && newer(latest.v, VERSION)) openSheet(`<h3>Versión ${esc(latest.v)}</h3><p class="sub">Tienes la ${VERSION}. Descarga e instala la nueva APK; tus datos se conservan.</p><p style="white-space:pre-wrap;font-size:.9rem">${esc(latest.notes)}</p><button class="btn block" id="dl">Descargar e instalar</button>`, (el) => ($('#dl', el).onclick = () => openUrl(latest.url))); };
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
load();
if (S) processDue();
render();
setupNotifications().then(() => S && scheduleAll());
checkUpdate(false).then(() => tab === 'inicio' && showUpdateBanner());
if (NATIVE) {
  CapApp.addListener('resume', () => { if (S && processDue()) { render(); scheduleAll(); } else render(); });
  CapApp.addListener('backButton', () => {
    if (!$('#sheetWrap').hidden) return closeSheet();
    if (informe) { informe = null; return render(); }
    if (tab !== 'inicio') return go('inicio');
    CapApp.minimizeApp();
  });
}
window.__jym = { get S() { return S; }, initData, render, go };

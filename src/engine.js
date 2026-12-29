// Motor contable JyM — replica la lógica de las hojas BANCOS, P&G, CXP y CXC del Excel.
// Campos de un movimiento (mismas columnas de BASEDATOS):
// f=fecha(YYYY-MM-DD) d=grupo e=concepto t=tipo pago g=forma de pago h=id tercero i=tercero
// m=descripción n=subtotal o=iva5 p=iva19 q=4x1000 r=impoconsumo s=total

export const PD = 'PAGO DIRECTO', CAUS = 'CAUSACION', CART = 'CARTERA', AJUSTE = 'AJUSTE';
// Conceptos y medios del sistema (no se pueden renombrar ni borrar porque el motor los reconoce)
export const ANT_REC = 'ANTICIPOS RECIBIDOS', ANT_ENT = 'ANTICIPOS ENTREGADOS';
export const MED_ANT_CLI = 'ANTICIPO CLIENTES', MED_ANT_PRO = 'ANTICIPO PROVEEDORES';
export const isAnticipo = (m) => { const e = (m.e || '').toUpperCase().trim(); return e === ANT_REC || e === ANT_ENT; };

// Clases NIIF de los grupos: deciden en qué estado financiero aparece cada movimiento
export const CLASES = { ingreso: 'Ingreso', costo: 'Costo', gasto: 'Gasto', financiero: 'Gasto financiero', activo: 'Activo', pasivo: 'Pasivo', patrimonio: 'Patrimonio', traslado: 'Movimiento entre cuentas' };
export function defaultParams(conceptos = {}) {
  const G = (id, clase, extra = []) => ({ id, clase, activo: true, conceptos: [...new Set([...(conceptos[id] || []), ...extra])].map((n) => ({ n, activo: true })) });
  return { grupos: [
    G('INGRESO', 'ingreso'), G('COSTOS_SERVICIOS', 'costo'), G('GASTOS_VARIOS', 'gasto'), G('SERVICIOS_GENERALES', 'gasto'),
    G('SERVICIOS_PUBLICOS', 'gasto'), G('DEPRECIACION', 'gasto'), G('GASTOS_FINANCIEROS', 'financiero'),
    G('PROPIEDAD_PLANTA_EQUIPO', 'activo', ['EQUIPO CELULAR', 'MOTOCICLETA']), G('PRESTAMOS', 'activo'),
    G('PASIVOS', 'pasivo'), G('TRASLADO_DE_FONDOS', 'traslado'),
  ] };
}
let _clase = null;
export function setParams(params) {
  _clase = {};
  for (const g of (params && params.grupos) || []) _clase[g.id.toUpperCase()] = g.clase;
}
const DEF_CLASE = { INGRESO: 'ingreso', COSTOS_SERVICIOS: 'costo', GASTOS_VARIOS: 'gasto', SERVICIOS_PUBLICOS: 'gasto', SERVICIOS_GENERALES: 'gasto', DEPRECIACION: 'gasto', GASTOS_FINANCIEROS: 'financiero', PROPIEDAD_PLANTA_EQUIPO: 'activo', PRESTAMOS: 'activo', PASIVOS: 'pasivo', TRASLADO_DE_FONDOS: 'traslado' };
export function claseDe(m) {
  if (isAnticipo(m)) return (m.e || '').toUpperCase().trim() === ANT_REC ? 'pasivo' : 'activo';
  const d = (m.d || '').toUpperCase().trim();
  return (_clase && _clase[d]) || DEF_CLASE[d] || (d.startsWith('GASTOS') || d.startsWith('SERVICIOS') ? 'gasto' : d.startsWith('INGRESO') ? 'ingreso' : d.startsWith('COSTO') ? 'costo' : '');
}
const U = (x) => (x || '').toUpperCase().trim();

export const DEFAULT_ACCOUNTS = [
  { name: 'EFECTIVO', type: 'bank', num: '', color: '#22c55e' },
  { name: 'NEQUI *9951', type: 'bank', num: '', color: '#a855f7' },
  { name: 'Cta Aho BANC *7575', type: 'bank', num: '', color: '#facc15' },
  { name: 'Cta Aho BBVA *1927', type: 'bank', num: '', color: '#3b82f6' },
  { name: 'DAVIPLATA', type: 'bank', num: '', color: '#ef4444' },
  { name: 'LULOBANK', type: 'bank', num: '', color: '#14b8a6' },
  { name: 'TC BANC *9976', type: 'tc', cupo: 6490000, corte: 1, pago: 16, usar: 'Del 2 al 15', color: '#f59e0b' },
  { name: 'TC BBVA *3456', type: 'tc', cupo: 2900000, corte: 15, pago: 1, usar: 'Del 16 al 30', color: '#2563eb' },
  { name: 'TC BBVA *1140', type: 'tc', cupo: 1200000, corte: 30, pago: 15, usar: 'Del 1 al 14', color: '#0ea5e9' },
];

// ---------- 4x1000 (GMF, art. 871 y 879 del Estatuto Tributario) ----------
// Cada cuenta tiene un tipo (a.gmfTipo):
//   'gravada' → cobra 0,4 % de cada salida (retiros, pagos, transferencias).
//   'exenta'  → cuenta marcada exenta: las salidas de TODAS las cuentas exentas comparten 350 UVT al mes; se cobra sobre el exceso.
//   'bajo'    → depósito de bajo monto (Nequi, DaviPlata con topes): exenta hasta 65 UVT al mes por cuenta; se cobra sobre el exceso.
//   'no'      → no le aplica (efectivo, o la app no debe calcularlo).
// UVT por año (DIAN). 2027 es el valor del proyecto de resolución; se puede ajustar en la app.
export const UVT = { 2024: 47065, 2025: 49799, 2026: 52374, 2027: 55673 };
export const GMF_EXENTA_UVT = 350, GMF_BAJO_UVT = 65, BAJO_MONTO_TOPE_UVT = 210.5;
let _uvtUser = {};
export function setUvt(map) { _uvtUser = map || {}; }
export function uvtDe(year) {
  const y = +year;
  if (_uvtUser[y]) return +_uvtUser[y];
  if (UVT[y]) return UVT[y];
  const ks = Object.keys(UVT).map(Number).sort((a, b) => a - b);
  return UVT[y < ks[0] ? ks[0] : ks[ks.length - 1]];
}
let _gmf = null; // Map nombre → tipo
export function gmfTipoDe(a) { return a.gmfTipo || (a.gmf ? 'gravada' : 'no'); }
export function setGmfAccounts(accounts) {
  _gmf = new Map();
  for (const a of accounts || []) if (a.type === 'bank') { const t = gmfTipoDe(a); if (t !== 'no') _gmf.set(U(a.name), t); }
}
const _r2 = (x) => Math.round(x * 100) / 100;
// Salida de dinero de la cuenta (base del 4x1000 = subtotal del movimiento)
function salida(m, A) {
  if (U(m.g) !== A) return 0;
  const e = U(m.e), d = U(m.d);
  if (e.startsWith('AVANCE TC') || d === 'INGRESO') return 0;
  // el total (s) aún puede no estar calculado cuando se crea el movimiento: se usa el valor (n)
  return bankEffect({ ...m, q: 0, s: +m.s || +m.n || 0 }, A) < 0 ? (+m.n || 0) : 0;
}
// Lo usado del cupo exento en el mes del movimiento, contando solo lo anterior a él
function usadoMes(movs, cuentas, m) {
  const mes = (m.f || '').slice(0, 7);
  const idx = movs.indexOf(m);
  let u = 0;
  movs.forEach((x, i) => {
    if (x === m || (x.id && x.id === m.id) || (x.f || '').slice(0, 7) !== mes) return;
    if (x.f > m.f || (x.f === m.f && idx >= 0 && i > idx)) return;
    for (const A of cuentas) u += salida(x, A);
  });
  return u;
}
export function calcGMF(m, movs = []) {
  const e = U(m.e), d = U(m.d), g = U(m.g);
  if (e.startsWith('AVANCE TC') || d === 'INGRESO') return 0;
  if (!_gmf) return (g === U('Cta Aho BBVA *1927') || g === 'LULOBANK') ? _r2((+m.n || 0) * 0.004) : 0; // datos sin configurar
  const tipo = _gmf.get(g);
  if (!tipo) return 0;
  const base = salida(m, g);
  if (!base) return 0;
  if (tipo === 'gravada') return _r2(base * 0.004);
  const uvt = uvtDe((m.f || '').slice(0, 4));
  const cupo = tipo === 'exenta' ? GMF_EXENTA_UVT * uvt : GMF_BAJO_UVT * uvt;
  const grupo = tipo === 'exenta' ? [..._gmf].filter(([, t]) => t === 'exenta').map(([n]) => n) : [g];
  const libre = Math.max(0, cupo - usadoMes(movs, grupo, m));
  return _r2(Math.max(0, base - libre) * 0.004);
}
// Resumen del mes para la app: uso del cupo exento y del tope de los depósitos de bajo monto
export function gmfResumen(movs, accounts, mes) {
  const uvt = uvtDe(mes.slice(0, 4));
  const delMes = movs.filter((x) => (x.f || '').slice(0, 7) === mes);
  const sal = (n) => delMes.reduce((s, x) => s + salida(x, U(n)), 0);
  const mov = (n) => delMes.reduce((s, x) => s + Math.abs(bankEffect({ ...x, q: 0, s: +x.s || +x.n || 0 }, U(n))), 0);
  const banks = (accounts || []).filter((a) => a.type === 'bank');
  const exentas = banks.filter((a) => gmfTipoDe(a) === 'exenta');
  const pagado = delMes.reduce((s, x) => s + (+x.q || 0), 0);
  return {
    uvt, pagado,
    exenta: { cupo: GMF_EXENTA_UVT * uvt, usado: exentas.reduce((s, a) => s + sal(a.name), 0), cuentas: exentas.map((a) => a.name) },
    bajo: banks.filter((a) => gmfTipoDe(a) === 'bajo').map((a) => ({ name: a.name, cupo: GMF_BAJO_UVT * uvt, usado: sal(a.name), tope: BAJO_MONTO_TOPE_UVT * uvt, movido: mov(a.name) })),
  };
}
export function totalOf(m) {
  return (+m.n || 0) + (+m.o || 0) + (+m.p || 0) + (+m.q || 0) + (+m.r || 0);
}

// Efecto de un movimiento sobre una cuenta bancaria (+ entra, - sale)
export function bankEffect(m, acc) {
  const A = U(acc), d = U(m.d), e = U(m.e), t = U(m.t), g = U(m.g), s = +m.s || 0, q = +m.q || 0;
  let v = 0;
  if (g === A) {
    // Una causación de ingreso no mueve dinero (solo crea la cuenta por cobrar). Los registros anteriores a la
    // 1.11 que la app sí sumaba al banco quedan marcados (legacyCaja) para no cambiar saldos ya cuadrados.
    const isIn =
      (d === 'INGRESO' && (t !== CAUS || m.legacyCaja)) ||
      (d === 'PRESTAMOS' && t === CART) ||
      (d === 'PASIVOS' && e.startsWith('ACREEDORES') && t === PD) ||
      (e.startsWith('AVANCE TC') && t === PD) ||
      (d === 'TRASLADO_DE_FONDOS' && e === 'SALDOS_INICIALES') ||
      e === ANT_REC;
    if (isIn) v += s;
    else if (t === PD || t === CART) v -= s;
  }
  if (d === 'TRASLADO_DE_FONDOS' && e === A) v += s - q;
  if (d === 'PRESTAMOS' && t === CAUS && e === A) v -= s;
  return v;
}

// Efecto sobre una tarjeta de crédito: devuelve {ing, egr}
export function tcEffect(m, card) {
  const C = U(card), d = U(m.d), e = U(m.e), t = U(m.t), g = U(m.g), s = +m.s || 0, q = +m.q || 0;
  let ing = 0, egr = 0;
  if (t === PD && e === 'CUOTA ' + C) ing += s - q;
  if (t === PD && d === 'TRASLADO_DE_FONDOS' && e === 'SALDOS_INICIALES' && g === C) ing += s;
  if (t === PD && d === 'TRASLADO_DE_FONDOS' && e === C) ing += s;
  if (t === PD && e === 'AVANCE ' + C) egr += s - q;
  // Un ingreso o devolución que llega a la tarjeta baja la deuda (los registros anteriores a la 1.11 conservan su efecto: legacyTc)
  const abonoTc = d === 'INGRESO' && !m.legacyTc;
  if (t === PD && g === C && !(d === 'TRASLADO_DE_FONDOS' && e === 'SALDOS_INICIALES')) { if (abonoTc) ing += s; else egr += s; }
  if (t === CART && g === C) { if (abonoTc) ing += s; else egr += s; }
  // Préstamo entregado con la tarjeta ("Presté" desde una TC): sube la deuda de la tarjeta
  if (d === 'PRESTAMOS' && t === CAUS && e === C) egr += s;
  return { ing, egr };
}

// Saldos con rango de fechas: inicial (< desde), ingresos y egresos (desde..hasta), saldo (al corte "hasta")
export function balances(movs, accounts, desde, hasta) {
  return accounts.map((a) => {
    let ini = 0, ing = 0, egr = 0;
    for (const m of movs) {
      if (m.f > hasta) continue;
      let i = 0, o = 0;
      if (a.type === 'tc') ({ ing: i, egr: o } = tcEffect(m, a.name));
      else { const v = bankEffect(m, a.name); if (v > 0) i = v; else o = -v; }
      if (m.f < desde) ini += i - o; else { ing += i; egr += o; }
    }
    const saldo = ini + ing - egr;
    const r = { ...a, ini, ing, egr, saldo };
    if (a.type === 'tc') { r.deuda = (a.cupo || 0) - saldo; r.disponible = saldo; }
    return r;
  });
}

// Estado de resultados (P&G) por concepto
export function pyg(movs, desde, hasta, activosFijos = []) {
  const inRange = movs.filter((m) => m.f >= desde && m.f <= hasta);
  const acc = (t) => t === CAUS || t === PD;
  let ingresos = 0, costos = 0, financieros = 0, gmf = 0;
  const porIngreso = {}, porGasto = {}, porCosto = {};
  for (const m of inRange) {
    const d = U(m.d), t = U(m.t), s = +m.s || 0, q = +m.q || 0;
    // El 4x1000 va UNA sola vez, como gasto financiero; por eso se descuenta del valor del costo o gasto que lo trae
    const qq = m.g ? q : (t === PD ? q : 0);
    if (m.g) gmf += q;
    if (!acc(t)) continue;
    const cl = claseDe(m);
    if (cl === 'ingreso') { ingresos += s; porIngreso[m.e] = (porIngreso[m.e] || 0) + s; }
    else if (cl === 'costo') { const v = s - qq; costos += v; porCosto[m.e] = (porCosto[m.e] || 0) + v; }
    else if (cl === 'gasto') {
      const v = s - qq; porGasto[m.e || d] = (porGasto[m.e || d] || 0) + v;
    } else if (cl === 'financiero') financieros += s - qq;
  }
  financieros += gmf;
  for (const a of activosFijos) {
    const dep = depreciacion(a, hasta) - depreciacion(a, prevDay(desde));
    if (dep > 0.5) porGasto['DEPRECIACION ' + a.nombre.toUpperCase()] = (porGasto['DEPRECIACION ' + a.nombre.toUpperCase()] || 0) + dep;
  }
  const gastos = Object.values(porGasto).reduce((a, b) => a + b, 0);
  const bruta = ingresos - costos, operacional = bruta - gastos, neta = operacional - financieros;
  return { ingresos, costos, bruta, gastos, operacional, financieros, gmf, neta, porIngreso, porGasto, porCosto };
}

// Lo que realmente se abona a una deuda o anticipo: el total menos el 4x1000, que es un gasto bancario aparte
// (va a gastos financieros). Los movimientos importados del Excel (id "x123") ya traían el 4x1000 descontado
// del valor pagado, así que conservan su regla para no mover los saldos ya cuadrados.
export const esDelExcel = (m) => /^x\d+$/.test(String(m.id || ''));
export function abonoNeto(m) {
  const s = +m.s || 0, q = +m.q || 0;
  return esDelExcel(m) ? s : s - q;
}

// Cuentas por cobrar y por pagar por tercero (lógica de hojas CXC / CXP).
// AJUSTE: depuración que solo mueve la cartera (no toca bancos ni resultados).
export function cartera(movs, terceros, hasta = '9999-12-31') {
  const name = (id, fb) => (terceros.find((t) => t.id === id) || {}).n || fb || id;
  const cxc = {}, cxp = {};
  for (const m of movs) {
    if (m.f > hasta || isAnticipo(m)) continue;
    const d = U(m.d), t = U(m.t), s = +m.s || 0, k = m.h || m.i || '—';
    if (t !== CAUS && t !== CART && t !== AJUSTE) continue;
    const isC = d === 'PRESTAMOS' || d === 'INGRESO' || claseDe(m) === 'ingreso';
    const bag = isC ? cxc : cxp;
    bag[k] = bag[k] || { id: k, n: name(m.h, m.i), causado: 0, pagado: 0, movs: [], prestamo: 0 };
    const ab = t === CART ? abonoNeto(m) : s;
    if (t === CAUS) { bag[k].causado += s; if (d === 'PRESTAMOS') bag[k].prestamo += s; } else { bag[k].pagado += ab; if (d === 'PRESTAMOS') bag[k].prestamo -= ab; }
    bag[k].movs.push(m);
  }
  const fin = (o) => Object.values(o).map((x) => ({ ...x, saldo: x.causado - x.pagado })).filter((x) => Math.abs(x.saldo) > 0.5).sort((a, b) => b.saldo - a.saldo);
  return { cxc: fin(cxc), cxp: fin(cxp) };
}

// Anticipos por tercero: recibidos de clientes (pasivo) y entregados a proveedores (activo).
// Se crean con el concepto ANTICIPOS RECIBIDOS / ENTREGADOS y se cruzan con la forma de pago ANTICIPO CLIENTES / PROVEEDORES.
export function anticipos(movs, terceros, hasta = '9999-12-31') {
  const name = (id, fb) => (terceros.find((t) => t.id === id) || {}).n || fb || id;
  const rec = {}, ent = {};
  for (const m of movs) {
    if (m.f > hasta) continue;
    const e = U(m.e), t = U(m.t), g = U(m.g), s = +m.s || 0, k = m.h || m.i || '—';
    let bag = null, v = 0;
    if (e === ANT_REC && t !== CART) { bag = rec; v = t === AJUSTE ? -s : s; }
    else if (e === ANT_ENT && t !== CART) { bag = ent; v = t === AJUSTE ? -s : abonoNeto(m); }
    else if (t === CART && g === MED_ANT_CLI) { bag = rec; v = -s; }
    else if (t === CART && g === MED_ANT_PRO) { bag = ent; v = -s; }
    if (!bag) continue;
    bag[k] = bag[k] || { id: k, n: name(m.h, m.i), saldo: 0, movs: [] };
    bag[k].saldo += v; bag[k].movs.push(m);
  }
  const fin = (o) => Object.values(o).filter((x) => Math.abs(x.saldo) > 0.5).sort((a, b) => b.saldo - a.saldo);
  return { recibidos: fin(rec), entregados: fin(ent) };
}

// Propiedad, planta y equipo: depreciación en línea recta (NIIF para Pymes, sección 17).
// Se deprecia por meses completos desde el mes de compra: (costo − valor residual) / vida útil en meses.
function prevDay(iso) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); }
export function mesesUso(desde, hasta) {
  if (hasta < desde) return 0;
  const [y1, m1] = desde.split('-').map(Number), [y2, m2, d2] = hasta.split('-').map(Number);
  const last = new Date(Date.UTC(y2, m2, 0)).getUTCDate();
  return (y2 - y1) * 12 + (m2 - m1) + (d2 === last ? 1 : 0);
}
export function depreciacion(a, hasta) {
  if (!a || !a.fecha || hasta < a.fecha) return 0;
  const base = Math.max(0, (+a.costo || 0) - (+a.residual || 0)), n = Math.max(1, +a.vidaMeses || 1);
  return Math.min(base, (base / n) * mesesUso(a.fecha, hasta));
}

// Compras de propiedad, planta y equipo: el movimiento de compra ES el activo. La ficha guarda vida útil y residual.
export const PPE_GRUPO = 'PROPIEDAD_PLANTA_EQUIPO';
export function comprasSinFicha(movs, activos = []) {
  const linked = new Set(activos.map((a) => a.movId).filter(Boolean));
  return movs.filter((m) => U(m.d) === PPE_GRUPO && (U(m.t) === PD || U(m.t) === CAUS) && !linked.has(m.id));
}
// Estado de situación financiera (Activo = Pasivo + Patrimonio) a una fecha de corte
export function situacion({ movs, accounts, terceros, activos = [], cierres = {} }, hasta) {
  const bal = balances(movs, accounts.filter((a) => a.type !== 'anticipo'), '0000-01-01', hasta);
  const efectivo = bal.filter((b) => b.type === 'bank').reduce((a, b) => a + b.saldo, 0);
  const tc = bal.filter((b) => b.type === 'tc');
  const c = cartera(movs, terceros, hasta), an = anticipos(movs, terceros, hasta);
  const pos = (arr) => arr.filter((x) => x.saldo > 0).reduce((a, x) => a + x.saldo, 0);
  const neg = (arr) => arr.filter((x) => x.saldo < 0).reduce((a, x) => a - x.saldo, 0);
  const prestamos = c.cxc.reduce((a, x) => a + Math.max(0, Math.min(x.saldo, x.prestamo)), 0);
  const cxcTot = pos(c.cxc), clientes = cxcTot - prestamos;
  // PPE: fichas de activos fijos + compras registradas en el grupo PPE que aún no tienen ficha (sin depreciación hasta completarlas)
  const ppe = activos.filter((a) => a.fecha <= hasta).map((a) => ({ id: a.id, nombre: a.nombre, costo: +a.costo || 0, dep: depreciacion(a, hasta) }));
  for (const m of comprasSinFicha(movs, activos)) if (m.f <= hasta) ppe.push({ movId: m.id, nombre: m.m || m.e, costo: +m.s || 0, dep: 0, pendiente: true });
  const otros = movs.filter((m) => m.f <= hasta && (U(m.t) === PD || U(m.t) === CAUS) && claseDe(m) === 'activo' && !isAnticipo(m) && !['PRESTAMOS', PPE_GRUPO].includes(U(m.d))).reduce((s2, m) => s2 + (+m.s || 0), 0);
  const ppeNeto = ppe.reduce((s, a) => s + a.costo - a.dep, 0);
  const financiado = activos.filter((a) => a.fecha <= hasta && +a.financiado > 0 && !a.movId).map((a) => {
    const pagos = movs.filter((m) => m.f <= hasta && m.f >= a.fecha && U(m.e) === 'CUOTA EQUIPO FINANCIADO' && (U(m.t) === PD || U(m.t) === CART) && (!a.acreedor || m.h === a.acreedor)).reduce((s, m) => s + (+m.s || 0) - (+m.q || 0), 0);
    return { nombre: a.nombre, saldo: Math.max(0, (+a.financiado || 0) - pagos) };
  });
  const activo = {
    corriente: [['Efectivo y equivalentes', efectivo], ['Cuentas por cobrar a clientes', clientes], ['Préstamos por cobrar', prestamos], ['Anticipos entregados', pos(an.entregados)], ['Saldos a favor con proveedores', neg(c.cxp)],
      // anticipo de cliente aplicado por más de lo recibido: el cliente queda debiendo la diferencia
      ...(neg(an.recibidos) > 0.5 ? [['Anticipos de clientes aplicados sin recibir', neg(an.recibidos)]] : [])],
    noCorriente: [['Propiedad, planta y equipo (costo)', ppe.reduce((s, a) => s + a.costo, 0)], ['Depreciación acumulada', -ppe.reduce((s, a) => s + a.dep, 0)], ['Otros activos', otros]],
  };
  const pasivo = {
    corriente: [['Tarjetas de crédito', tc.reduce((a, b) => a + (b.deuda || 0), 0)], ['Cuentas por pagar a proveedores', pos(c.cxp)], ['Anticipos recibidos de clientes', pos(an.recibidos)], ['Saldos a favor de clientes', neg(c.cxc)], ['Obligación por equipos financiados', financiado.reduce((s, x) => s + x.saldo, 0)],
      ...(neg(an.entregados) > 0.5 ? [['Anticipos a proveedores aplicados sin entregar', neg(an.entregados)]] : [])],
    noCorriente: [],
  };
  const sum = (rows) => rows.reduce((a, [, v]) => a + v, 0);
  const A = sum(activo.corriente) + sum(activo.noCorriente), P = sum(pasivo.corriente) + sum(pasivo.noCorriente);
  const year = hasta.slice(0, 4);
  const acumulados = Object.entries(cierres).filter(([y]) => y < year).reduce((a, [, c2]) => a + (+c2.resultado || 0), 0);
  const ejercicio = pyg(movs, `${year}-01-01`, hasta, activos).neta;
  const patrimonio = A - P;
  return { hasta, activo, pasivo, A, P, patrimonio, ppe, tc, cxc: c.cxc, cxp: c.cxp, anticipos: an,
    patrimonioDet: [['Resultado del ejercicio ' + year, ejercicio], ['Resultados de ejercicios anteriores', acumulados], ['Patrimonio inicial y otros ajustes', patrimonio - ejercicio - acumulados]] };
}

// P&G comparativo: mismas filas para varios años (año completo o hasta la misma fecha)
export function pygComparativo(movs, years, cards, activos = [], mismaFecha = null) {
  return years.map((y) => {
    const desde = `${y}-01-01`, hasta = mismaFecha ? `${y}-${mismaFecha}` : `${y}-12-31`;
    const p = pyg(movs, desde, hasta, activos), pp = pagoPasivos(movs, cards, desde, hasta);
    return { y, ...p, pagoPas: pp.total, despues: p.neta - Math.abs(pp.total) };
  });
}

// Gastos programados: genera las causaciones vencidas (fecha de causación <= hoy)
export function addMonths(iso, n) {
  const [y, mo, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1 + n, 1));
  const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(d, last));
  return dt.toISOString().slice(0, 10);
}
export function frecMonths(f) { return { mensual: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 }[f] || 0; }

// ---------- v1.1: pago de pasivos (P&G, filas 28-29 del Excel) ----------
// Pago pasivos = pagos de cuota a TC − avances − compras hechas con TC.
// Positivo: abonaste más de lo que usaste. Negativo: usaste las tarjetas más de lo que pagaste.
export function pagoPasivos(movs, cards, desde, hasta) {
  const porTarjeta = cards.map((c) => {
    const C = U(c), r = { name: c, pagos: 0, avances: 0, compras: 0, movs: [] };
    for (const m of movs) {
      if (m.f < desde || m.f > hasta) continue;
      const e = U(m.e), t = U(m.t), g = U(m.g), s = +m.s || 0, q = +m.q || 0;
      if ((t === PD || t === CAUS) && e === 'CUOTA ' + C) { r.pagos += s - (t === PD ? q : 0); r.movs.push(m); }
      else if ((t === PD || t === CAUS) && e === 'AVANCE ' + C) { r.avances += s - (t === PD ? q : 0); r.movs.push(m); }
      else if ((t === PD || t === CART) && g === C) { r.compras += (U(m.d) === 'INGRESO' && !m.legacyTc ? -1 : 1) * (s - (t === PD ? q : 0)); r.movs.push(m); }
    }
    r.neto = r.pagos - r.avances - r.compras;
    return r;
  });
  const total = porTarjeta.reduce((a, b) => a + b.neto, 0);
  return { porTarjeta, total };
}

// ---------- Reportes diario (REPORTE MES) y anual (REPORTE ANUAL) ----------
// Cada movimiento aporta lo mismo que en el Estado de resultados: ingresos, costos y gastos sin 4x1000,
// y el 4x1000 con los gastos financieros (fin). Así la utilidad diaria/anual cuadra con el P&G.
function repVals(m) {
  const t = U(m.t), s = +m.s || 0, q = +m.q || 0, qq = m.g ? q : (t === PD ? q : 0);
  const r = { ing: 0, cos: 0, gas: 0, fin: m.g ? q : 0 };
  if (t !== CAUS && t !== PD) return r;
  const cl = claseDe(m);
  if (cl === 'ingreso') r.ing += s;
  else if (cl === 'costo') r.cos += s - qq;
  else if (cl === 'gasto') r.gas += s - qq;
  else if (cl === 'financiero') r.fin += s - qq;
  return r;
}
export function reporteDiario(movs, desde, hasta) {
  const days = {};
  for (let d = desde; d <= hasta; d = nextDay(d)) days[d] = { f: d, ing: 0, cos: 0, gas: 0, fin: 0 };
  for (const m of movs) {
    const x = days[m.f]; if (!x) continue;
    const r = repVals(m); x.ing += r.ing; x.cos += r.cos; x.gas += r.gas; x.fin += r.fin;
  }
  return Object.values(days);
}
export function reporteAnual(movs, year, activos = []) {
  const ms = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, ing: 0, cos: 0, gas: 0, fin: 0, dep: 0 }));
  for (const m of movs) {
    if (!m.f.startsWith(year + '-')) continue;
    const x = ms[+m.f.slice(5, 7) - 1], r = repVals(m);
    x.ing += r.ing; x.cos += r.cos; x.gas += r.gas; x.fin += r.fin;
  }
  ms.forEach((x, i) => {
    const a = `${year}-${String(i + 1).padStart(2, '0')}-01`, b = new Date(Date.UTC(+year, i + 1, 0)).toISOString().slice(0, 10);
    for (const af of activos) x.dep += depreciacion(af, b) - depreciacion(af, prevDay(a));
    x.gas += x.dep;
    x.util = x.ing - x.cos - x.gas - x.fin;
  });
  return ms;
}
function nextDay(iso) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); }

// ---------- Presupuesto (hojas PRESUPUESTO y BITACORA PRESUP) ----------
// Un ítem de bitácora aplica a una quincena si desde <= inicio y hasta >= fin de la quincena.
export function quincenas(ym) {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [[`${ym}-01`, `${ym}-15`], [`${ym}-16`, `${ym}-${String(last).padStart(2, '0')}`]];
}
export function presupuestoMes(movs, pres, ym, ingresoReal) {
  const qs = quincenas(ym), items = (pres && pres.items) || [];
  const conceptos = [...new Set(items.filter((i) => qs.some(([a, b]) => i.desde <= a && i.hasta >= b) || i.desde.startsWith(ym)).map((i) => i.concepto))];
  for (const i of items) if (!conceptos.includes(i.concepto)) conceptos.push(i.concepto);
  // orden elegido por el usuario (mantener presionado y arrastrar); los conceptos nuevos van al final
  const orden = (pres && pres.orden) || [];
  if (orden.length) { const pos = (c) => { const k = orden.indexOf(c); return k < 0 ? 1e6 + conceptos.indexOf(c) : k; }; conceptos.sort((a, b) => pos(a) - pos(b)); }
  const rows = conceptos.map((c) => {
    const proy = qs.map(([a, b]) => items.filter((i) => i.concepto === c && i.desde <= a && i.hasta >= b).reduce((s, i) => s + (+i.valor || 0), 0));
    // real = lo pagado; el 4x1000 es gasto financiero y no cuenta contra el rubro
    const real = qs.map(([a, b]) => movs.filter((m) => m.f >= a && m.f <= b && U(m.e) === U(c) && (U(m.t) === CART || U(m.t) === PD)).reduce((s, m) => s + abonoNeto(m), 0));
    return { concepto: c, proy, real, proyMes: proy[0] + proy[1], realMes: real[0] + real[1] };
  }).filter((r) => r.proyMes || r.realMes || items.some((i) => i.concepto === r.concepto && i.desde.slice(0, 7) <= ym));
  const tot = (k, i) => rows.reduce((s, r) => s + (i == null ? r[k] : r[k][i]), 0);
  const ing = ((pres && pres.ingresos) || {})[ym] || lastIngreso(pres, ym);
  const ingresoProy = (+ing.ingreso || 0) + (+ing.extra || 0);
  const gastoProy = tot('proyMes'), gastoReal = tot('realMes');
  const reparto = (pres && pres.reparto) || [0.5, 0.3, 0.2];
  return {
    ym, qs, rows, ing, ingresoProy, ingresoReal, gastoProy, gastoReal,
    q: [0, 1].map((i) => ({ proy: tot('proy', i), real: tot('real', i) })),
    saldoProy: ingresoProy - gastoProy, saldoReal: ingresoReal - gastoReal,
    reparto: reparto.map((p) => p * ingresoProy),
  };
}
function lastIngreso(pres, ym) {
  const ks = Object.keys((pres && pres.ingresos) || {}).filter((k) => k <= ym).sort();
  return ks.length ? pres.ingresos[ks[ks.length - 1]] : { ingreso: 0, extra: 0 };
}
export function setPresupuesto(pres, ym, concepto, qIndex, valor) {
  const [a, b] = quincenas(ym)[qIndex];
  pres.items = pres.items.filter((i) => !(i.concepto === concepto && i.desde <= a && i.hasta >= b && i.desde >= `${ym}-01`));
  if (valor) pres.items.push({ id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), desde: a, hasta: b, concepto, valor, obs: '' });
}

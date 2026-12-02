// Motor contable JyM — replica la lógica de las hojas BANCOS, P&G, CXP y CXC del Excel.
// Campos de un movimiento (mismas columnas de BASEDATOS):
// f=fecha(YYYY-MM-DD) d=grupo e=concepto t=tipo pago g=forma de pago h=id tercero i=tercero
// m=descripción n=subtotal o=iva5 p=iva19 q=4x1000 r=impoconsumo s=total

export const PD = 'PAGO DIRECTO', CAUS = 'CAUSACION', CART = 'CARTERA';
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

// 4x1000: mismas reglas de la columna Q del Excel
export function calcGMF(m) {
  const e = U(m.e), d = U(m.d), g = U(m.g);
  if (e === 'AVANCE TC BBVA *1140' || e === 'AVANCE TC BBVA *3456') return 0;
  if (d === 'INGRESO') return 0;
  if (g === U('Cta Aho BBVA *1927') || g === 'LULOBANK') return Math.round((+m.n || 0) * 0.004 * 100) / 100;
  return 0;
}
export function totalOf(m) {
  return (+m.n || 0) + (+m.o || 0) + (+m.p || 0) + (+m.q || 0) + (+m.r || 0);
}

// Efecto de un movimiento sobre una cuenta bancaria (+ entra, - sale)
export function bankEffect(m, acc) {
  const A = U(acc), d = U(m.d), e = U(m.e), t = U(m.t), g = U(m.g), s = +m.s || 0, q = +m.q || 0;
  let v = 0;
  if (g === A) {
    const isIn =
      d === 'INGRESO' ||
      (d === 'PRESTAMOS' && t === CART) ||
      (d === 'PASIVOS' && e.startsWith('ACREEDORES') && t === PD) ||
      (e.startsWith('AVANCE TC') && t === PD) ||
      (d === 'TRASLADO_DE_FONDOS' && e === 'SALDOS_INICIALES');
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
  if (t === PD && g === C && !(d === 'TRASLADO_DE_FONDOS' && e === 'SALDOS_INICIALES')) egr += s;
  if (t === CART && g === C) egr += s;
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
export function pyg(movs, desde, hasta) {
  const inRange = movs.filter((m) => m.f >= desde && m.f <= hasta);
  const acc = (t) => t === CAUS || t === PD;
  let ingresos = 0, costos = 0, financieros = 0, gmf = 0;
  const porIngreso = {}, porGasto = {}, porCosto = {};
  for (const m of inRange) {
    const d = U(m.d), t = U(m.t), s = +m.s || 0, q = +m.q || 0;
    if (m.g) gmf += q;
    if (!acc(t)) continue;
    if (d === 'INGRESO') { ingresos += s; porIngreso[m.e] = (porIngreso[m.e] || 0) + s; }
    else if (d === 'COSTOS_SERVICIOS') { costos += s; porCosto[m.e] = (porCosto[m.e] || 0) + s; }
    else if (['GASTOS_VARIOS', 'SERVICIOS_PUBLICOS', 'SERVICIOS_GENERALES'].includes(d)) {
      const v = s - (t === PD ? q : 0); porGasto[m.e || d] = (porGasto[m.e || d] || 0) + v;
    } else if (d === 'GASTOS_FINANCIEROS') financieros += s - (t === PD ? q : 0);
  }
  financieros += gmf;
  const gastos = Object.values(porGasto).reduce((a, b) => a + b, 0);
  const bruta = ingresos - costos, operacional = bruta - gastos, neta = operacional - financieros;
  return { ingresos, costos, bruta, gastos, operacional, financieros, gmf, neta, porIngreso, porGasto, porCosto };
}

// Cuentas por cobrar y por pagar por tercero (lógica de hojas CXC / CXP)
export function cartera(movs, terceros) {
  const name = (id, fb) => (terceros.find((t) => t.id === id) || {}).n || fb || id;
  const cxc = {}, cxp = {};
  for (const m of movs) {
    const d = U(m.d), t = U(m.t), s = +m.s || 0, k = m.h || m.i || '—';
    const isC = d === 'PRESTAMOS' || d === 'INGRESO';
    const bag = isC ? cxc : cxp;
    if (t === CAUS) { bag[k] = bag[k] || { id: k, n: name(m.h, m.i), causado: 0, pagado: 0, movs: [] }; bag[k].causado += s; bag[k].movs.push(m); }
    if (t === CART) { bag[k] = bag[k] || { id: k, n: name(m.h, m.i), causado: 0, pagado: 0, movs: [] }; bag[k].pagado += s; bag[k].movs.push(m); }
  }
  const fin = (o) => Object.values(o).map((x) => ({ ...x, saldo: x.causado - x.pagado })).filter((x) => Math.abs(x.saldo) > 0.5).sort((a, b) => b.saldo - a.saldo);
  return { cxc: fin(cxc), cxp: fin(cxp) };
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
      else if ((t === PD || t === CART) && g === C) { r.compras += s - (t === PD ? q : 0); r.movs.push(m); }
    }
    r.neto = r.pagos - r.avances - r.compras;
    return r;
  });
  const total = porTarjeta.reduce((a, b) => a + b.neto, 0);
  return { porTarjeta, total };
}

// ---------- Reportes diario (REPORTE MES) y anual (REPORTE ANUAL) ----------
function repClass(m) {
  const d = U(m.d), t = U(m.t), g = U(m.g);
  if (d.startsWith('SERVICIOS')) return t === CAUS ? 'gas' : null;
  if (t !== CAUS && t !== PD) return null;
  if (d.startsWith('INGRESO')) return 'ing';
  if (d.startsWith('COSTO')) return 'cos';
  if (d.startsWith('GASTOS')) return t === PD && g === 'ANTICIPO CLIENTES' ? null : 'gas';
  return null;
}
export function reporteDiario(movs, desde, hasta) {
  const days = {};
  for (let d = desde; d <= hasta; d = nextDay(d)) days[d] = { f: d, ing: 0, cos: 0, gas: 0 };
  for (const m of movs) {
    if (!days[m.f]) continue;
    const k = repClass(m); if (k) days[m.f][k] += +m.s || 0;
  }
  return Object.values(days);
}
export function reporteAnual(movs, year) {
  const ms = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, ing: 0, cos: 0, gas: 0 }));
  for (const m of movs) {
    if (!m.f.startsWith(year + '-')) continue;
    const k = repClass(m); if (k) ms[+m.f.slice(5, 7) - 1][k] += +m.s || 0;
  }
  ms.forEach((x) => (x.util = x.ing - x.cos - x.gas));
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
  const rows = conceptos.map((c) => {
    const proy = qs.map(([a, b]) => items.filter((i) => i.concepto === c && i.desde <= a && i.hasta >= b).reduce((s, i) => s + (+i.valor || 0), 0));
    const real = qs.map(([a, b]) => movs.filter((m) => m.f >= a && m.f <= b && U(m.e) === U(c) && (U(m.t) === CART || U(m.t) === PD)).reduce((s, m) => s + (+m.s || 0), 0));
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

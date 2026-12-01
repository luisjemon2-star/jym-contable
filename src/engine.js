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
    if (t === PD) gmf += q;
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

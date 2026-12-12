// Lee los datos de una factura a partir de:
//  - el texto del código QR de la factura electrónica de la DIAN
//    (NumFac, FecFac, NitFac, ValFac, ValIva, ValOtroIm, ValTolFac, CUFE…), o
//  - el texto reconocido en una foto de la factura o tiquete (sin QR).
// Devuelve { monto, subtotal, iva, impoconsumo, descuento, propina, fecha, nit, comercio, numero, cufe,
//            items, pago, revisar, origen }.
// Reglas generales (no dependen de un comercio): renglones rearmados por posición, montos distintos de
// NIT, teléfonos, fechas y números de autorización, y total verificado con subtotal + impuestos y con el pago.

const r2 = (x) => Math.round(x * 100) / 100;
const cerca = (a, b) => a > 0 && b > 0 && Math.abs(a - b) <= Math.max(2, a * 0.005);

function num(raw) {
  if (raw == null) return 0;
  const s = String(raw).replace(/[^\d.,]/g, '');
  if (!s) return 0;
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  // "1500.00" o "1.500,00": uno o dos decimales al final
  if (last >= 0 && s.length - last - 1 <= 2) return +(s.slice(0, last).replace(/[.,]/g, '') + '.' + s.slice(last + 1)) || 0;
  return +s.replace(/[.,]/g, '') || 0;
}

const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
function fechaDe(t) {
  let m = t.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = t.match(/\b(\d{1,2})[-/.\s]+(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*\.?[-/.\s]+(20\d{2})\b/i);
  if (m) return `${m[3]}-${String(MESES[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = t.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2})\b/);
  if (m && +m[2] <= 12) return `20${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}
const espaciar = (n) => String(n || '').replace(/\s+/g, '').replace(/^([A-Za-z]+)-?(\d)/, '$1 $2').trim();

// ---------------- QR de la factura electrónica ----------------
// Campos que traen los QR de la DIAN (anexo actual, anexo 2016, documento equivalente POS / CUDE y variantes
// de los proveedores). El orden importa: los nombres más largos primero para no cortar "ValFacIm" como "ValFac".
const QR_CAMPOS = {
  numero: ['numerofactura', 'nrofactura', 'numfactura', 'numfac', 'numds', 'numdoc', 'numdocumento', 'prefijonumero'],
  fecha: ['fechafactura', 'fechaemision', 'fecfac', 'fecds', 'fecemi', 'fecha'],
  hora: ['horafactura', 'horfac', 'hords', 'hora'],
  nit: ['nitfacturador', 'nitemisor', 'nitvendedor', 'nitofe', 'nitfac', 'nitobl', 'nit'],
  adq: ['nitadquiriente', 'docadquiriente', 'nitadq', 'docadq', 'numadq'],
  total: ['valortotalfactura', 'valortotal', 'valtolfac', 'valtotfac', 'valtotds', 'valfacim', 'valtotal', 'valtot', 'totalfactura', 'total'],
  sub: ['valorfactura', 'valorbruto', 'subtotal', 'valfac', 'valds', 'valbruto'],
  iva: ['valoriva', 'valiva', 'valimp1', 'iva'],
  otro: ['valorotrosimpuestos', 'valotroim', 'valotrosim', 'valotrosimp', 'valimpconsumo', 'valinc', 'valimp2', 'valimp', 'inc', 'impoconsumo'],
  cufe: ['cufe', 'cude', 'cuds', 'cuns', 'documentkey'],
  url: ['qrcode', 'urlqr', 'url'],
};
const QR_ALIAS = Object.entries(QR_CAMPOS).flatMap(([k, v]) => v.map((a) => [a, k])).sort((x, y) => y[0].length - x[0].length);
const QR_RE = new RegExp(`(?:^|[^A-Za-z0-9])(${QR_ALIAS.map((x) => x[0]).join('|')})\\s*[:=]`, 'gi');

// Fecha del QR: 2026-12-12, 12/12/2026, o compacta 20261212 / 20261212143000 (anexo 2016)
function fechaQr(v) {
  const m = String(v || '').match(/\b(20\d{2})(\d{2})(\d{2})(\d{2})?(\d{2})?/);
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return { f: `${m[1]}-${m[2]}-${m[3]}`, h: m[4] ? `${m[4]}:${m[5] || '00'}` : '' };
  return { f: fechaDe(String(v || '')), h: '' };
}
const numQr = (v) => { const s = String(v || '').trim().replace(/^\$\s*/, ''); return /^\d+(\.\d{1,2})?$/.test(s) ? +s : num(s); };

export function parseQrDian(texto) {
  let t = String(texto || '').replace(/\r/g, '\n');
  // QR en forma de enlace con parámetros (…?NumFac=…&ValTolFac=…): se separan los parámetros
  if (/^https?:\/\//i.test(t.trim()) && /[?&][A-Za-z]+=/.test(t)) {
    try { const u = new URL(t.trim()); t = [...u.searchParams].map(([k, v]) => `${k}=${v}`).join('\n') + '\n' + t; } catch {}
  }
  // Ubica cada campo conocido, esté en su propio renglón o todos seguidos en una sola línea
  const kv = {};
  const marcas = [...t.matchAll(QR_RE)].map((m) => ({ k: m[1].toLowerCase(), ini: m.index + m[0].length, pos: m.index + m[0].indexOf(m[1]) }));
  marcas.forEach((m, i) => {
    const fin = i + 1 < marcas.length ? marcas[i + 1].pos : t.length;
    let v = t.slice(m.ini, fin);
    if (/^\s*\n/.test(v) === false) v = v.split('\n')[0];
    v = v.replace(/^[\s"']+|[\s"',;|&]+$/g, '');
    const campo = QR_ALIAS.find((a) => a[0] === m.k)[1];
    if (v && kv[campo] == null) kv[campo] = v;
  });
  // Solo es QR de la DIAN si trae algún campo propio (NumFac, ValTolFac, NitFac…) o el CUFE/CUDE;
  // palabras sueltas como "TOTAL:" o "NIT:" de un tiquete fotografiado no cuentan.
  const GENERICOS = new Set(['total', 'iva', 'nit', 'fecha', 'hora', 'subtotal', 'inc', 'impoconsumo', 'url', 'numdoc']);
  const propio = marcas.some((m) => !GENERICOS.has(m.k));
  let cufe = (kv.cufe || '').match(/[0-9a-f]{40,}/i)?.[0] || '';
  if (!cufe) cufe = (t.match(/documentkey=([0-9a-f]{40,})/i) || t.match(/\b([0-9a-f]{96})\b/i) || [])[1] || '';
  const total = numQr(kv.total), iva = numQr(kv.iva), otro = numQr(kv.otro);
  let sub = numQr(kv.sub);
  if (!propio && !cufe) return null;
  if (!total && !cufe && !sub) return null;
  if (!sub && total) sub = total - iva - otro;
  const fh = fechaQr(kv.fecha), hora = (String(kv.hora || '').match(/\d{1,2}:\d{2}/) || [])[0] || fh.h;
  const url = (t.match(/https?:\/\/\S*dian\.gov\.co\S*/i) || [])[0] || (cufe ? `https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=${cufe}` : '');
  const monto = total || (sub ? sub + iva + otro : 0);
  return {
    origen: 'qr', monto: r2(monto), subtotal: r2(sub), iva: r2(iva), impoconsumo: r2(otro),
    descuento: 0, propina: 0, fecha: fh.f, hora,
    nit: String(kv.nit || '').replace(/[^\dKk-]/g, ''), adquiriente: String(kv.adq || '').replace(/[^\dKk-]/g, ''),
    numero: espaciar(String(kv.numero || '').split(/\s{2,}/)[0]), comercio: '', cufe, url, items: [], pago: '', revisar: !monto,
  };
}

// ---------------- Renglones a partir de la posición de cada línea en la foto ----------------
// lines: [{ t, p: [[x,y] ×4] }] con las esquinas en orden: sup-izq, sup-der, inf-der, inf-izq
export function renglones(lines) {
  const L = (lines || []).filter((l) => l && l.t && Array.isArray(l.p) && l.p.length >= 4);
  if (!L.length) return '';
  // Inclinación de la foto: mediana del ángulo del borde superior de las líneas más largas
  const ang = L.map((l) => { const [a, b] = l.p; return { w: Math.hypot(b[0] - a[0], b[1] - a[1]), a: Math.atan2(b[1] - a[1], b[0] - a[0]) }; })
    .filter((x) => x.w > 0).sort((x, y) => y.w - x.w).slice(0, Math.max(3, Math.ceil(L.length / 2))).map((x) => x.a).sort((x, y) => x - y);
  const th = ang.length ? ang[Math.floor(ang.length / 2)] : 0, c = Math.cos(-th), s = Math.sin(-th);
  const rot = ([x, y]) => [x * c - y * s, x * s + y * c];
  const it = L.map((l) => {
    const q = l.p.map(rot), ys = q.map((v) => v[1]), xs = q.map((v) => v[0]);
    const top = Math.min(...ys), bot = Math.max(...ys);
    return { t: String(l.t).trim(), cy: (top + bot) / 2, h: Math.max(1, bot - top), x: Math.min(...xs) };
  });
  const hs = it.map((x) => x.h).sort((a, b) => a - b), hm = hs[Math.floor(hs.length / 2)];
  it.sort((a, b) => a.cy - b.cy);
  const rows = [];
  for (const x of it) {
    const r = rows[rows.length - 1];
    if (r && Math.abs(x.cy - r.cy) < hm * 0.55) { r.items.push(x); r.cy = (r.cy * (r.items.length - 1) + x.cy) / r.items.length; }
    else rows.push({ cy: x.cy, items: [x] });
  }
  return rows.map((r) => r.items.sort((a, b) => a.x - b.x).map((x) => x.t).join('   ')).join('\n');
}

// ---------------- Montos ----------------
// Renglones con NIT, teléfono, autorización, fechas, direcciones o documentos: no traen montos de dinero
const NO_MONTO = /\bnit\b|n\.i\.t|\btel\b|tel[eé]fono|celular|\bcel\b|whatsapp|autoriza|resoluci|habilita|\bdesde\b|\bhasta\b|rango|vigencia|prefijo|\bc\.?\s?c\b|c[eé]dula|documento|cufe|cude|\bref\b|referencia|c[oó]digo|terminal|aprobaci|\brrn\b|\bfactura\b|\bno\.?\s*(pos|fe|fac)|\bpos\s*\d|\bfecha|\bhora\b|vence|email|e-mail|correo|www|direcci|\bdir\b|\bcalle\b|\bcra\b|\bcl\b|barrio|\bbrr\b|consecutivo|transacci/i;
// Montos de un renglón: sin porcentajes, horas, fechas, ni números largos sin separadores (NIT, teléfonos)
function montos(linea) {
  if (NO_MONTO.test(linea)) return [];
  const out = [];
  const re = /(\$\s?)?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+[.,]\d{1,2}|\d{1,7})(?![\d%:/]|-\d)(?!\s*%)/g;
  let m;
  while ((m = re.exec(linea))) {
    const raw = m[2], prev = linea.slice(Math.max(0, m.index - 1), m.index);
    if (/[\d/:.,-]/.test(prev)) continue;
    if (/^\d+$/.test(raw) && !m[1] && raw.length > 6) continue; // NIT, teléfono, código sin separadores
    if (/^\d+$/.test(raw) && !m[1] && raw.length < 3) continue; // cantidades sueltas
    const v = num(raw);
    if (v > 0 && v < 1e9) out.push(v);
  }
  return out;
}
const montoFinal = (l) => { const ms = montos(l); return ms.length ? ms[ms.length - 1] : 0; };
const esSoloMonto = (l) => /^[\s$]*(cop)?\s*[\d.,]+\s*$/i.test(l);

const ET = {
  sub: /sub\s*-?\s*total|valor\s*parcial|total\s*bruto|vr\.?\s*bruto|valor\s*antes|total\s*sin\s*iva|neto\s*gravado/i,
  total: /\b(valor\s*total|total\s*(a\s*pagar|factura|venta|neto|general|cop|pagado)?|neto\s*a\s*pagar|vr\.?\s*total|vlr\.?\s*total|importe\s*total)\b/i,
  iva: /\biva\b|impuesto\s*al\s*valor/i,
  inc: /impo\s*-?\s*consumo|\binc\b|\bi\.n\.c\b|impuesto\s*(nacional\s*)?(al\s*)?consumo|\bico\b/i,
  desc: /descuento|\bdcto|\bdesc\.?\s|ahorro/i,
  prop: /propina|servicio\s*voluntario/i,
  cambio: /cambio|vueltas|devuelta/i,
  pago: /efectivo|tarjeta|t\.?\s*d[eé]bito|t\.?\s*cr[eé]dito|nequi|daviplata|transferencia|bre-?b|recibido|pag[oó]\s*con|medio\s*de\s*pago|forma\s*de\s*pago/i,
  otro: /retenci|impuesto\s*saludable|ultraprocesad|bolsa|\bica\b/i, // se leen para no correr el orden de las columnas
};
const NO_TOTAL = /sub\s*-?\s*total|total\s*(items?|art[ií]culos?|unidades|cantidad|iva|impuestos?|descuentos?|bruto|productos|l[ií]neas|ahorro|piezas)|base|cantidad\s*total|valor\s*parcial/i;
const NO_IVA = /base|exento|excluid|sin\s*iva|antes\s*de\s*iva|total\s*sin|r[eé]gimen|responsable/i;
function etiquetaDe(l) {
  for (const k of ['sub', 'otro', 'prop', 'desc', 'inc', 'iva', 'cambio', 'total', 'pago']) {
    if (!ET[k].test(l)) continue;
    if (k === 'total' && NO_TOTAL.test(l)) continue;
    if (k === 'iva' && NO_IVA.test(l)) continue;
    return k;
  }
  return '';
}

// ¿Los valores leídos cuadran? total = subtotal − descuento + IVA + INC (+ propina), o total = pago − cambio
function resolver(v) {
  const max = (a) => (a && a.length ? Math.max(...a.filter((x) => x > 0), 0) : 0);
  const sub = max(v.sub), iva = max(v.iva), inc = max(v.inc), desc = max(v.desc), prop = max(v.prop), cambio = max(v.cambio);
  const pagos = (v.pago || []).filter(Boolean).map((p) => (cambio && p > cambio ? r2(p - cambio) : p));
  const calc = sub ? r2(sub - desc + iva + inc) : 0;
  const totales = [...new Set((v.total || []).filter(Boolean))].sort((a, b) => b - a);
  const cuadra = (x) => cerca(x, calc) || cerca(x, calc + prop) || pagos.some((p) => cerca(x, p));
  let total = totales.find(cuadra) || 0, ok = !!total;
  if (!total && calc && pagos.some((p) => cerca(p, calc) || cerca(p, calc + prop))) { total = pagos.find((p) => cerca(p, calc) || cerca(p, calc + prop)); ok = true; }
  if (!total) total = totales[0] || calc || pagos[0] || 0;
  return { total, ok, sub, iva, inc, desc, prop };
}
const cuadraVals = (v) => resolver(v).ok;

// Valores por etiqueta: en su mismo renglón o, si los nombres y los valores vienen en bloques
// separados (columnas), emparejados en el orden en que aparecen.
function valoresEtiquetados(lineas) {
  const vals = { sub: [], total: [], iva: [], inc: [], desc: [], prop: [], cambio: [], pago: [], otro: [] };
  const sinValor = [];
  lineas.forEach((l, i) => {
    const k = etiquetaDe(l);
    if (!k) return;
    const v = montoFinal(l.replace(/\d+([.,]\d+)?\s*%/g, ' '));
    if (v || /[\s:](0[.,]00|0)\s*$/.test(l)) { vals[k].push(v); if (k === 'pago') vals.pagoTxt = (vals.pagoTxt || '') + ' ' + l; }
    else sinValor.push({ i, k, l });
  });
  if (sinValor.length) {
    // grupos de etiquetas seguidas
    const grupos = [];
    for (const p of sinValor) { const g = grupos[grupos.length - 1]; if (g && p.i - g[g.length - 1].i <= 2) g.push(p); else grupos.push([p]); }
    const usados = new Set();
    for (const g of grupos) {
      // tramo de valores sueltos (incluye 0,00) que viene después del grupo
      const run = [];
      for (let i = g[0].i + 1; i < lineas.length; i++) {
        if (usados.has(i)) continue;
        if (esSoloMonto(lineas[i])) run.push(i);
        else if (run.length && run.length >= g.length) break;
      }
      if (run.length < Math.min(g.length, 2)) continue;
      // se prueban desplazamientos y se elige el emparejamiento que cuadra (subtotal + impuestos = total, o pago)
      const asignar = (off) => { const o = {}; g.forEach((p, k) => { const i = run[k + off]; if (i != null) (o[p.k] = o[p.k] || []).push({ i, v: num(lineas[i]) }); }); return o; };
      let mejor = null;
      for (let off = 0; off <= Math.max(0, run.length - 1) && !mejor; off++) {
        const o = asignar(off);
        const prueba = {}; for (const k in vals) prueba[k] = Array.isArray(vals[k]) ? [...vals[k], ...((o[k] || []).map((x) => x.v))] : vals[k];
        if (cuadraVals(prueba)) mejor = o;
      }
      const o = mejor || asignar(0);
      for (const k in o) for (const x of o[k]) { usados.add(x.i); vals[k].push(x.v); }
      if (o.pago) vals.pagoTxt = (vals.pagoTxt || '') + ' ' + g.filter((p) => p.k === 'pago').map((p) => p.l).join(' ');
    }
  }
  return vals;
}

// ---------------- Comercio, NIT y número ----------------
const SOCIEDAD = /\b(s\.?\s?a\.?\s?s\.?|s\.?\s?a\.?|ltda\.?|e\.?\s?u\.?|s\.?\s?en\s?c\.?|&\s*c[ií]a|cooperativa|droguer[ií]a|supermercados?|almac[eé]n(es)?|restaurante|tienda|ferreter[ií]a|panader[ií]a|estaci[oó]n\s*de\s*servicio|farmacia|cl[ií]nica|hotel|parqueadero)\b/i;
const DIRECCION = /^(cl|cll|calle|cra|kra|kr|carrera|av|avda|avenida|dg|diagonal|tv|transversal|km|mz|manzana)\b|#|\bbrr\b|barrio|\blocal\b|\blc\b|\bpiso\b|\bof\.?\s?\d|centro\s*comercial|\bbodega\b/i;
const NO_COMERCIO = /factura|\bnit\b|n\.i\.t|r[ée]gimen|responsable|resoluci|fecha|tel[eé]f|\btel\b|\bcel\b|www|@|\bcaja\b|cajer|cliente|adquir|se[ñn]or|vend|\bmesa\b|mesero|\biva\b|gran\s*contribuyente|autorretenedor|actividad|documento|equivalente|electr[oó]nica|\bventa\b|\bpos\b|ticket|tiquete|recibo|comprobante|ciudad|e-?mail/i;
const limpioNombre = (l) => l.split(/\s{2,}|\bnit\b|n\.i\.t/i)[0].replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ0-9&.,\- ]/g, ' ').replace(/\s+/g, ' ').trim();
function comercioDe(lineas) {
  const corte = lineas.findIndex((l) => /factura|cliente|adquir|se[ñn]or|fecha/i.test(l));
  const zona = lineas.slice(0, corte > 0 ? Math.min(corte, 10) : 8);
  const ok = (l) => (l.match(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/g) || []).length >= 3 && !DIRECCION.test(l) && !NO_COMERCIO.test(l);
  // el nombre suele ser el primer renglón del tiquete; si no sirve, el que tenga S.A.S., LTDA, etc.
  const primero = zona.map(limpioNombre).slice(0, 2).find(ok);
  if (primero) return primero.slice(0, 60);
  const conSoc = zona.map(limpioNombre).find((l) => SOCIEDAD.test(l) && !DIRECCION.test(l) && !NO_COMERCIO.test(l.replace(SOCIEDAD, '')));
  if (conSoc) return conSoc.slice(0, 60);
  const iNit = zona.findIndex((l) => /\bnit\b|n\.i\.t/i.test(l));
  if (iNit >= 0) {
    const antes = limpioNombre(zona[iNit]);
    if (ok(antes)) return antes.slice(0, 60);
    for (let k = iNit - 1; k >= 0; k--) { const c = limpioNombre(zona[k]); if (ok(c)) return c.slice(0, 60); }
  }
  return (zona.map(limpioNombre).find(ok) || '').slice(0, 60);
}
function nitDe(t) {
  // NIT del vendedor: el primero que aparece antes de los datos del cliente
  const corte = t.search(/cliente|adquir|se[ñn]or(a)?\s*:|comprador/i);
  const zona = corte > 0 ? t.slice(0, corte) : t;
  const re = /(?:\bnit\b|n\.i\.t)\.?\s*[:#.]?\s*(\d[\d.\s]{5,14}(?:\s*-\s*\d)?)/i;
  const m = zona.match(re) || t.match(re);
  return m ? m[1].replace(/[^\d-]/g, '').replace(/^-+|-+$/g, '') : '';
}
function numeroDe(t) {
  const pre = t.match(/\b(POS|FE|FEV|FV|FAC|FC|FCE|SETP|SETT|DS|DE)\s*(?:No\.?|N[°º]\.?|#)?\s*-?\s*(\d{2,12})\b/);
  if (pre) return pre[1] + ' ' + pre[2];
  const m = t.match(/(?:factura|fact\.?|documento\s*equivalente|tiquete|ticket|recibo)[^\n]{0,40}?(?:n[°ºo]\.?|#|no\.?|n[uú]mero)\s*:?\s*([A-Z]{0,6}\s?-?\s?\d{1,12})/i)
    || t.match(/^\s*(?:n[°ºo]\.?|no\.)\s*:?\s*([A-Z]{1,6}\s?-?\s?\d{2,12})\b/im)
    || t.match(/\b((?:FE|FEV|POS|FV|FAC|FC|SETP|SETT)\s?-?\s?\d{2,12})\b/);
  return m ? espaciar(m[1]) : '';
}
function fechaFactura(lineas, t) {
  const l = lineas.find((x) => /fecha/i.test(x) && !/vence|venc|vto|l[ií]mite|resoluci|autoriza|desde|hasta|vigencia/i.test(x) && fechaDe(x));
  if (l) return fechaDe(l.split(/vence|venc|vto/i)[0]) || fechaDe(l);
  const otras = lineas.filter((x) => !/vence|venc|vto|resoluci|autoriza|vigencia|desde|hasta/i.test(x));
  return fechaDe(otras.join('\n')) || fechaDe(t);
}
function medioPago(t) {
  if (/efectivo|cash/i.test(t)) return 'efectivo';
  if (/nequi/i.test(t)) return 'nequi';
  if (/daviplata/i.test(t)) return 'daviplata';
  if (/cr[eé]dito|t\.?\s*cr[eé]d|visa|master|amex|diners/i.test(t)) return 'tarjeta';
  if (/d[eé]bito|t\.?\s*d[eé]b/i.test(t)) return 'debito';
  if (/transferencia|bre-?b/i.test(t)) return 'transferencia';
  return '';
}

// ---------------- Productos ----------------
const TITULOS_TABLA = /descripci[oó]n|nombre|producto|art[ií]culo|\bart\b|detalle|concepto|\bitems?\b/i;
const TITULOS_COLS = /\bcant|precio|valor|\btotal|\bvr\b|v\/r|\bund|unid|\bum\b|u\/m|importe|\bref/i;
const FIN_TABLA = /sub\s*-?\s*total|valor\s*parcial|\btotal\b|\biva\b|base\s*grav|impo\s*-?\s*consumo|\binc\b|descuento|retenci|impuesto|efectivo|cambio|tarjeta|recibido|propina|forma\s*de\s*pago|medio\s*de\s*pago|cufe|gracias|n[uú]mero\s*de\s*items|cantidad\s*de\s*(items|art)|\bcantidad\s*:|\bdcto\b|\bdesc\.?\s/i;
const NO_PRODUCTO = /\bnit\b|factura|fecha|vence|cliente|adquir|vend|cajer|mesero|\bmesa\b|atendid|direcci|\bdir\b|tel[eé]f|\btel\b|email|e-mail|ciudad|r[eé]gimen|resoluci|autoriza|responsable|\bpos\b\s*\d|consecutivo|\bcaja\b|turno|terminal|cufe|propina|\bcantidad\b|^\s*(cant|precio|valor|vr|und|unid|ref|referencia|descripci[oó]n|nombre|art)\b/i;
const UNIDAD = /^\d+([.,]\d+)?(ml|l|lt|lts|g|gr|grs|kg|kgs|cc|oz|und|un|uds|mg|cm|mm|m|mts|w|v|mah|gb|tb)$|^x\d+$/i;
function limpiarProducto(l) {
  const toks = l.replace(/[*#|_•·]+/g, ' ').replace(/\$\s?[\d.,]+/g, ' ').split(/\s+/).filter(Boolean);
  const out = [];
  for (const t of toks) {
    if (/^[\d.,]+%?$/.test(t)) continue; // precios, cantidades, porcentajes
    if (/^(u\/?m|und|un|uds|cant|unid)[:.]?$|^x$/i.test(t)) continue; // marcas de unidad sueltas
    if (UNIDAD.test(t)) { out.push(t.toLowerCase()); continue; } // 600ml, 1kg, x12
    if (/\d/.test(t) && /[a-z]/i.test(t) && t.replace(/[^\d]/g, '').length >= 2) continue; // códigos tipo 45F00, AB123
    out.push(t);
  }
  return out.join(' ').replace(/\s+/g, ' ').replace(/^[-–:.,\s]+|[-–:.,\s]+$/g, '').trim();
}
export function parseItems(texto) {
  const lineas = String(texto || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // inicio: la fila de títulos de la tabla; si no hay, después del último dato de encabezado
  // fila de títulos: "Descripción … Cant … Valor", o un título corto solo ("DESCRIPCION", "Item")
  let ini = lineas.findIndex((l, i) => TITULOS_TABLA.test(l) && !/cliente|adquir|factura/i.test(l) && ([l, lineas[i + 1] || '', lineas[i + 2] || ''].some((x) => TITULOS_COLS.test(x)) || l.split(/\s+/).length <= 3));
  if (ini >= 0) {
    ini++;
    while (ini < lineas.length && /^\s*(cant\.?|cantidad|precio|valor|vr\.?\s*unit\.?|v\/r|total|und|unid|ref\.?|referencia)\s*$/i.test(lineas[ini])) ini++;
  } else {
    ini = 0;
    lineas.forEach((l, i) => { if (/\bnit\b|fecha|cliente|vend|cajer|\bmesa\b|factura|direcci|tel[eé]f|email|ciudad|r[eé]gimen/i.test(l) && !FIN_TABLA.test(l) && i < lineas.length - 1) ini = i + 1; });
  }
  let fin = lineas.findIndex((l, i) => i >= ini && FIN_TABLA.test(l));
  if (fin < 0) fin = lineas.length;
  const out = [];
  for (const l0 of lineas.slice(ini, fin)) {
    if (NO_PRODUCTO.test(l0)) continue;
    let l = limpiarProducto(l0);
    if (!/[A-Za-zÁÉÍÓÚÑáéíóúñ]{3,}/.test(l)) continue;
    l = l.charAt(0).toUpperCase() + l.slice(1).toLowerCase();
    if (!out.some((x) => x.toLowerCase() === l.toLowerCase())) out.push(l);
  }
  return out.slice(0, 8);
}

// Confusiones típicas al leer fotos: O↔0, l/I↔1, S↔5 dentro de números; 0↔O dentro de palabras
export function normalizarOCR(texto) {
  return String(texto || '').split(/\r?\n/).map((l) => l
    .replace(/\b([\d$][\dOoIlS.,]*[\d][\dOoIlS.,]*)\b/g, (m) => (/[OoIlS]/.test(m) && (m.match(/\d/g) || []).length >= 2 ? m.replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5') : m))
    .replace(/\b([A-Za-z]+)0([A-Za-z]+)\b/g, '$1O$2')
    .replace(/\bl\s?V\s?A\b|\b1VA\b|\bIV4\b/g, 'IVA')
    .replace(/\bT\s?O\s?T\s?A\s?L\b/gi, (m) => m.replace(/\s/g, ''))).join('\n');
}

// ---------------- Foto ----------------
export function parseTextoFactura(texto) {
  const t = normalizarOCR(texto);
  const lineas = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const v = valoresEtiquetados(lineas);
  const { total, ok, sub, iva, inc, desc, prop } = resolver(v);
  const revisar = !ok;
  if (!total) return null;
  return {
    origen: 'foto', monto: r2(total),
    subtotal: r2(sub && sub <= total ? sub : Math.max(0, total - iva - inc - prop + desc)),
    iva: r2(iva < total ? iva : 0), impoconsumo: r2(inc < total ? inc : 0), descuento: r2(desc), propina: r2(prop < total ? prop : 0),
    fecha: fechaFactura(lineas, t), nit: nitDe(t), numero: numeroDe(t), comercio: comercioDe(lineas),
    cufe: ((t.match(/CU[FD]E\s*[:#]?\s*([0-9a-f]{40,})/i) || [])[1] || ''),
    items: parseItems(t), pago: medioPago((v.pagoTxt || '') + ' ' + lineas.filter((l) => ET.pago.test(l)).join(' ')), revisar,
  };
}

export function parseFactura(texto, lines) {
  const filas = lines && lines.length ? renglones(lines) : '';
  if (filas) {
    // Foto: manda la lectura de la foto (trae comercio y productos); del QR impreso solo se toma el CUFE
    const a0 = parseTextoFactura(filas);
    if (a0 && !a0.revisar) { const q = parseQrDian(texto); if (q && q.cufe) { a0.cufe = q.cufe; a0.url = q.url; } return a0; }
    const q = parseQrDian(texto);
    if (q && q.monto) return q;
  } else {
    const qr = parseQrDian(texto);
    if (qr) return qr;
  }
  if (filas) {
    const a = parseTextoFactura(filas);
    if (a && !a.revisar) return a;
    const b = parseTextoFactura(texto);
    if (b && !b.revisar) return b;
    return a || b;
  }
  return parseTextoFactura(texto);
}

// Detalle del movimiento: número de factura y productos
export function detalleFactura(f) {
  const prod = (f.items || []).join(', ');
  return [f.numero && 'Factura ' + f.numero, prod].filter(Boolean).join(' · ');
}

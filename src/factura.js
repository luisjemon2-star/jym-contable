// Lee los datos de una factura a partir de:
//  - el texto del código QR de la factura electrónica de la DIAN
//    (NumFac, FecFac, NitFac, ValFac, ValIva, ValOtroIm, ValTolFac, CUFE…), o
//  - el texto reconocido en una foto de la factura (sin QR).
// Devuelve { monto, subtotal, iva, impoconsumo, fecha, nit, comercio, numero, cufe, origen }.

function num(raw) {
  if (raw == null) return 0;
  let s = String(raw).replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  // "1500.00" o "1.500,00": dos decimales al final
  if (last >= 0 && s.length - last - 1 <= 2) return +(s.slice(0, last).replace(/[.,]/g, '') + '.' + s.slice(last + 1)) || 0;
  return +s.replace(/[.,]/g, '') || 0;
}
const r2 = (x) => Math.round(x * 100) / 100;

function fechaISO(t) {
  let m = t.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}

// QR de la factura electrónica: líneas "Clave: valor" o "Clave=valor"
export function parseQrDian(texto) {
  const t = String(texto || '');
  const kv = {};
  for (const m of t.matchAll(/([A-Za-z]{3,20})\s*[:=]\s*([^\n\r]*)/g)) kv[m[1].toLowerCase()] = m[2].trim();
  const cufe = kv.cufe || kv.cude || kv.cuds || (t.match(/documentkey=([0-9a-f]{40,})/i) || [])[1] || '';
  const total = num(kv.valtolfac || kv.valtotfac || kv.valtotal || kv.valtot);
  if (!total && !cufe) return null;
  const iva = num(kv.valiva);
  const otro = num(kv.valotroim || kv.valinc || kv.valimp);
  const sub = num(kv.valfac) || (total ? total - iva - otro : 0);
  return {
    origen: 'qr',
    monto: r2(total || sub + iva + otro),
    subtotal: r2(sub),
    iva: r2(iva),
    impoconsumo: r2(otro),
    fecha: fechaISO(kv.fecfac || kv.fecds || kv.fecha || ''),
    nit: (kv.nitfac || kv.nitofe || kv.nit || '').replace(/[^\dKk-]/g, ''),
    numero: kv.numfac || kv.numds || kv.numdoc || '',
    comercio: '',
    cufe,
    items: [],
  };
}

// Productos de la factura (solo vienen en la foto; el QR de la DIAN no los trae).
// Toma las líneas con texto entre el encabezado y el subtotal/total, sin códigos, cantidades ni precios.
const ENCABEZADO = /\bnit\b|factura|fecha|resoluci|direcci|\btel|cliente|\bc\.?c\.?\b|caja|cajer|vendedor|\bhora\b|r[ée]gimen|www|@|descripci|cant\b|cantidad|v\/?r\.?\s*unit|valor\s*unit|art[ií]culo|producto|c[oó]digo|prefijo|autoriza|responsable|actividad|pos\b|terminal|mesa|mesero|atendid/i;
const PIE = /sub\s*-?\s*total|total|\biva\b|base\s*grav|impo\s*consumo|\binc\b|efectivo|cambio|tarjeta|recibido|propina|descuento|forma\s*de\s*pago|medio\s*de\s*pago|cufe|gracias/i;
export function parseItems(texto) {
  const lineas = String(texto || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let fin = lineas.findIndex((l) => PIE.test(l));
  if (fin < 0) fin = lineas.length;
  let ini = 0;
  for (let i = 0; i < fin; i++) if (ENCABEZADO.test(lineas[i])) ini = i + 1;
  if (ini === 0) ini = Math.min(1, fin); // la primera línea suele ser el nombre del comercio
  const out = [];
  for (const l0 of lineas.slice(ini, fin)) {
    if (ENCABEZADO.test(l0)) continue;
    let l = l0
      .replace(/\$?\s?\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?\s*[A-Z]?$/g, '') // precio al final
      .replace(/^\s*[\d.,]+\s*(x|und|un|uds|kg|gr|lt)?\.?\s+/i, '') // cantidad o código al inicio
      .replace(/^\d{4,}\s*/, '') // código de barras
      .replace(/\s+\d+(?:[.,]\d+)?\s*%?$/, '') // cantidad o % al final
      .replace(/[*#|_]+/g, ' ').replace(/\s+/g, ' ').trim();
    if ((l.match(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/g) || []).length < 3) continue;
    l = l.charAt(0).toUpperCase() + l.slice(1).toLowerCase();
    if (!out.some((x) => x.toLowerCase() === l.toLowerCase())) out.push(l);
  }
  return out.slice(0, 8);
}

// Texto de una foto (OCR): busca el total, el IVA, el NIT, la fecha, el nombre del comercio y los productos
export function parseTextoFactura(texto) {
  const t = String(texto || '');
  const lineas = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const montoEn = (l) => {
    const ms = [...l.matchAll(/\$?\s?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d{4,}(?:[.,]\d{1,2})?)/g)].map((x) => num(x[1]));
    return ms.length ? ms[ms.length - 1] : 0;
  };
  // El total puede venir en la misma línea o en la siguiente
  const buscar = (re, evitar) => {
    let mejor = 0;
    lineas.forEach((l, i) => {
      if (!re.test(l) || (evitar && evitar.test(l))) return;
      const v = montoEn(l) || (lineas[i + 1] ? montoEn(lineas[i + 1]) : 0);
      if (v > mejor) mejor = v;
    });
    return mejor;
  };
  let total = buscar(/total\s*(a\s*pagar|factura|neto)?|valor\s*total|neto\s*a\s*pagar/i, /sub\s*-?\s*total|total\s*items|total\s*art/i);
  if (!total) total = Math.max(0, ...lineas.map(montoEn).filter((v) => v < 1e9));
  const iva = buscar(/\biva\b/i, /base|excluid|exento|sin\s*iva/i);
  const inc = buscar(/impo\s*consumo|\binc\b|impuesto\s*(al|nacional)\s*consumo/i);
  const nit = ((t.match(/NIT\.?\s*[:#]?\s*([\d.]{6,15}\s*-?\s*\d?)/i) || [])[1] || '').replace(/[^\d-]/g, '');
  const comercio = (lineas.find((l) => /[A-Za-zÁÉÍÓÚÑ]{3}/.test(l) && !/factura|nit|régimen|regimen|resoluci|fecha|dirección|direccion|tel|www|@|caja|cajero|^\d/i.test(l)) || '').slice(0, 60);
  const numero = (t.match(/(?:factura|fact\.?|n[°ºo]\.?)\s*(?:electr[oó]nica\s*)?(?:de\s*venta\s*)?(?:n[°ºo]\.?|#|no\.?)?\s*([A-Z]{0,6}\s?-?\d{2,12})/i) || [])[1] || '';
  if (!total) return null;
  return {
    origen: 'foto',
    monto: r2(total),
    subtotal: r2(Math.max(0, total - iva - inc)),
    iva: r2(iva < total ? iva : 0),
    impoconsumo: r2(inc < total ? inc : 0),
    fecha: fechaISO(t),
    nit,
    numero: numero.replace(/\s/g, ''),
    comercio,
    cufe: ((t.match(/CUFE\s*[:#]?\s*([0-9a-f]{40,})/i) || [])[1] || ''),
    items: parseItems(t),
  };
}

export function parseFactura(texto) {
  return parseQrDian(texto) || parseTextoFactura(texto);
}

// Detalle del movimiento: número de factura y productos
export function detalleFactura(f) {
  const prod = (f.items || []).join(', ');
  return [f.numero && 'Factura ' + f.numero, prod].filter(Boolean).join(' · ');
}

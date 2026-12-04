// Lectura de avisos de bancos (notificaciones push, SMS o correos) para proponer el registro contable.
// Solo interpreta el texto que ya llegó al celular: valor, dirección (entra/sale), últimos 4 dígitos y comercio.

function numero(raw) {
  let s = String(raw).replace(/[.,]+$/, '');
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  if (last >= 0 && s.length - last - 1 === 2) return +(s.slice(0, last).replace(/[.,]/g, '') + '.' + s.slice(last + 1));
  return +s.replace(/[.,]/g, '');
}
export function parseMonto(txt) {
  const t = String(txt);
  // 1) "Valor enviado $ 50.000,00", "Compraste COP10.000,00", "por $45.900"
  const m = t.match(/(?:\$|COP|cop)\s?(\d[\d.,]*)/);
  if (m) return numero(m[1]);
  // 2) Sin símbolo: "Recibiste 42.000 de…", "Enviaste 50.000 a…", "Valor: 15.000"
  const v = t.match(/\b(?:recibiste|enviaste|pagaste|compraste|transferiste|retiraste|te enviaron|valor(?: enviado| recibido| de la compra| de la transacci[oó]n| total)?:?)\s*(?:por\s*)?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d{4,})/i);
  return v ? numero(v[1]) : 0;
}

const IN_RE = /recibi(ste|do|ó)|recibiste plata|te (envi|transfiri|consign|abon)|abono a tu|consignaci[oó]n (a|en) tu|ingres[oó] a tu|dep[oó]sito|te lleg[oó]|transferencia recibida|reintegro|devoluci[oó]n/i;
const OUT_RE = /valor enviado|tu env[ií]o|enviaste|compraste|pagaste|transferiste|retiraste|compra por|pago (de|a|por)\b/i;
const LAST4_RE = /(?:\*|\bterminad[ao] en\s|\bfinalizad[ao] en\s|\bterminaci[oó]n\s|x{2,}|•+|\bno\.?\s)(\d{4})\b/gi;
const BANCOS = [['bancolombia', /BANC(?!O)|BANCOLOMBIA/i], ['bbva', /BBVA/i], ['nequi', /NEQUI/i], ['daviplata', /DAVIPLATA/i], ['davivienda', /DAVIVIENDA/i], ['lulo', /LULO/i], ['nu', /\bNU\b/i]];
const accBy4 = (accounts, l4) => accounts.find((a) => a.last4 === l4) || accounts.find((a) => (a.name || '').replace(/\s/g, '').endsWith('*' + l4));

export function parseAviso(item, accounts = [], esperando = null, nombre = '') {
  const texto = `${item.title || ''} ${item.text || ''}`.replace(/\s+/g, ' ').trim();
  const monto = parseMonto(texto);
  const dir = OUT_RE.test(texto) ? 'out' : IN_RE.test(texto) ? 'in' : 'out';
  let all4 = [...texto.matchAll(LAST4_RE)].map((x) => x[1]);
  const origen = texto.match(/cuenta (?:de )?origen:?\s*[*x•]*\s*(\d{4})\b/i);
  if (origen) all4 = [origen[1], ...all4.filter((x) => x !== origen[1])];
  if (/llave\s*[*x•]+\s*\d{4}/i.test(texto)) { const ll = texto.match(/llave\s*[*x•]+\s*(\d{4})/i)[1]; if (all4.length > 1) all4 = all4.filter((x) => x !== ll); }
  const l4 = all4[0] || '';
  // Comercio o destinatario
  let comercio = '';
  const enM = texto.match(/\ben\s+([A-Za-zÁÉÍÓÚÑáéíóúñ0-9&'*.\- ]{3,40}?)(?=\s+(?:con|el|por|desde|de tu|a las|\d{1,2}[:/])|[,;]|\.\s|$)/);
  const aM = texto.match(/\b(?:a|para)\s+(?:la llave\s+)?(@?[A-ZÁÉÍÓÚÑ@][A-Za-zÁÉÍÓÚÑáéíóúñ0-9@'.\- ]{2,40}?)(?=\s+(?:por|con|el|desde|de tu)|[,;]|\.\s|$)/);
  const deM = texto.match(/\bde\s+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ'.\- ]{2,40}?)(?=\s+(?:por|con|el|a tu|en tu)|[,;]|\.\s|$)/);
  const persona = texto.match(/(?:persona que recibe|destinatario|nombre del destinatario|beneficiario|comercio|establecimiento):?\s+(.{3,40}?)(?=\s+(?:entidad|tipo de|cuenta|c[oó]digo|banco|valor|fecha|llave|referencia)\b|[,;]|$)/i);
  if (persona) comercio = persona[1].trim();
  else if (dir === 'in' && deM) comercio = deM[1].trim();
  else if (enM && !/tu cuenta|tu tarjeta|la app|l[ií]nea|cajero/i.test(enM[1])) comercio = enM[1].trim();
  else if (aM && !/tu cuenta|tu tarjeta|las \d/i.test(aM[1])) comercio = aM[1].trim();
  // Cuenta o tarjeta: por últimos 4 dígitos (campo last4 o "*1234" en el nombre)
  let cuenta = '', tarjeta = '';
  const accs = all4.map((x) => accBy4(accounts, x)).filter(Boolean);
  const pagoTc = dir === 'out' && /pago (a |de )?(tu |la )?tarjeta|pago (a )?t\.? ?c|abono a (tu |la )?tarjeta/i.test(texto);
  if (pagoTc) {
    tarjeta = (accs.find((a) => a.type === 'tc') || {}).name || '';
    cuenta = (accs.find((a) => a.type !== 'tc') || {}).name || '';
  } else if (accs.length) cuenta = accs[0].name;
  if (!cuenta && esperando && Math.abs((item.ts || 0) - esperando.ts) < 20 * 60 * 1000) cuenta = esperando.acc;
  if (!cuenta && accounts.length) {
    const app = (item.app || '').toLowerCase();
    const byApp = accounts.filter((a) => a.app && a.app === item.pkg);
    if (byApp.length === 1) cuenta = byApp[0].name;
    else if (/nequi/.test(app)) cuenta = (accounts.find((a) => /nequi/i.test(a.name)) || {}).name || '';
    else if (/daviplata/.test(app)) cuenta = (accounts.find((a) => /daviplata/i.test(a.name)) || {}).name || '';
    else if (/lulo/.test(app)) cuenta = (accounts.find((a) => /lulo/i.test(a.name)) || {}).name || '';
  }
  if (!cuenta && accounts.length) {
    // Por el banco que envió el aviso: si es con tarjeta de crédito, sus TC; si no, sus cuentas
    const b = BANCOS.find(([k]) => (item.app || '').toLowerCase().includes(k));
    if (b) {
      const tc = /t\.? ?cred|tarjeta de cr[eé]dito|\btc\b/i.test(texto);
      const c = accounts.filter((a) => b[1].test(a.name || '') && (tc ? a.type === 'tc' : a.type !== 'tc'));
      if (c.length === 1) cuenta = c[0].name;
    }
  }
  let tipo = dir === 'in' ? 'ingreso' : 'gasto';
  if (/avance/i.test(texto)) tipo = 'avance';
  else if (pagoTc) tipo = 'pagotc';
  else if (dir === 'out' && /retiro|retiraste/i.test(texto)) { tipo = 'traslado'; if (!comercio) comercio = 'Retiro en cajero'; }
  else if (comercio && nombre && esMismoNombre(comercio, nombre)) tipo = 'traslado';
  const d = new Date(item.ts || Date.now());
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return { monto, dir, last4: l4, comercio, cuenta, tarjeta, tipo, texto, fecha: d.toISOString().slice(0, 10) };
}

// Un mismo pago puede llegar por la app del banco, por SMS y por correo: se agrupa si coincide valor
// (y últimos 4 dígitos cuando ambos los traen) dentro de 15 minutos.
export function esDuplicado(a, b) {
  if (!a.p || !b.p || !a.p.monto || Math.round(a.p.monto) !== Math.round(b.p.monto)) return false;
  if (a.p.dir !== b.p.dir) return false;
  if (a.p.last4 && b.p.last4 && a.p.last4 !== b.p.last4) return false;
  return Math.abs((a.ts || 0) - (b.ts || 0)) < 15 * 60 * 1000;
}

// "LUIS JEASSON MONTAO" frente a "Luis Jeasson Montaño": al menos dos palabras en común (o una si el nombre guardado tiene una sola)
const norm = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
export function esMismoNombre(a, b) {
  const A = new Set(norm(a)), B = norm(b);
  if (!B.length) return false;
  const comunes = B.filter((w) => A.has(w)).length;
  return comunes >= Math.min(2, B.length);
}

// Traslado entre cuentas propias: sale de una cuenta y entra a otra por el mismo valor en pocos minutos
export function esParTraslado(a, b) {
  if (!a.p || !b.p || !a.p.monto || Math.round(a.p.monto) !== Math.round(b.p.monto)) return false;
  if (a.p.dir === b.p.dir) return false;
  if (a.p.cuenta && b.p.cuenta && a.p.cuenta === b.p.cuenta) return false;
  return Math.abs((a.ts || 0) - (b.ts || 0)) < 20 * 60 * 1000;
}

// Lectura de avisos de bancos (notificaciones push, SMS o correos) para proponer el registro contable.
// Solo interpreta el texto que ya llegó al celular: valor, dirección (entra/sale), últimos 4 dígitos y comercio.

export function parseMonto(txt) {
  const m = String(txt).match(/(?:\$|COP|cop)\s?(\d[\d.,]*)/);
  if (!m) return 0;
  let s = m[1].replace(/[.,]+$/, '');
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  if (last >= 0 && s.length - last - 1 === 2) return +(s.slice(0, last).replace(/[.,]/g, '') + '.' + s.slice(last + 1));
  return +s.replace(/[.,]/g, '');
}

const IN_RE = /recibi(ste|do|ó)|te (envi|transfiri|consign|abon)|abono a tu|consignaci[oó]n (a|en) tu|ingres[oó] a tu|dep[oó]sito|te lleg[oó]|transferencia recibida|reintegro|devoluci[oó]n/i;
const LAST4_RE = /(?:\*|\bterminad[ao] en\s|\bfinalizad[ao] en\s|\bterminaci[oó]n\s|x{2,}|•+|\bno\.?\s)(\d{4})\b/gi;
const accBy4 = (accounts, l4) => accounts.find((a) => a.last4 === l4) || accounts.find((a) => (a.name || '').replace(/\s/g, '').endsWith('*' + l4));

export function parseAviso(item, accounts = [], esperando = null) {
  const texto = `${item.title || ''} ${item.text || ''}`.replace(/\s+/g, ' ').trim();
  const monto = parseMonto(texto);
  const dir = IN_RE.test(texto) ? 'in' : 'out';
  const all4 = [...texto.matchAll(LAST4_RE)].map((x) => x[1]);
  const l4 = all4[0] || '';
  // Comercio o destinatario
  let comercio = '';
  const enM = texto.match(/\ben\s+([A-Za-zÁÉÍÓÚÑáéíóúñ0-9&'*.\- ]{3,40}?)(?=\s+(?:con|el|por|desde|de tu|a las|\d{1,2}[:/])|[,;]|\.\s|$)/);
  const aM = texto.match(/\b(?:a|para)\s+(?:la llave\s+)?(@?[A-ZÁÉÍÓÚÑ@][A-Za-zÁÉÍÓÚÑáéíóúñ0-9@'.\- ]{2,40}?)(?=\s+(?:por|con|el|desde|de tu)|[,;]|\.\s|$)/);
  const deM = texto.match(/\bde\s+([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ'.\- ]{2,40}?)(?=\s+(?:por|con|el|a tu|en tu)|[,;]|\.\s|$)/);
  if (dir === 'in' && deM) comercio = deM[1].trim();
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
  let tipo = dir === 'in' ? 'ingreso' : 'gasto';
  if (/avance/i.test(texto)) tipo = 'avance';
  else if (pagoTc) tipo = 'pagotc';
  else if (dir === 'out' && /retiro|retiraste/i.test(texto)) { tipo = 'traslado'; if (!comercio) comercio = 'Retiro en cajero'; }
  const d = new Date(item.ts || Date.now());
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return { monto, dir, last4: l4, comercio, cuenta, tarjeta, tipo, texto, fecha: d.toISOString().slice(0, 10) };
}

// Un mismo pago puede llegar por la app del banco, por SMS y por correo: se agrupa si coincide valor
// (y últimos 4 dígitos cuando ambos los traen) dentro de 15 minutos.
export function esDuplicado(a, b) {
  if (!a.p || !b.p || !a.p.monto || Math.round(a.p.monto) !== Math.round(b.p.monto)) return false;
  if (a.p.last4 && b.p.last4 && a.p.last4 !== b.p.last4) return false;
  return Math.abs((a.ts || 0) - (b.ts || 0)) < 15 * 60 * 1000;
}

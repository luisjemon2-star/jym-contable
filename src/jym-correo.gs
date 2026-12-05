/**
 * JyM Contable — lector de los correos de tus bancos.
 *
 * Corre en TU cuenta de Google. Solo lee los correos de alertas de tus bancos
 * (Bancolombia, BBVA, Nequi, Daviplata, Davivienda y los que tengan la etiqueta "JyM")
 * y se los entrega a la app JyM Contable cuando ella los pide con tu clave privada.
 * No guarda copias, no envía correos y no comparte nada con nadie más.
 *
 * Instalación (una sola vez):
 *  1. Pega este código en script.google.com → Nuevo proyecto y guarda.
 *  2. Implementar → Nueva implementación → tipo "Aplicación web".
 *     Ejecutar como: Yo. Quién tiene acceso: Cualquier persona. → Implementar → Autorizar.
 *  3. Elige la función "instalar" arriba y toca Ejecutar. En el registro aparece tu enlace.
 *  4. Copia ese enlace y pégalo en JyM Contable → Ajustes → Correo de tus bancos.
 */

const BANCOS = [
  ['Bancolombia', 'bancolombia'],
  ['BBVA', 'bbva'],
  ['Nequi', 'nequi'],
  ['Daviplata', 'daviplata'],
  ['Davivienda', 'davivienda'],
];
const DIAS_MAX = 30;
const ES_MOVIMIENTO = /compr|pag[oóa]|transfer|env[ií]|recibi|retir|avance|abono|consignaci|bre-b|llave|d[eé]bito|movimiento|transacci/i;
const ES_PUBLICIDAD = /promoci|oferta|sorteo|\bgana\b|descubre|beneficio|extracto|actualiza tus datos|encuesta|preaprobad|invitaci|black friday|cyber/i;

function instalar() {
  const props = PropertiesService.getScriptProperties();
  let clave = props.getProperty('CLAVE');
  if (!clave) {
    clave = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('CLAVE', clave);
  }
  GmailApp.search('from:bancolombia', 0, 1); // confirma el permiso de lectura de Gmail
  const url = ScriptApp.getService().getUrl();
  if (!url) {
    Logger.log('Primero haz Implementar → Nueva implementación → Aplicación web, y vuelve a ejecutar "instalar".');
    return;
  }
  if (/\/dev$/.test(url)) {
    Logger.log('Google dio el enlace de prueba (/dev), que no sirve para la app.');
    Logger.log('Ve a Implementar → Gestionar implementaciones, copia la "URL de la aplicación web" (termina en /exec) y agrégale al final:');
    Logger.log('?k=' + clave);
    return;
  }
  if (/\/dev$/.test(url)) {
    Logger.log('Google devolvió el enlace de prueba (/dev), que no sirve para la app.');
    Logger.log('Ve a Implementar → Gestionar implementaciones, copia la "URL de la aplicación web" (termina en /exec) y agrégale al final:');
    Logger.log('?k=' + clave);
    return;
  }
  Logger.log('Tu enlace privado para JyM Contable (no lo compartas):');
  Logger.log(url + '?k=' + clave);
}

/** Si crees que alguien vio tu enlace, ejecuta esta función y pega el enlace nuevo en la app. */
function nuevaClave() {
  PropertiesService.getScriptProperties().deleteProperty('CLAVE');
  instalar();
}

function doGet(e) {
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
  const p = (e && e.parameter) || {};
  if (!clave || p.k !== clave) return salida({ ok: false, error: 'clave' });

  const desde = Math.max(Number(p.desde) || 0, Date.now() - DIAS_MAX * 864e5);
  const remitentes = ['bancolombia', 'notificacionesbancolombia', 'bbva', 'nequi', 'daviplata', 'davivienda']
    .map(function (x) { return 'from:' + x; }).join(' ');
  const consulta = '{' + remitentes + ' label:JyM} after:' + Math.floor((desde - 36e5) / 1000);

  const items = [];
  GmailApp.search(consulta, 0, 100).forEach(function (hilo) {
    hilo.getMessages().forEach(function (m) {
      const ts = m.getDate().getTime();
      if (ts <= desde) return;
      const de = m.getFrom();
      const b = BANCOS.filter(function (x) { return de.toLowerCase().indexOf(x[1]) >= 0; })[0];
      const asunto = m.getSubject() || '';
      const texto = limpiar(m.getPlainBody()).slice(0, 1500);
      if (!/\d/.test(texto) || !ES_MOVIMIENTO.test(asunto + ' ' + texto) || ES_PUBLICIDAD.test(asunto)) return;
      items.push({
        id: 'g' + m.getId(),
        ts: ts,
        app: b ? b[0] : de.replace(/<.*>/, '').replace(/"/g, '').trim(),
        pkg: 'correo',
        title: asunto,
        text: texto,
      });
    });
  });
  items.sort(function (a, b) { return a.ts - b.ts; });
  return salida({ ok: true, items: items });
}

function limpiar(s) {
  return String(s || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[(image|imagen):[^\]]*\]/gi, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function salida(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

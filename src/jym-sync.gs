/**
 * JyM Contable — sincronización entre tus celulares (Android y iPhone).
 *
 * Corre en TU cuenta de Google y guarda tus datos en UN archivo de TU Google Drive.
 * La app cifra los datos en el celular antes de enviarlos, con tu clave de sincronización:
 * en Drive solo queda un archivo ilegible. Ni Google, ni este script, ni nadie más puede leer tus cuentas.
 *
 * Instalación (una sola vez, desde un computador):
 *  1. Entra a script.google.com → Nuevo proyecto. Borra lo que trae, pega este código y guarda (ícono del disquete).
 *  2. Arriba elige la función "instalar" y toca Ejecutar. Acepta los permisos (Google avisa que la app
 *     no está verificada: toca "Configuración avanzada" → "Ir a ... (no seguro)" → Permitir; es tu propio script).
 *  3. En el registro de ejecución aparece tu CLAVE DEL SCRIPT. Cópiala.
 *  4. Implementar → Nueva implementación → engranaje → "Aplicación web".
 *     Ejecutar como: Yo. Quién tiene acceso: Cualquier persona. → Implementar.
 *  5. Copia la "URL de la aplicación web" (termina en /exec).
 *  6. En JyM Contable → Informes → Ajustes → Sincronizar entre celulares, pega el enlace y la clave.
 */

// Versión 2: consulta rápida de cambios (sincronización casi inmediata).
const ARCHIVO = 'JyM Contable - sincronizacion (cifrado).json';

function instalar() {
  const props = PropertiesService.getScriptProperties();
  let clave = props.getProperty('CLAVE');
  if (!clave) {
    clave = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('CLAVE', clave);
  }
  DriveApp.getRootFolder(); // confirma el permiso de Drive
  Logger.log('Tu CLAVE DEL SCRIPT para JyM Contable (no la compartas):');
  Logger.log(clave);
  Logger.log('El enlace cópialo de Implementar → Gestionar implementaciones → URL de la aplicación web (termina en /exec).');
}

/** Si crees que alguien vio tu clave, ejecuta esta función y pega la clave nueva en los dos celulares. */
function nuevaClave() {
  PropertiesService.getScriptProperties().deleteProperty('CLAVE');
  instalar();
}

function archivo_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('ARCHIVO_ID');
  if (id) { try { const f = DriveApp.getFileById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const it = DriveApp.getFilesByName(ARCHIVO);
  while (it.hasNext()) { const f = it.next(); if (!f.isTrashed()) { props.setProperty('ARCHIVO_ID', f.getId()); return f; } }
  return null;
}

function leer_() {
  const f = archivo_();
  if (!f) return { rev: 0 };
  try { return JSON.parse(f.getBlob().getDataAsString()); } catch (e) { return { rev: 0 }; }
}

function claveOk_(k) {
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
  return !!clave && k === clave;
}

/** Leer: ?k=CLAVE&op=rev (solo la revisión) o ?k=CLAVE&op=leer (todo) */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!claveOk_(p.k)) return salida({ ok: false, error: 'clave' });
  if (p.op === 'rev') { // consulta rápida (la app la hace cada pocos segundos mientras está abierta)
    const r = PropertiesService.getScriptProperties().getProperty('REV');
    if (r != null) return salida({ ok: true, rev: Number(r) });
    const d0 = leer_(); return salida({ ok: true, rev: d0.rev || 0 });
  }
  const d = leer_();
  return salida({ ok: true, rev: d.rev || 0, ts: d.ts || 0, disp: d.disp || '', datos: d.datos || null });
}

/** Guardar: cuerpo {k, base, disp, datos}. Solo guarda si nadie más guardó desde la revisión "base". */
function doPost(e) {
  let b = {};
  try { b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) { return salida({ ok: false, error: 'datos' }); }
  if (!claveOk_(b.k)) return salida({ ok: false, error: 'clave' });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return salida({ ok: false, error: 'ocupado' });
  try {
    const d = leer_();
    const rev = d.rev || 0;
    if (Number(b.base) !== rev) return salida({ ok: false, error: 'conflicto', rev: rev });
    const nuevo = { rev: rev + 1, ts: Date.now(), disp: String(b.disp || ''), datos: b.datos };
    const txt = JSON.stringify(nuevo);
    const f = archivo_();
    if (f) f.setContent(txt);
    else PropertiesService.getScriptProperties().setProperty('ARCHIVO_ID', DriveApp.createFile(ARCHIVO, txt, 'application/json').getId());
    PropertiesService.getScriptProperties().setProperty('REV', String(nuevo.rev));
    return salida({ ok: true, rev: nuevo.rev, ts: nuevo.ts });
  } finally {
    lock.releaseLock();
  }
}

function salida(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

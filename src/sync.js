// Sincronización entre celulares: cifrado en el dispositivo + unión registro por registro.
// Nada de aquí sale del celular sin cifrar: el script de Google solo guarda el texto cifrado.

// ---------- Huellas (para saber qué cambió desde la última sincronización) ----------
export function huella(v) {
  const s = JSON.stringify(v === undefined ? null : v);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// Listas que se unen registro por registro (cada registro tiene id); lo demás se une por sección completa.
export const LISTAS = ['movs', 'terceros', 'programados', 'activos', 'detectados', 'paquetes'];
// Preferencias de cada celular: no viajan (cada uno mira su propio periodo y tema).
const LOCALES = ['desde', 'hasta', 'tema'];

const idDe = (x, i) => (x && x.id != null && x.id !== '' ? String(x.id) : '#' + i);

/** Copia de los datos que se sincronizan (sin preferencias propias del celular). */
export function paraSync(S) {
  const o = { ...S };
  if (S.settings) { o.settings = { ...S.settings }; for (const k of LOCALES) delete o.settings[k]; }
  return o;
}

/** Huellas de todo el estado: {listas: {movs: {id: h}}, secciones: {settings: h}} */
export function huellas(S) {
  const d = paraSync(S), out = { listas: {}, secciones: {} };
  for (const k of Object.keys(d)) {
    if (LISTAS.includes(k) && Array.isArray(d[k])) { const m = {}; d[k].forEach((x, i) => (m[idDe(x, i)] = huella(x))); out.listas[k] = m; }
    else out.secciones[k] = huella(d[k]);
  }
  return out;
}

export function sinCambios(S, base) {
  if (!base) return false;
  const h = huellas(S);
  return huella(h) === huella({ listas: base.listas, secciones: base.secciones });
}

/**
 * Unión de tres vías. base = huellas de la última sincronización (o null la primera vez).
 * Para cada registro: si solo cambió en un lado, gana ese lado; si cambió en los dos, gana este celular.
 * Un registro borrado en un lado se borra, salvo que el otro lo haya editado después.
 * Devuelve {datos, conflictos}.
 */
export function unir(base, local, remoto) {
  const L = paraSync(local), R = paraSync(remoto);
  const bl = (base && base.listas) || {}, bs = (base && base.secciones) || {};
  const out = {}; let conflictos = 0;
  const claves = [...new Set([...Object.keys(L), ...Object.keys(R)])];
  for (const k of claves) {
    if (LISTAS.includes(k) && (Array.isArray(L[k]) || Array.isArray(R[k]))) {
      const la = L[k] || [], ra = R[k] || [], bh = bl[k] || {};
      const lm = new Map(la.map((x, i) => [idDe(x, i), x])), rm = new Map(ra.map((x, i) => [idDe(x, i), x]));
      const res = [];
      const decide = (id) => {
        const enL = lm.has(id), enR = rm.has(id), hb = bh[id];
        const hl = enL ? huella(lm.get(id)) : null, hr = enR ? huella(rm.get(id)) : null;
        if (enL && enR) {
          if (hl === hr || hr === hb) return lm.get(id);
          if (hl === hb) return rm.get(id);
          conflictos++; return lm.get(id);
        }
        if (enL) return hb === undefined || hl !== hb ? lm.get(id) : null; // nuevo aquí o editado aquí: se queda
        return hb === undefined || hr !== hb ? rm.get(id) : null;          // nuevo allá o editado allá: llega
      };
      const vistos = new Set();
      for (const id of lm.keys()) { vistos.add(id); const v = decide(id); if (v) res.push(v); }
      for (const id of rm.keys()) if (!vistos.has(id)) { const v = decide(id); if (v) res.push(v); }
      out[k] = res;
    } else {
      const enL = k in L, enR = k in R;
      const hl = enL ? huella(L[k]) : null, hr = enR ? huella(R[k]) : null, hb = bs[k];
      if (!enR) out[k] = L[k];
      else if (!enL) out[k] = R[k];
      else if (hl === hr || hr === hb) out[k] = L[k];
      else if (hl === hb) out[k] = R[k];
      else { conflictos++; out[k] = L[k]; }
    }
  }
  // las preferencias propias del celular se conservan
  if (out.settings && local.settings) for (const k of LOCALES) if (k in local.settings) out.settings[k] = local.settings[k];
  return { datos: out, conflictos };
}

// ---------- Cifrado (AES-GCM 256 con clave derivada de tu clave de sincronización) ----------
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const nuevaSal = () => b64(crypto.getRandomValues(new Uint8Array(16)));

export async function derivarClave(clave, sal) {
  const base = await crypto.subtle.importKey('raw', enc.encode(clave), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: unb64(sal), iterations: 210000, hash: 'SHA-256' }, base, 256);
  return b64(bits); // se guarda solo en este celular
}
const llave = (k64) => crypto.subtle.importKey('raw', unb64(k64), 'AES-GCM', false, ['encrypt', 'decrypt']);

async function comprimir(bytes) {
  if (typeof CompressionStream === 'undefined') return { bytes, z: 0 };
  const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return { bytes: new Uint8Array(await new Response(s).arrayBuffer()), z: 1 };
}
async function descomprimir(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Este celular no puede abrir los datos comprimidos: actualiza el sistema.');
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export async function cifrar(obj, k64, sal) {
  const { bytes, z } = await comprimir(enc.encode(JSON.stringify(obj)));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await llave(k64), bytes);
  return { v: 1, sal, iv: b64(iv), z, ct: b64(ct) };
}

export async function descifrar(p, k64) {
  let bytes;
  try { bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(p.iv) }, await llave(k64), unb64(p.ct))); }
  catch { const e = new Error('La clave de sincronización no coincide con la del otro celular.'); e.clave = true; throw e; }
  if (p.z) bytes = await descomprimir(bytes);
  return JSON.parse(dec.decode(bytes));
}

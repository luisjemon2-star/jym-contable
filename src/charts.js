// Gráficas SVG propias (sin librerías). Colores por variables CSS para modo claro/oscuro.
// Paleta categórica validada (CVD y contraste) en claro y oscuro: ingreso, costo, gasto, utilidad.
export const SERIE = { ing: 'var(--c-ing)', cos: 'var(--c-cos)', gas: 'var(--c-gas)', util: 'var(--c-util)' };
const fmt = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
export const money = (v) => (v < 0 ? '-$' : '$') + fmt.format(Math.abs(Math.round(v || 0)));
export const short = (v) => {
  const a = Math.abs(v), s = v < 0 ? '-' : '';
  if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace('.', ',') + ' M';
  if (a >= 1e3) return s + Math.round(a / 1e3) + ' mil';
  return s + Math.round(a);
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
function ticks(min, max) {
  const top = niceMax(Math.max(max, 0)), bot = min < 0 ? -niceMax(-min) : 0;
  const step = niceMax((top - bot) / 4) || 1;
  // la última marca siempre queda en o por encima del valor más alto (antes podía quedar por debajo y la línea se salía)
  const out = []; for (let v = Math.floor(bot / step) * step; ; v += step) { out.push(v); if (v >= max - 1e-6 && v >= 0 && out.length > 1) break; if (out.length > 12) break; }
  return out;
}
export const legend = (series) => `<div class="lg">${series.map((s) => `<span><i style="background:${s.color}${s.dash ? ';height:2px;border-radius:0' : ''}"></i>${esc(s.name)}</span>`).join('')}</div>`;

// Barras agrupadas por categoría (+ línea opcional en el mismo eje)
export function barChart({ labels, series, line, height = 210, id }) {
  const W = 340, H = height, L = 44, R = 6, T = 10, B = 24;
  const all = series.flatMap((s) => s.values).concat(line ? line.values : []);
  const tk = ticks(Math.min(0, ...all), Math.max(0, ...all));
  const lo = tk[0], hi = tk[tk.length - 1];
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1));
  const n = labels.length, slot = (W - L - R) / n, gap = 2;
  const bw = Math.max(2, Math.min(14, (slot * 0.78 - gap * (series.length - 1)) / series.length));
  const grp = bw * series.length + gap * (series.length - 1);
  let g = tk.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="gl${v === 0 ? ' z' : ''}"/><text x="${L - 6}" y="${y(v) + 3.5}" class="ax" text-anchor="end">${short(v)}</text>`).join('');
  const every = Math.ceil(n / 12);
  labels.forEach((lb, i) => {
    const x0 = L + slot * i + (slot - grp) / 2;
    series.forEach((s, j) => {
      const v = s.values[i] || 0; if (!v) return;
      const x = x0 + j * (bw + gap), y0 = y(0), y1 = y(v);
      const top = Math.min(y0, y1), h = Math.max(1, Math.abs(y1 - y0)), r = Math.min(3, bw / 2, h);
      g += v >= 0
        ? `<path d="M${x},${y0}V${top + r}q0,-${r} ${r},-${r}h${bw - 2 * r}q${r},0 ${r},${r}V${y0}z" fill="${s.color}"/>`
        : `<path d="M${x},${y0}V${top + h - r}q0,${r} ${r},${r}h${bw - 2 * r}q${r},0 ${r},-${r}V${y0}z" fill="${s.color}"/>`;
    });
    if (i % every === 0) g += `<text x="${L + slot * i + slot / 2}" y="${H - 7}" class="ax" text-anchor="middle">${esc(lb)}</text>`;
  });
  if (line) {
    const pts = line.values.map((v, i) => [L + slot * i + slot / 2, y(v)]);
    g += `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${line.color}" stroke-width="2" stroke-linejoin="round"/>`;
    g += pts.map(([px, py]) => `<circle cx="${px}" cy="${py}" r="3.5" fill="${line.color}" stroke="var(--paper)" stroke-width="2"/>`).join('');
  }
  g += labels.map((_, i) => `<rect class="hit" data-i="${i}" x="${L + slot * i}" y="${T}" width="${slot}" height="${H - T - B}"/>`).join('');
  const all2 = line ? [...series, line] : series;
  return wrap(id, `<svg viewBox="0 0 ${W} ${H}" class="ch" role="img">${g}<line class="cross" x1="0" x2="0" y1="${T}" y2="${H - B}" style="display:none"/></svg>`, all2, labels, slot, L);
}

// Líneas (cambio en el tiempo), con cruz y tooltip
export function lineChart({ labels, series, height = 200, id }) {
  const W = 340, H = height, L = 44, R = 8, T = 10, B = 24;
  const all = series.flatMap((s) => s.values);
  const tk = ticks(Math.min(0, ...all), Math.max(0, ...all));
  const lo = tk[0], hi = tk[tk.length - 1];
  const n = labels.length, x = (i) => L + (W - L - R) * (n === 1 ? 0.5 : i / (n - 1));
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1));
  let g = tk.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="gl${v === 0 ? ' z' : ''}"/><text x="${L - 6}" y="${y(v) + 3.5}" class="ax" text-anchor="end">${short(v)}</text>`).join('');
  const every = Math.ceil(n / 6);
  labels.forEach((lb, i) => { if (i % every === 0 || i === n - 1) g += `<text x="${x(i)}" y="${H - 7}" class="ax" text-anchor="middle">${esc(lb)}</text>`; });
  for (const s of series) {
    const pts = s.values.map((v, i) => (v == null ? null : `${x(i)},${y(v)}`)).filter(Boolean);
    g += `<polyline points="${pts.join(' ')}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
    const lastI = s.values.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0).pop();
    if (lastI != null && !s.dash) g += `<circle cx="${x(lastI)}" cy="${y(s.values[lastI])}" r="4" fill="${s.color}" stroke="var(--paper)" stroke-width="2"/>`;
  }
  const slot = (W - L - R) / Math.max(1, n - 1);
  g += labels.map((_, i) => `<rect class="hit" data-i="${i}" x="${x(i) - slot / 2}" y="${T}" width="${slot}" height="${H - T - B}"/>`).join('');
  return wrap(id, `<svg viewBox="0 0 ${W} ${H}" class="ch" role="img">${g}<line class="cross" x1="0" x2="0" y1="${T}" y2="${H - B}" style="display:none"/></svg>`, series, labels, null, null, x);
}

function wrap(id, svg, series, labels) {
  const data = { labels, series: series.map((s) => ({ name: s.name, color: s.color, values: s.values })) };
  return `<div class="chart" id="${id}" data-chart='${esc(JSON.stringify(data))}'>${legend(series)}${svg}<div class="tip" hidden></div></div>`;
}

// Interacción: toca/pasa sobre la gráfica para ver los valores de ese punto
export function bindCharts(root = document) {
  root.querySelectorAll('.chart').forEach((el) => {
    const data = JSON.parse(el.dataset.chart), tip = el.querySelector('.tip'), cross = el.querySelector('.cross'), svg = el.querySelector('svg');
    const show = (hit) => {
      const i = +hit.dataset.i, bb = hit.getBBox(), cx = bb.x + bb.width / 2;
      cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.style.display = '';
      tip.innerHTML = `<b>${esc(data.labels[i])}</b>${data.series.map((s) => `<div><i style="background:${s.color}"></i><span>${esc(s.name)}</span><em>${s.values[i] == null ? '—' : money(s.values[i])}</em></div>`).join('')}`;
      tip.hidden = false;
      const r = svg.getBoundingClientRect(), px = (cx / 340) * r.width;
      tip.style.left = Math.max(0, Math.min(r.width - tip.offsetWidth, px - tip.offsetWidth / 2)) + 'px';
    };
    el.querySelectorAll('.hit').forEach((h) => { h.addEventListener('pointerenter', () => show(h)); h.addEventListener('click', () => show(h)); });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { tip.hidden = true; cross.style.display = 'none'; } });
  });
}

// Dona de composición, con leyenda y valores (la leyenda nombra cada parte)
export function donut({ parts, total, label, id }) {
  const R = 62, r = 42, C = 75; let a0 = -Math.PI / 2; const sum = parts.reduce((s, p) => s + p.value, 0) || 1;
  const segs = parts.map((p) => {
    const a1 = a0 + (p.value / sum) * Math.PI * 2, large = a1 - a0 > Math.PI ? 1 : 0;
    const pt = (rad, a) => `${C + rad * Math.cos(a)},${C + rad * Math.sin(a)}`;
    const d = `M${pt(R, a0)}A${R},${R} 0 ${large} 1 ${pt(R, a1)}L${pt(r, a1)}A${r},${r} 0 ${large} 0 ${pt(r, a0)}z`;
    a0 = a1; return `<path d="${d}" fill="${p.color}" stroke="var(--paper)" stroke-width="2"><title>${esc(p.name)}: ${money(p.value)}</title></path>`;
  }).join('');
  return `<div class="donut" id="${id || ''}"><svg viewBox="0 0 150 150">${segs}<text x="75" y="71" text-anchor="middle" class="dl">${esc(label)}</text><text x="75" y="89" text-anchor="middle" class="dv">${short(total)}</text></svg>
    <ul>${parts.map((p) => `<li><i style="background:${p.color}"></i><span>${esc(p.name)}</span><b class="num">${money(p.value)}</b><em>${Math.round((p.value / sum) * 100)}%</em></li>`).join('')}</ul></div>`;
}
// Tonos de una sola familia para la dona (magnitud, no identidad)
export const SEQ = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)'];

// Barras horizontales comparando dos medidas por fila (p. ej. ingresos vs egresos por cuenta)
export function pairBars({ rows, a, b, id }) {
  const mx = Math.max(1, ...rows.flatMap((r) => [r[a.key], r[b.key]]));
  return `<div class="pairs" id="${id || ''}">${legend([a, b])}${rows.map((r) => `<div class="pr"><span class="pn">${esc(r.name)}</span>
    <div class="pb"><i style="width:${(r[a.key] / mx) * 100}%;background:${a.color}"></i><em class="num">${short(r[a.key])}</em></div>
    <div class="pb"><i style="width:${(r[b.key] / mx) * 100}%;background:${b.color}"></i><em class="num">${short(r[b.key])}</em></div></div>`).join('')}</div>`;
}

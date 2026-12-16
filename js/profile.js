// Terrain sampling and the cross-section chart.
import { WELL, esc } from './layers.js';
import { t as tr, value, loadData } from './i18n.js';
const Z = 13, cache = new Map();
const tileOf = (lon, lat) => { const n = 2 ** Z, r = lat * Math.PI / 180; return [(lon + 180) / 360 * n, (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n]; };
function tile(x, y) {
  const k = x + '/' + y;
  if (!cache.has(k)) cache.set(k, fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(b => createImageBitmap(b, { colorSpaceConversion: 'none' })).then(i => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); return g.getImageData(0, 0, 256, 256).data;
  }).catch(e => { cache.delete(k); throw e; }));
  return cache.get(k);
}
export async function elevation(lon, lat) {
  const [fx, fy] = tileOf(lon, lat), x = Math.floor(fx), y = Math.floor(fy), d = await tile(x, y);
  const px = (fx - x) * 256 - .5, py = (fy - y) * 256 - .5, cl = v => Math.max(0, Math.min(255, v));
  const at = (i, j) => { const o = (cl(j) * 256 + cl(i)) * 4; return d[o] * 256 + d[o + 1] + d[o + 2] / 256 - 32768; };
  const i = Math.floor(px), j = Math.floor(py), u = px - i, v = py - j;
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}
const local = lat => [111320 * Math.cos(lat * Math.PI / 180), 110900];

export async function buildProfile([a, b], buffer, theme) {
  const [kx, ky] = local((a[1] + b[1]) / 2), vx = (b[0] - a[0]) * kx, vy = (b[1] - a[1]) * ky, len = Math.hypot(vx, vy), n = 240;
  const line = await Promise.all(Array.from({ length: n + 1 }, async (_, i) => { const t = i / n, c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; return { d: t * len, c, z: await elevation(...c) }; }));
  const near = async id => {
    const e = theme.local.find(l => l.id === id); if (!e) return [];
    const out = [];
    for (const f of (await loadData(e)).features) {
      const [x, y] = f.geometry.coordinates, px = (x - a[0]) * kx, py = (y - a[1]) * ky, t = (px * vx + py * vy) / len ** 2, off = Math.abs(px * vy - py * vx) / len;
      if (t >= 0 && t <= 1 && off <= buffer) out.push({ ...f.properties, d: t * len, off, z: await elevation(x, y) });
    }
    return out.sort((p, q) => p.d - q.d);
  };
  return { len, line, wells: (await near('d:wells')).filter(w => w.depth), springs: await near('d:springs') };
}

const step = (span, n) => { const r = span / n, p = 10 ** Math.floor(Math.log10(r)); return [1, 2, 5, 10].map(m => m * p).find(s => s >= r); };
export function drawProfile(el, p, onHover) {
  const W = Math.max(280, el.clientWidth), H = 230, L = 36, R = 8, T = 18, B = 24;
  const zs = p.line.map(q => q.z), lo = Math.min(0, ...zs, ...p.wells.map(w => w.z - w.depth)), hi = Math.max(...zs) * 1.08 + 10;
  const X = d => L + d / p.len * (W - L - R), Y = z => T + (hi - z) / (hi - lo) * (H - T - B);
  const path = p.line.map((q, i) => `${i ? 'L' : 'M'}${X(q.d).toFixed(1)},${Y(q.z).toFixed(1)}`).join('');
  const ys = step(hi - lo, 4), xs = step(p.len / 1000, 5); let g = '';
  for (let v = Math.ceil(lo / ys) * ys; v <= hi; v += ys) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--rule)" stroke-width="1"/><text x="${L - 5}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  for (let v = 0; v <= p.len / 1000; v += xs) g += `<text x="${X(v * 1000)}" y="${H - 7}" text-anchor="middle">${+v.toFixed(1)}</text>`;
  const wells = p.wells.map(w => `<line x1="${X(w.d)}" x2="${X(w.d)}" y1="${Y(w.z)}" y2="${Y(w.z - w.depth)}" stroke="var(--${w.kind})" stroke-width="3" stroke-linecap="round"/>` + (w.wl != null ? `<line x1="${X(w.d) - 5}" x2="${X(w.d) + 5}" y1="${Y(w.wl)}" y2="${Y(w.wl)}" stroke="var(--ink)" stroke-width="2"/>` : '')).join('');
  const springs = p.springs.map(s => `<path transform="translate(${X(s.d)},${Y(s.z) - 2})" d="M0,0C-9,-3 -6,-9 0,-15C6,-9 9,-3 0,0Z" fill="var(--spring)" stroke="var(--surface)" stroke-width="1.5"/>`).join('');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(tr('profile.aria', { len: (p.len / 1000).toFixed(1), max: Math.round(Math.max(...zs)) }))}">${g}<text x="2" y="11">${tr('profile.axis')}</text><text x="${W - R}" y="${H - 7}" text-anchor="end" style="paint-order:stroke;stroke:var(--surface);stroke-width:5px">km</text><path d="${path}L${X(p.len)},${Y(lo)}L${X(0)},${Y(lo)}Z" fill="var(--ground)" opacity=".5"/>${wells}<path d="${path}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>${springs}<line id="xh" y1="${T}" y2="${H - B}" stroke="var(--water)" stroke-width="1.5" visibility="hidden"/></svg><div id="tip" hidden></div>`;
  const xh = el.querySelector('#xh'), tip = el.querySelector('#tip');
  const move = ev => {
    const r = el.getBoundingClientRect(), x = Math.max(L, Math.min(W - R, (ev.clientX - r.left) * W / r.width)), d = (x - L) / (W - L - R) * p.len, q = p.line[Math.round(d / p.len * (p.line.length - 1))];
    xh.setAttribute('x1', x); xh.setAttribute('x2', x); xh.setAttribute('visibility', 'visible');
    const hit = [...p.springs, ...p.wells].filter(o => Math.abs(X(o.d) - x) < 9).slice(0, 3);
    tip.innerHTML = `<b>${Math.round(q.z)} m</b> &nbsp;${(d / 1000).toFixed(1)} km` + hit.map(o => '<br>' + esc(tr('profile.tip', { name: o.name, kind: o.depth ? WELL[o.kind].t + ' ' + o.depth + ' m' : value(o.kind) }))).join('');
    tip.hidden = false; const tw = tip.offsetWidth; tip.style.left = Math.max(0, Math.min(r.width - tw, x > W / 2 ? x - tw - 10 : x + 10)) + 'px';
    onHover(q.c);
  };
  el.onpointermove = move; el.onpointerdown = move;
  el.onpointerleave = () => { tip.hidden = true; xh.setAttribute('visibility', 'hidden'); onHover(null); };
}

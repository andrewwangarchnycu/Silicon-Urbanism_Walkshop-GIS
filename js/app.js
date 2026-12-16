import { ROUTE_RIVER, CTSP, CTSP_LINE, CTSP_ZONE, CTSP_POWER, CTSP_POWER_LINE, POWER, POWER_SUB, POWER_LINE, POWER_BLD, WRA, BASES, DEM, WELL, SETTLE, FLOOD, FLOOD_X, WELL_X, getJSON, baseStyle, baseSource, baseLayers, rasterSource, addLocal, addIcons, parseCustom, esc } from './layers.js';
import { t, field, value, lang, languages, layerTitle, themeName, localizeTheme, applyStatic, switchTo, loadData } from './i18n.js';
import { PATHS } from './osm.js';
import { elevation, buildProfile, drawProfile } from './profile.js';

const $ = s => document.querySelector(s), store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };
const GROUPS = ['theme', 'history', 'river', 'station', 'ground', 'supply', 'irrigation', 'flood', 'coast', 'geo', 'land', 'custom'];
const wide = () => matchMedia('(min-width: 740px) and (min-height: 481px)').matches;
const hash = new URLSearchParams(location.hash.slice(1));

const [themes, catalog, legend] = await Promise.all([getJSON('themes/index.json'), getJSON('data/catalog.json'), getJSON('data/legend.json')]);
const themeId = themes.find(t => t.id === hash.get('t'))?.id || themes[0].id;
const theme = await localizeTheme(await getJSON(`themes/${themeId}.json`));
applyStatic();
// `src` keeps the Chinese title so search works in both languages.
for (const l of catalog) { l.src = l.t; l.t = layerTitle(l); }

const entries = new Map();
for (const l of theme.local) entries.set(l.id, { ...l, g: 'theme', k: 'local', water: 1, [theme.coverageFlag]: 1 });
for (const l of [...catalog, ...store.get('custom', [])]) entries.set(l.id, l);

const route = theme.route ? await loadData(entries.get(theme.route.layer)).then(d => d.features).catch(() => null) : null;
const walk = entries.has(theme.walk) ? await loadData(entries.get(theme.walk)).then(d => d.features).catch(() => null) : null;

const S = { mode: '3d', base: 'photo', hist: null, histOp: .85, layers: [], ex: 3, flood: '650', era: 5, bld: false, cmp: null, scene: null, tab: null, all: false, q: '', open: new Set(['theme']), line: theme.profile.line, bad: new Set() };

/* ---------- map ---------- */
const map = new maplibregl.Map({
  container: 'map', style: baseStyle('photo'), ...theme.view3d, maxPitch: 80, minZoom: 6, maxZoom: 19, pixelRatio: Math.min(devicePixelRatio, 2),
  attributionControl: false, localIdeographFontFamily: '"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif', maxTileCacheSize: 120
});
map.addControl(new maplibregl.NavigationControl({ showZoom: false, visualizePitch: true }), 'top-right');
map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'top-right');
map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
if (hash.has('debug')) window.__map = map;

let toastT;
function toast(t, ms = 3200) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms); }

const fails = {};
map.on('error', e => {
  const id = e.sourceId; if (!id) return;
  fails[id] = (fails[id] || 0) + 1;
  if (fails[id] !== 3) return;
  S.bad.add(id); const n = id === 'hist' ? entries.get(S.hist)?.t : id === 'base' ? t('error.base') : id === 'dem' ? t('error.dem') : entries.get(id)?.t;
  if (n) toast(t('error.source', { name: n }));
  if (S.tab === 'layers') renderPanel();
});

function drop(prefix) {
  for (const l of map.getStyle().layers) if (l.id === prefix || l.id.startsWith(prefix + '/')) map.removeLayer(l.id);
}
function dropSource(id) { if (map.getSource(id)) map.removeSource(id); }

function setBase(id) {
  S.base = id; drop('base'); dropSource('base'); delete fails.base;
  const b = BASES[id]; if (!b.u) return;
  map.addSource('base', baseSource(b));
  for (const l of baseLayers(b)) map.addLayer(l, 'a-base');
}
function setHist(id) {
  S.hist = id; drop('hist'); dropSource('hist'); delete fails.hist;
  const e = entries.get(id);
  if (e) {
    map.addSource('hist', rasterSource(e));
    map.addLayer({ id: 'hist', type: 'raster', source: 'hist', paint: { 'raster-opacity': S.histOp, 'raster-fade-duration': 150 } }, 'a-hist');
  }
  renderTimeline(); save();
}

// Local layers load asynchronously; the token drops results that arrive after a newer call.
const token = {};
async function showLayer(l) {
  const e = entries.get(l.id); if (!e) return;
  const mine = token[l.id] = Symbol();
  if (e.k !== 'local') {
    if (!map.getSource(l.id)) map.addSource(l.id, rasterSource(e));
    if (!map.getLayer(l.id)) map.addLayer({ id: l.id, type: 'raster', source: l.id, paint: { 'raster-opacity': l.op } }, 'a-raster');
    return;
  }
  try {
    const specs = await addLocal(map, e, S);
    if (token[l.id] !== mine || !S.layers.includes(l)) return;
    drop(l.id);
    for (const [before, spec] of specs) map.addLayer(spec, before);
    applyOpacity(l);
  } catch (err) { console.error(err); S.bad.add(l.id); toast(t('error.layer', { name: e.t })); }
}
function hideLayer(id) { token[id] = null; drop(id); dropSource(id); dropSource(id + '3'); delete fails[id]; S.bad.delete(id); }
function applyOpacity(l) {
  for (const y of map.getStyle().layers) {
    if (y.id !== l.id && !y.id.startsWith(l.id + '/')) continue;
    const props = { raster: ['raster-opacity'], line: ['line-opacity'], fill: ['fill-opacity'], 'fill-extrusion': ['fill-extrusion-opacity'], circle: ['circle-opacity', 'circle-stroke-opacity'], symbol: ['icon-opacity', 'text-opacity'] }[y.type] || [];
    for (const p of props) map.setPaintProperty(y.id, p, l.op);
  }
}
function toggleLayer(id) {
  const e = entries.get(id); if (!e) return;
  if (e.g === 'history') return setHist(S.hist === id ? null : id);
  const i = S.layers.findIndex(l => l.id === id);
  if (i >= 0) { S.layers.splice(i, 1); hideLayer(id); }
  else { const l = { id, op: e.k === 'local' ? .92 : .85 }; S.layers.push(l); showLayer(l); }
  S.scene = null; save();
}
function setLayers(ids) {
  for (const l of S.layers) if (!ids.includes(l.id)) hideLayer(l.id);
  S.layers = ids.filter(i => entries.has(i)).map(id => S.layers.find(l => l.id === id) || { id, op: entries.get(id).k === 'local' ? .92 : .85 });
  S.layers.forEach(showLayer);
}

function setMode(m, cam) {
  const changed = S.mode !== m; S.mode = m;
  document.querySelectorAll('#mode button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m));
  terrain(map);
  if (m === '3d') { map.touchPitch.enable(); map.dragRotate.enable(); map.touchZoomRotate.enableRotation(); }
  else { map.touchPitch.disable(); map.dragRotate.disable(); map.touchZoomRotate.disableRotation(); }
  if (mapB) terrain(mapB);
  if (changed) S.layers.filter(l => entries.get(l.id)?.k === 'local').forEach(showLayer);
  relief(); buildings();
  if (cam) fly({ ...fit(cam), duration: 2200 });
  else if (changed) map.easeTo(m === '3d' ? { pitch: 62, bearing: theme.view3d.bearing, duration: 1100 } : { pitch: 0, bearing: 0, duration: 900 });
  if (S.tab === 'view') renderPanel();
  save();
}
function terrain(m) {
  if (S.mode === '3d') {
    m.setTerrain({ source: 'dem', exaggeration: S.ex });
    m.setSky({ 'sky-color': '#9fc4d8', 'horizon-color': '#e6eff2', 'fog-color': '#dfe9ec', 'fog-ground-blend': .85, 'sky-horizon-blend': .6, 'horizon-fog-blend': .6 });
  } else m.setTerrain(null);
}
// Shading keeps landforms legible under flat scanned maps. Separate source: terrain and hillshade must not share one.
function relief() {
  drop('shade'); if (S.mode !== '3d') return;
  if (!map.getSource('dem2')) map.addSource('dem2', { ...DEM, attribution: '' });
  map.addLayer({ id: 'shade', type: 'hillshade', source: 'dem2', paint: { 'hillshade-exaggeration': .55, 'hillshade-shadow-color': '#22343b', 'hillshade-highlight-color': '#ffffff', 'hillshade-illumination-direction': 315 } }, 'a-raster');
}
// Theme cameras are framed for a tablet; back off on narrow screens.
// With terrain on, MapLibre 5.24 drops the centre elevation it works out during a flight, so close-ups of high
// ground end up aimed past their target. Carry it ourselves. `ground` aims at the surface; other cameras at sea level.
let flight = 0;
async function fly({ ground, id, t, ...o }) {
  const mine = ++flight, z = ground && S.mode === '3d' ? await elevation(...o.center).catch(() => 0) * S.ex : 0; if (mine !== flight) return;
  const from = map.getCenterElevation(), t0 = performance.now(), step = () => map.transform.setElevation(from + (z - from) * Math.min(1, (performance.now() - t0) / o.duration));
  map.stop(); map.flyTo({ padding: sheetPad(), ...o });
  if (S.mode !== '3d') return;
  map.on('move', step); map.once('moveend', () => { map.off('move', step); if (mine === flight && performance.now() - t0 >= o.duration * .95) map.setCenterElevation(z); });
}
const fit = c => ({ ...c, zoom: c.zoom - (innerWidth < 600 ? .8 : 0) });
const sheetPad = () => !S.tab ? { left: wide() ? 72 : 0, right: 0, top: 0, bottom: 0 } : wide() ? { left: 420, right: 0, top: 0, bottom: 0 } : { left: 0, right: 0, top: 0, bottom: $('#panel').offsetHeight };
function buildings() {
  drop('bld');
  if (!S.bld || S.mode !== '3d') return;
  if (!map.getSource('ofm')) map.addSource('ofm', { type: 'vector', url: 'https://tiles.openfreemap.org/planet' });
  map.addLayer({ id: 'bld', type: 'fill-extrusion', source: 'ofm', 'source-layer': 'building', minzoom: 13, paint: { 'fill-extrusion-color': '#e9e4da', 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': .9 } }, 'a-3d');
}

/* ---------- compare ---------- */
let mapB = null, split = .5, syncing = false;
const cam = m => ({ center: m.getCenter(), zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch(), elevation: m.getCenterElevation(), padding: m.getPadding() });
function link(a, b) { a.on('move', () => { if (syncing || !mapB) return; syncing = true; b().jumpTo(cam(a)); syncing = false; }); }
function setCompare(base) {
  S.cmp = base; $('#cmp').setAttribute('aria-pressed', !!base);
  if (mapB) { mapB.remove(); mapB = null; }
  $('#mapB').hidden = $('#swipe').hidden = !base;
  if (!base) return save();
  const b = mapB = new maplibregl.Map({ container: 'mapB', style: baseStyle(base), ...cam(map), maxPitch: 80, minZoom: 6, maxZoom: 19, pixelRatio: Math.min(devicePixelRatio, 2), attributionControl: false, localIdeographFontFamily: '"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif', maxTileCacheSize: 60 });
  b.on('load', () => { if (b === mapB) { terrain(b); b.jumpTo(cam(map)); } });
  link(b, () => map);
  if (wide() && S.tab) split = (420 + innerWidth) / 2 / innerWidth;
  moveSplit(split); save();
}
link(map, () => mapB);
function moveSplit(v) {
  split = Math.max(.04, Math.min(.96, v));
  $('#mapB').style.clipPath = `inset(0 0 0 ${split * 100}%)`; $('#swipe').style.left = split * 100 + '%';
  $('#swipe').setAttribute('aria-valuenow', Math.round(split * 100));
}
$('#swipe').onpointerdown = e => { e.target.closest('#swipe').setPointerCapture(e.pointerId); };
$('#swipe').onpointermove = e => { if (e.buttons || e.pointerType === 'touch') moveSplit(e.clientX / innerWidth); };
$('#swipe').onkeydown = e => { const d = { ArrowLeft: -.03, ArrowRight: .03 }[e.key]; if (d) moveSplit(split + d); };
$('#cmp').onclick = () => {
  if (S.cmp) return setCompare(null);
  if (!S.hist) setHist(theme.timeline[1].id);
  setCompare('photo'); toast(t('time.compareHint'));
};

/* ---------- timeline ---------- */
let playT;
$('#years').innerHTML = theme.timeline.map(y => `<button data-id="${esc(y.id)}">${y.y}</button>`).join('') + `<button data-id="">${t('time.today')}</button>`;
$('#years').onclick = e => { const b = e.target.closest('button'); if (b) { stop(); S.scene = null; setHist(b.dataset.id || null); if (S.tab === 'layers') renderPanel(); } };
function renderTimeline() {
  const e = entries.get(S.hist);
  document.querySelectorAll('#years button').forEach(b => {
    const on = b.dataset.id === (S.hist || ''); b.setAttribute('aria-pressed', on);
    if (on) { const y = $('#years'); y.scrollTo({ left: b.offsetLeft - y.clientWidth / 2 + b.offsetWidth / 2, behavior: 'smooth' }); }
  });
  $('#histName').textContent = e ? `${e.y || ''} ${e.t}` : t('time.todayBase', { base: BASES[S.base].t });
  $('#histName').title = $('#histName').textContent;
  $('#histOp').value = S.histOp * 100; $('#histOp').disabled = !e;
}
$('#histOp').oninput = e => { S.histOp = e.target.value / 100; if (map.getLayer('hist')) map.setPaintProperty('hist', 'raster-opacity', S.histOp); save(); };
function stop() { clearInterval(playT); playT = null; $('#play').setAttribute('aria-label', t('time.play')); $('#play path').setAttribute('d', 'M8 5.5v13l10.5-6.5z'); }
$('#play').onclick = () => {
  if (playT) return stop();
  const ids = [...theme.timeline.map(t => t.id), null]; let i = ids.indexOf(S.hist); if (i >= ids.length - 1) i = -1;
  const next = () => { i++; setHist(ids[i]); if (i >= ids.length - 1) stop(); };
  playT = setInterval(next, 3500); $('#play').setAttribute('aria-label', t('time.stop')); $('#play path').setAttribute('d', 'M7 6h3.500v12H7zM13.500 6H17v12h-3.500z'); next();
};

/* ---------- panels ---------- */
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => openTab(S.tab === b.dataset.tab ? null : b.dataset.tab));
$('#panelClose').onclick = () => openTab(null);
function openTab(tab) {
  if (S.tab === 'profile' && tab !== 'profile') clearProfile();
  S.tab = tab; closeCard();
  $('#panel').hidden = !tab; document.body.classList.toggle('sheet', !!tab);
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === tab));
  // Easing now would cut a flight short and leave the camera half turned, so wait for it to land.
  if (ready) { const pad = () => map.isEasing() ? map.once('moveend', () => setTimeout(pad)) : map.easeTo({ padding: sheetPad(), duration: 350 }); pad(); }
  if (!tab) return;
  $('#panelTitle').textContent = t('title.' + tab); $('#panelBody').scrollTop = 0; renderPanel();
  if (tab === 'profile') runProfile(S.line, true);
}
const body = $('#panelBody');
function renderPanel() { const y = body.scrollTop; body.innerHTML = PANELS[S.tab](); body.scrollTop = y; if (S.tab === 'layers') listLayers(); }

const lyr = e => {
  const radio = e.g === 'history', on = radio ? S.hist === e.id : S.layers.some(l => l.id === e.id);
  return `<button class="lyr${radio ? ' radio' : ''}" data-layer="${esc(e.id)}" aria-pressed="${on}"><i class="box"></i><span>${e.y && radio ? `${e.y} &nbsp;` : ''}${esc(e.t)}<small>${esc(value(e.org))}</small></span></button>`;
};
const floodKey = () => `<div class="legend">${FLOOD.map(f => `<span><i style="background:${f[2]}"></i>${f[0]}</span>`).join('')}</div>`;
const wellKey = () => `<div class="legend">${Object.values(WELL).map(w => `<span><i class="dot" style="background:${w.c}"></i>${w.t}</span>`).join('')}</div>`;
const floodPick = () => `<div class="chips" role="group" aria-label="${t('flood.rain')}">${['200', '350', '500', '650'].map(v => `<button class="pill" data-flood="${v}" aria-pressed="${S.flood === v}">${v} mm</button>`).join('')}</div>`;
const pathKey = () => S.base !== 'osm' ? '' : `<div class="legend">${Object.entries(PATHS).map(([k, p]) => `<span><svg width="30" height="8" aria-hidden="true"><path d="M0 4H30" stroke="${p.c}" stroke-width="${k === 'steps' ? 6 : 3.5}" stroke-dasharray="${p.dash.map(v => v * 3.5)}"/></svg>${t('osm.' + k)}</span>`).join('')}</div><p class="note">${t('osm.note')}</p>`;
const ctspKey = bld => `<div class="legend">${(bld ? ['tsmc', 'work', 'park', 'near'] : ['out', 'plant', 'intake', 'supply', 'reuse', 'pond', 'mon', 'plan']).map(k => swatch(CTSP[k] + (k === 'plan' ? ';border:2px solid #14272e' : ''), t('ctsp.' + k), bld ? '' : 'dot')).join('')}${bld ? '' : Object.entries(CTSP_ZONE).map(([k, c]) => swatch(c, t('ctsp.' + k))).join('') + Object.entries(CTSP_LINE).map(([k, s]) => strokeKey(s, t('ctsp.' + k), s.dash)).join('')}</div><p class="note">${t(bld ? 'ctsp.noteBuildings' : 'ctsp.noteWater')}</p>`;
const ctspPowerKey = () => `<div class="legend">${Object.entries(CTSP_POWER).map(([k, c]) => swatch(c, t('ctsp.' + k))).join('')}${Object.entries(CTSP_POWER_LINE).map(([k, s]) => strokeKey(s, t('ctsp.' + k), s.dash)).join('')}</div><p class="note">${t('ctsp.notePower')}</p>`;
const swatch = (c, label, cls = '') => `<span><i class="${cls}" style="background:${c}"></i>${label}</span>`;
const strokeKey = (s, label, dash) => `<span><svg width="30" height="8" aria-hidden="true"><path d="M0 4H30" stroke="${s.c}" stroke-width="${s.w}" ${dash ? 'stroke-dasharray="7 4"' : ''}/></svg>${label}</span>`;
const powerKey = bld => bld
  ? `<div class="legend">${Object.entries(POWER_BLD).map(([k, c]) => swatch(c, t('power.b-' + k))).join('')}</div><p class="note">${t('power.noteBuildings')}</p>`
  : `<div class="legend">${Object.entries(POWER).map(([k, c]) => swatch(c, t('power.' + k), 'dot')).join('')}${Object.entries(POWER_SUB).map(([k, c]) => swatch(c, t('power.' + k))).join('')}${Object.entries(POWER_LINE).map(([k, s]) => strokeKey(s, t('power.' + k))).join('')}${strokeKey({ c: '#14272e', w: 3 }, t('power.cable'), true)}</div><p class="note">${t('power.note')}${S.mode === '3d' ? ' ' + t('power.note3d') : ''}</p>`;
const settleKey = () => `<div class="chips" role="group" aria-label="${t('era.label')}">${[1, 2, 3, 4, 5].map(v => `<button class="pill" data-era="${v}" aria-pressed="${S.era === v}">${t('era.' + v)}</button>`).join('')}</div><div class="legend">${Object.values(SETTLE).map(s => `<span><svg viewBox="0 0 32 32" width="15" height="15" aria-hidden="true"><path d="${s.d}" fill="${s.c}"/></svg>${s.t}</span>`).join('')}</div>`;
function keyFor(e) {
  if (e.style === 'settlements') return settleKey();
  if (e.style === 'flood') return floodPick() + floodKey();
  if (e.style === 'wells') return wellKey();
  if (e.style.startsWith('power')) return powerKey(e.style === 'power-buildings');
  if (e.style === 'route-rivers') return riverKey();
  if (e.style === 'ctsp-power') return ctspPowerKey();
  if (e.style.startsWith('ctsp')) return ctspKey(e.style === 'ctsp-buildings');
  if (e.k === 'wra') { const g = (legend[e.id.slice(2)] || []).filter(x => x[1]); return g.length ? `<div class="legend">${g.map(x => `<span><img alt="" src="data:image/png;base64,${x[1]}">${esc(x[0])}</span>`).join('')}</div>` : ''; }
  return '';
}

const notesHtml = () => !theme.notes ? '' : `<h3>${t('notes.title')}</h3><p class="note">${t('notes.intro')}</p>` + theme.notes.map((n, i) => `<details class="grp hist"><summary><span><small>${esc(n.y)}</small>${esc(n.t)}</span></summary><p>${esc(n.d)}</p><div class="row"><button class="pill" data-note="${i}">${t('notes.go')}</button><small>${esc(t('notes.page', { p: n.p }))}</small></div></details>`).join('') + `<p class="note">${t('notes.source')}: <a href="${esc(theme.notesSource.u)}" target="_blank" rel="noopener">${esc(theme.notesSource.t)}</a></p>`;
const ll = f => [...f.geometry.coordinates].reverse().join(), gmaps = q => 'https://www.google.com/maps/dir/?' + new URLSearchParams({ api: 1, travelmode: 'driving', ...q });
const navLink = (href, key) => `<a class="pill" href="${esc(href)}" target="_blank" rel="noopener">${t(key)}</a>`;
const walkHtml = () => !walk ? '' : `${route ? '' : `<h3>${esc(entries.get(theme.walk).t)}</h3>`}<div class="chips"><button class="pill" data-scene="walk" aria-pressed="${S.scene === 'walk'}">${t('walk.show')}</button>${navLink(gmaps({ origin: ll(walk[0]), destination: ll(walk.at(-1)), waypoints: walk.slice(1, -1).map(ll).join('|') }), 'walk.all')}<button class="pill" data-base="osm" aria-pressed="${S.base === 'osm'}">${t('walk.trails')}</button></div>${pathKey()}` +
  walk.map((f, i) => { const p = f.properties; return `<details class="grp hist"><summary><span><small>${esc(t('walk.meta', { n: p._n, kind: value(p.kind), z: p['海拔'] }))}</small>${esc(p.name)}</span></summary><p>${esc(p['簡介'])}</p><p><b>${t('walk.near')}</b><br>${esc(p['附近資料點']).replace(/\n/g, '<br>')}</p>${p['備註'] ? `<p class="note">${esc(p['備註'])}</p>` : ''}<div class="row"><button class="pill" data-stop="${i}">${t('walk.go')}</button>${navLink(gmaps({ destination: ll(f) }), 'walk.nav')}</div></details>`; }).join('') + `<p class="note">${t('walk.note')}</p>${route ? '' : `<h3>${t('walk.more')}</h3>`}`;

/* ---------- multi-day guide: today's day starts open; opening the walk scene opens the walk's day ---------- */
const R = theme.route, openDays = new Set();
const dayDate = n => new Date(Date.parse(R.start + 'T12:00:00+08:00') + (n - 1) * 864e5);
if (route) { const today = R.days.find(n => Math.abs(dayDate(n) - Date.now()) < 12 * 36e5); if (today) openDays.add(today); }
const riverKey = () => `<div class="legend">${Object.entries(ROUTE_RIVER).map(([k, c]) => strokeKey({ c, w: 4 }, t('route.' + k))).join('')}</div>`;
const refsHtml = p => `<p><b>${t('route.refs')}</b></p><ul class="refs">${p._refs.map((r, i) => `<li><a href="${esc(r.u)}" target="_blank" rel="noopener">${esc(p._rt?.[i] ?? r.t)}</a></li>`).join('')}</ul>`;
const part = (p, k) => `<p><b>${esc(field(k))}</b><br>${esc(p[k])}</p>`;
const stopHtml = f => {
  const p = f.properties;
  return `<details class="grp hist"><summary><span><small>${esc(p._tag)} · ${esc(value(p['類型']))}</small>${esc(p.name)}</span></summary><p>${esc(p['簡介'])}</p>${part(p, '現場看什麼')}${part(p, '想一想')}${refsHtml(p)}${p._approx ? `<p class="note">${t('route.approx')}</p>` : ''}` +
    `<div class="row wrap"><button class="pill" data-rstop="${esc(f.id)}">${t('walk.go')}</button>${p._scene ? `<button class="pill" data-scene="${esc(p._scene)}">${t('route.scene')}</button>` : ''}${p._approx ? '' : navLink(gmaps({ destination: ll(f) }), 'walk.nav')}</div></details>`;
};
const dayStops = n => route.filter(f => f.properties._d === n);
const dayName = n => dayDate(n).toLocaleDateString(lang.htmlLang, { month: 'numeric', day: 'numeric', weekday: 'short', timeZone: 'Asia/Taipei' });
const routeHtml = () => `<h3>${t('route.title')}</h3><p class="note">${t('route.intro')}</p><div class="chips"><button class="pill" data-scene="route" aria-pressed="${S.scene === 'route'}">${t('route.show')}</button></div>${riverKey()}` +
  R.days.map(n => `<details class="grp day" data-day="${n}"${openDays.has(n) ? ' open' : ''}><summary><span><small>${esc(t('route.day', { n, date: dayName(n) }))}</small>${t('route.day' + n)}</span></summary><div class="inday">${n === R.walkDay ? walkHtml() : `<div class="chips"><button class="pill" data-rday="${n}">${t('route.map')}</button></div>` + dayStops(n).map(stopHtml).join('')}</div></details>`).join('') +
  `<p class="note">${t('route.note')}</p><h3>${t('walk.more')}</h3>`;
const enterRoute = () => { stop(); closeCard(); S.scene = null; setHist(null); for (const l of [R.rivers, R.layer]) if (!S.layers.some(x => x.id === l)) toggleLayer(l); };
const PANELS = {
  scenes: () => (route ? routeHtml() : walkHtml()) + `<p class="note">${t('scenes.intro')}</p>` +
    theme.scenes.filter(s => (s.id !== 'walk' || !walk) && (s.id !== 'route' || !route)).map(s => `<button class="scene" data-scene="${s.id}" aria-pressed="${S.scene === s.id}"><b>${esc(s.t)}<i>${s.mode.toUpperCase()}</i></b><span>${esc(s.d)}</span></button>`).join('') +
    `<div class="chips" style="margin-top:14px"><button class="btn alt" data-act="share">${t('scenes.share')}</button></div>` + notesHtml(),

  layers: () => `${S.layers.length ? `<h3>${t('layers.active')}</h3>` + [...S.layers].reverse().map(l => { const e = entries.get(l.id); return `<div class="act"><div class="row"><span>${esc(e.t)}${S.bad.has(l.id) ? '<br><span class="bad">' + t('layers.bad') + '</span>' : ''}</span><input type="range" min="5" max="100" value="${l.op * 100}" data-op="${esc(l.id)}" aria-label="${esc(t('layers.opacity', { name: e.t }))}"><button class="icon" data-layer="${esc(l.id)}" aria-label="${esc(t('layers.remove', { name: e.t }))}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>${keyFor(e)}</div>`; }).join('') : ''}
    <h3>${t('layers.catalogue')}</h3>
    <input type="search" id="q" placeholder="${t('layers.searchHint')}" value="${esc(S.q)}" aria-label="${t('layers.search')}">
    <div class="chips"><button class="pill" data-all="0" aria-pressed="${!S.all}">${esc(t('layers.area', { theme: theme.title }))}</button><button class="pill" data-all="1" aria-pressed="${S.all}">${t('layers.all')}</button></div>
    <div id="list"></div>
    <h3>${t('custom.title')}</h3>
    <p class="note">${t('custom.help')}</p>
    <form id="addForm"><div class="row"><input type="text" name="name" placeholder="${t('custom.name')}" aria-label="${t('custom.name')}"></div><div class="row"><input type="url" name="url" required placeholder="https://…" aria-label="${t('custom.url')}"></div><button class="btn">${t('custom.add')}</button></form>`,

  view: () => `<h3>${t('view.base')}</h3><div class="chips">${Object.entries(BASES).map(([k, b]) => `<button class="pill" data-base="${k}" aria-pressed="${S.base === k}">${b.t}</button>`).join('')}</div>${pathKey()}
    ${S.mode === '2d' ? `<h3>3D</h3><p class="note">${t('view.flat')}</p><button class="btn" data-act="to3d">${t('view.to3d')}</button>` : `
    <h3>${t('view.terrain')}</h3><div class="row"><label for="ex">${t('view.exaggeration')}</label><input id="ex" type="range" min="1" max="5" step="0.5" value="${S.ex}"><output>${S.ex}×</output></div>
    <div class="row"><button class="lyr" data-act="bld" aria-pressed="${S.bld}"><i class="box"></i><span>${t('view.buildings')}<small>${t('view.buildingsNote')}</small></span></button></div>
    <h3>${t('view.cameras')}</h3><div class="chips">${theme.cameras.map((c, i) => `<button class="pill" data-cam="${i}">${esc(c.t)}</button>`).join('')}</div>`}
    <h3>${t('view.data')}</h3>${['d:flood', 'd:wells'].map(id => entries.get(id)).filter(Boolean).map(e => lyr(e) + (S.layers.some(l => l.id === e.id) ? keyFor(e) : '')).join('')}
    <p class="note">${t('view.note', { flood: FLOOD_X, well: WELL_X })}</p>`,

  profile: () => `<div class="chips">${theme.profile.presets.map((p, i) => `<button class="pill" data-line="${i}" aria-pressed="${JSON.stringify(p.line) === JSON.stringify(S.line)}">${esc(p.t)}</button>`).join('')}<button class="pill" data-act="draw" aria-pressed="${!!drawing}">${t(drawing ? 'profile.drawing' : 'profile.draw')}</button></div>
    <div id="chart"><p class="note">${t('profile.busy')}</p></div><div id="chartInfo"></div>`,

  about: () => {
    const note = (k, v) => `<p class="note">${t(k, v).replace(/\n/g, '<br>')}</p>`, h = k => `<h3>${t(k)}</h3>`;
    return note('about.intro') + (t('about.language') ? note('about.language') : '') +
      h('about.sources') + note('about.sourceList', { wra: catalog.filter(l => l.k === 'wra').length, history: catalog.filter(l => l.g === 'history').length }) +
      h('about.caution') + note('about.cautionText', { buffer: theme.profile.buffer }) + h('about.install') + note('about.installText');
  }
};

function listLayers() {
  const q = S.q.trim().toLowerCase(), has = e => S.all || e[theme.coverageFlag] || ['geo', 'land', 'custom'].includes(e.g), by = {};
  for (const e of entries.values()) if (has(e) && (!q || [e.t, e.src, e.org, value(e.org), e.y].join(' ').toLowerCase().includes(q))) (by[e.g] ??= []).push(e);
  by.history?.sort((a, b) => (a.y || 9999) - (b.y || 9999));
  $('#list').innerHTML = GROUPS.filter(g => by[g]).map(g => `<details class="grp" data-g="${g}"${q || S.open.has(g) ? ' open' : ''}><summary>${t('group.' + g)} <small>${by[g].length}</small></summary>${by[g].map(lyr).join('')}${g === 'custom' ? `<button class="btn alt" data-act="clear">${t('custom.clear')}</button>` : ''}</details>`).join('') || `<p class="note" style="padding:12px 0">${esc(t('layers.none', { q: S.q }))} ${S.all ? '' : t('layers.tryAll')}</p>`;
  $('#list').querySelectorAll('details').forEach(d => d.ontoggle = () => { if (!S.q) S.open[d.open ? 'add' : 'delete'](d.dataset.g); });
}

body.addEventListener('toggle', ev => { const n = +ev.target.dataset?.day; if (n) openDays[ev.target.open ? 'add' : 'delete'](n); }, true);
body.addEventListener('click', async ev => {
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.layer) { toggleLayer(d.layer); renderPanel(); }
  else if (d.scene) { runScene(d.scene); }
  else if (d.all) { S.all = d.all === '1'; renderPanel(); }
  else if (d.flood) { S.flood = d.flood; const l = S.layers.find(l => l.id === 'd:flood'); if (l) showLayer(l); renderPanel(); save(); }
  else if (d.era) { S.era = +d.era; const l = S.layers.find(l => l.id === 'd:settlements'); if (l) showLayer(l); renderPanel(); save(); }
  else if (d.rday) {
    enterRoute(); const c = dayStops(+d.rday).map(f => f.geometry.coordinates), xs = c.map(p => p[0]), ys = c.map(p => p[1]);
    renderPanel(); if (!wide()) openTab(null);
    // Fit by hand: fitBounds would add its margins to the padding the open sheet already set.
    const box = map.getContainer(), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], mid = (y0 + y1) / 2;
    const px = (deg, room) => Math.log2(room * 360 / (512 * Math.max(deg, 1e-4)));
    fly({ center: [(x0 + x1) / 2, mid - (wide() ? 0 : (y1 - y0) * .08)], zoom: Math.min(14, px(x1 - x0, box.clientWidth - (wide() ? 560 : 130)), px((y1 - y0) / Math.cos(mid * Math.PI / 180), box.clientHeight - 330)) - (S.mode === '3d' ? .7 : 0), duration: 2000, pitch: S.mode === '3d' ? 45 : 0, ground: true });
  }
  else if (d.rstop) {
    enterRoute(); if (!wide()) openTab(null);
    fly({ center: route.find(f => f.id === d.rstop).geometry.coordinates, zoom: 14.5, duration: 2200, ground: true });
  }
  else if (d.stop) {
    // Entering the walk from a stop: use the walk's own base map. Later choices are kept.
    if (!S.layers.some(x => x.id === theme.walk)) { const s = theme.scenes.find(x => x.id === 'walk'); stop(); if (s && S.base !== s.base) setBase(s.base); setHist(s?.hist ?? null); renderPanel(); }
    for (const l of ['d:springs', theme.walk]) if (!S.layers.some(x => x.id === l)) toggleLayer(l);
    if (!wide()) openTab(null); fly({ center: walk[d.stop].geometry.coordinates, zoom: 15, duration: 2000, ground: true });
  }
  else if (d.note) {
    const l = 'd:settlements'; S.era = 5; const on = S.layers.find(x => x.id === l); on ? showLayer(on) : toggleLayer(l);
    if (!wide()) openTab(null); fly({ center: theme.notes[d.note].at, zoom: 14, duration: 2200, ground: true, ...(S.mode === '3d' ? { pitch: 55 } : {}) });
  }
  else if (d.base) { setBase(d.base); renderTimeline(); renderPanel(); save(); }
  else if (d.cam) { if (!wide()) openTab(null); fly({ ...fit(theme.cameras[d.cam]), duration: 2500 }); }
  else if (d.line) { drawing = null; runProfile(theme.profile.presets[d.line].line, true); }
  else if (d.act === 'draw') { drawing = drawing ? null : []; renderPanel(); if (drawing) { $('#chart').innerHTML = `<p class="note">${t('profile.drawHelp')}</p>`; toast(t('profile.first')); } else runProfile(S.line); }
  else if (d.act === 'to3d') setMode('3d');
  else if (d.act === 'bld') { S.bld = !S.bld; buildings(); if (S.bld && map.getZoom() < 13) toast(t('view.buildingsZoom')); renderPanel(); save(); }
  else if (d.act === 'clear') { const c = store.get('custom', []); store.set('custom', []); for (const e of c) { if (S.layers.some(l => l.id === e.id)) toggleLayer(e.id); entries.delete(e.id); } renderPanel(); }
  else if (d.act === 'share') {
    try { if (navigator.share) await navigator.share({ title: document.title, url: location.href }); else { await navigator.clipboard.writeText(location.href); toast(t('share.copied')); } } catch (e) { if (e.name !== 'AbortError') toast(t('share.failed')); }
  }
});
body.addEventListener('input', ev => {
  const el = ev.target;
  if (el.id === 'q') { S.q = el.value; listLayers(); }
  else if (el.dataset.op) { const l = S.layers.find(l => l.id === el.dataset.op); l.op = el.value / 100; applyOpacity(l); save(); }
  else if (el.id === 'ex') { S.ex = +el.value; el.nextElementSibling.textContent = S.ex + '×'; terrain(map); if (mapB) terrain(mapB); save(); }
});
body.addEventListener('submit', ev => {
  ev.preventDefault(); const f = new FormData(ev.target);
  try { const e = parseCustom(f.get('url'), f.get('name').trim()); store.set('custom', [...store.get('custom', []), e]); entries.set(e.id, e); S.open.add('custom'); toggleLayer(e.id); renderPanel(); toast(t('custom.added', { name: e.t })); }
  catch (e) { toast(e instanceof TypeError ? t('custom.badUrl') : e.message, 5000); }
});

function runScene(id) {
  const s = theme.scenes.find(x => x.id === id); stop(); closeCard(); if (id === 'walk' && route) openDays.add(R.walkDay); if (S.tab && !wide()) openTab(null);
  S.histOp = s.histOp ?? S.histOp; if (s.flood) S.flood = s.flood; S.era = 5;
  if (S.base !== s.base) setBase(s.base);
  setHist(s.hist); setMode(s.mode, s.mode === '3d' ? (s.cam != null ? theme.cameras[s.cam] : theme.view3d) : { ...(s.view || theme.view2d), pitch: 0, bearing: 0 });
  setLayers(s.layers); setCompare(s.compare || null); S.scene = id; save();
  if (S.tab) renderPanel();
}

/* ---------- profile ---------- */
let drawing = null, hoverPt = null, run = 0;
function clearProfile() { drawing = null; run++; drop('prof'); dropSource('prof'); hoverPt?.remove(); hoverPt = null; }
function drawLine(coords) {
  const g = { type: 'FeatureCollection', features: [...(coords.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }] : []), ...coords.map((c, i) => ({ type: 'Feature', properties: { name: 'AB'[i] }, geometry: { type: 'Point', coordinates: c } }))] };
  if (map.getSource('prof')) return map.getSource('prof').setData(g);
  map.addSource('prof', { type: 'geojson', data: g });
  map.addLayer({ id: 'prof/c', type: 'line', source: 'prof', paint: { 'line-color': '#fff', 'line-width': 7 } });
  map.addLayer({ id: 'prof/a', type: 'line', source: 'prof', paint: { 'line-color': '#14272e', 'line-width': 3 } });
  map.addLayer({ id: 'prof/p', type: 'circle', source: 'prof', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 12, 'circle-color': '#14272e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'prof/t', type: 'symbol', source: 'prof', filter: ['==', ['geometry-type'], 'Point'], layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 14, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
}
async function runProfile(line, fit) {
  S.line = line; const r = ++run; renderPanel(); drawLine(line);
  if (fit) { const b = new maplibregl.LngLatBounds(line[0], line[0]).extend(line[1]); map.fitBounds(b, { padding: wide() ? { left: 50, right: 70, top: 110, bottom: 160 } : { left: 34, right: 34, top: 80, bottom: 30 }, pitch: S.mode === '3d' ? 45 : 0, bearing: S.mode === '3d' ? map.getBearing() : 0, duration: 1200 }); }
  try {
    const p = await buildProfile(line, theme.profile.buffer, theme); if (r !== run || S.tab !== 'profile') return;
    drawProfile($('#chart'), p, c => { if (!c) { hoverPt?.remove(); hoverPt = null; return; } (hoverPt ??= new maplibregl.Marker({ color: '#0a6587', scale: .8 }).setLngLat(c).addTo(map)).setLngLat(c); });
    const z = p.line.map(q => q.z), kinds = Object.keys(WELL).filter(k => p.wells.some(w => w.kind === k));
    $('#chartInfo').innerHTML = `<div class="legend">${p.springs.length ? '<span><i style="background:var(--spring);border-radius:50% 50% 50% 50%/70% 70% 30% 30%"></i>' + t('profile.springs') + '</span>' : ''}${kinds.map(k => `<span><i style="background:var(--${k});width:4px;height:15px"></i>${WELL[k].t}</span>`).join('')}${p.wells.some(w => w.wl != null) ? '<span><i style="background:var(--ink);height:2px"></i>' + t('profile.level') + '</span>' : ''}</div>
      <p class="note">${t('profile.summary', { len: (p.len / 1000).toFixed(1), max: Math.round(Math.max(...z)), min: Math.round(Math.min(...z)), buffer: theme.profile.buffer })}</p>
      ${p.wells.length + p.springs.length ? `<details class="grp"><summary>${t('profile.table')} <small>${p.wells.length + p.springs.length}</small></summary><table><thead><tr><th>${t('col.name')}</th><th>${t('col.type')}</th><th class="n">${t('col.ground')}</th><th class="n">${t('col.depth')}</th></tr></thead><tbody>${[...p.springs, ...p.wells].sort((a, b) => a.d - b.d).map(o => `<tr><td>${esc(o.name)}</td><td>${esc(value(o.kindName || o.kind))}</td><td class="n">${Math.round(o.z)}</td><td class="n">${o.depth ?? ''}</td></tr>`).join('')}</tbody></table></details>` : `<p class="note">${t('profile.empty')}</p>`}`;
  } catch (e) { console.error(e); if (r === run && $('#chart')) $('#chart').innerHTML = `<p class="note">${t('profile.failed')}</p>`; }
}

/* ---------- identify ---------- */
const HIDE = /^(_|OBJECTID|Shape|SHAPE|gic_sde|TM_?[XY]|TM2|TWD|twd|X_|Y_|CTR_|COUN_ID|TOWN_?ID|ADMICODE|DEPTID|WR_DIST|MANGT|ZONE$|RVB_NO|BASIN_NO|BASIN_ID|EXTENT|ID$|Id$|FID|ST_OLDNO|UD_|S_FROM|LONG_|LAT_|Lat$|Lng$|NAME_E|ADDR_E|TRI_NAMEE|TRINO|IMG_|path|PERIMETER|Code$|Input_FID|監造單|承辦單|井管材|儀器|Sensor|孔數|是否|異動|水位開|完鑿日|單位洩)/;
const rows = p => Object.entries(p).filter(([k, v]) => !HIDE.test(k) && k !== 'name' && !(k === 'kind' && (p.kindName || p['取水方式'])) && v != null && !['', 'null', 'NULL', '9999', 'Null'].includes(String(v).trim())).slice(0, 16).map(([k, v]) => `<dt>${esc(field(k))}</dt><dd>${esc(value(v))}</dd>`).join('');
let cardRun = 0;
function closeCard() { cardRun++; $('#card').hidden = true; document.body.classList.remove('carded'); }
function openCard(title, sub, html) {
  $('#card').innerHTML = `<header><div><h2>${esc(title)}</h2><p class="note" id="cardSub">${esc(sub)}</p></div><button class="icon" aria-label="${t('a11y.close')}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>${html}`;
  $('#card button').onclick = closeCard; $('#card').hidden = false; $('#card').scrollTop = 0; document.body.classList.add('carded');
}
map.on('click', async ev => {
  const { lng, lat } = ev.lngLat;
  if (drawing) {
    drawing.push([+lng.toFixed(5), +lat.toFixed(5)]); drawLine(drawing);
    if (drawing.length === 2) { const l = drawing; drawing = null; if (Math.hypot(l[0][0] - l[1][0], l[0][1] - l[1][1]) < .002) { toast(t('profile.close')); return renderPanel(); } runProfile(l); } else toast(t('profile.second'));
    return;
  }
  const ids = map.getStyle().layers.filter(l => l.id.startsWith('d:') || l.id.startsWith('x:')).filter(l => l.type !== 'raster' && !l.metadata?.quiet).map(l => l.id), pt = ev.point, seen = new Set(), found = [];
  if (ids.length) for (const f of map.queryRenderedFeatures([[pt.x - 14, pt.y - 14], [pt.x + 14, pt.y + 14]], { layers: ids })) { const k = f.source.replace(/3$/, '') + (f.properties.name || '') + (f.properties.c || ''); if (!seen.has(k)) { seen.add(k); found.push(f); } }
  found.sort((a, b) => (b.properties._n ? 2 : b.properties._top || 0) - (a.properties._n ? 2 : a.properties._top || 0)); // entries marked _top win where points overlap
  const wra = S.layers.filter(l => entries.get(l.id)?.k === 'wra');
  if (!found.length && !wra.length) return closeCard();
  const r = ++cardRun, sec = f => { const e = entries.get(f.source.replace(/3$/, '')); return e?.style === 'flood' ? `<h3>${t('card.flood', { depth: FLOOD[f.properties.c - 1][0] })}</h3><p class="note">${t('card.floodNote', { mm: S.flood })}</p>` : `<h3>${esc(f.properties.name || e?.t)}</h3><dl>${rows(f.properties)}</dl>${nav(f)}`; };
  const nav = f => route && f.source === R.layer ? refsHtml(route.find(x => x.properties._tag === f.properties._tag).properties) : f.source === theme.walk ? `<div class="row">${navLink(gmaps({ destination: ll(f.properties._n ? walk[f.properties._n - 1] : f) }), 'walk.nav')}</div>` : '';
  // A tall icon or column is tapped away from its ground point, so report the feature's own position.
  const at = found[0]?.geometry.type === 'Point' ? found[0].geometry.coordinates : [lng, lat];
  const first = found[0], flat = first && entries.get(first.source.replace(/3$/, ''))?.style !== 'flood';
  let html = found.slice(0, 4).map((f, i) => `<section>${i || !flat ? sec(f) : `<dl>${rows(f.properties)}</dl>${nav(f)}`}</section>`).join('');
  if (found.length > 4) html += `<p class="note">${t('card.more', { n: found.length - 4 })}</p>`;
  openCard(flat ? first.properties.name || entries.get(first.source)?.t : t('card.here'), `${at[1].toFixed(5)}, ${at[0].toFixed(5)}`, html + (wra.length ? `<section id="wra"><p class="note">${t('card.wraBusy')}</p></section>` : ''));
  elevation(...at).then(z => { if (r === cardRun) $('#cardSub').textContent += t('card.elevation', { z: Math.round(z) }); }).catch(() => {});
  if (!wra.length) return;
  let out;
  try {
    const b = map.getBounds(), q = new URLSearchParams({ geometry: `${lng},${lat}`, geometryType: 'esriGeometryPoint', sr: 4326, layers: 'all:' + wra.map(l => l.id.slice(2)), tolerance: 14, mapExtent: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(), imageDisplay: `${innerWidth},${innerHeight},96`, returnGeometry: false, f: 'json' });
    const d = await (await fetch(`${WRA}/identify?${q}`)).json(), res = d.results || [];
    out = res.length ? res.slice(0, 5).map(x => `<section><h3>${esc(entries.get('w:' + x.layerId)?.t || x.layerName)}</h3><dl>${rows(x.attributes)}</dl></section>`).join('') : `<p class="note">${t('card.wraEmpty')}</p>`;
  } catch { out = `<p class="note">${t('card.wraFailed')}</p>`; }
  if (r === cardRun) $('#wra').outerHTML = `<section>${out}</section>`;
});

/* ---------- state in URL ---------- */
let saveT, ready = false;
function save() { if (!ready) return; clearTimeout(saveT); saveT = setTimeout(writeUrl, 350); }
function writeUrl() {
  const c = map.getCenter(), h = new URLSearchParams({ t: theme.id, m: S.mode, v: [c.lng.toFixed(5), c.lat.toFixed(5), map.getZoom().toFixed(2), map.getBearing().toFixed(0), map.getPitch().toFixed(0)].join(), b: S.base, e: S.ex, f: S.flood, y: S.era });
  if (S.mode === '3d' && Math.round(map.getCenterElevation())) h.set('z', Math.round(map.getCenterElevation()));
  if (S.hist) { h.set('h', S.hist); h.set('o', S.histOp); }
  const ls = S.layers.map(l => l.id); if (ls.length) h.set('l', ls.join());
  if (S.cmp) h.set('c', S.cmp); if (S.bld) h.set('bld', 1); if (hash.has('lang')) h.set('lang', lang.id); if (hash.has('debug')) h.set('debug', 1);
  history.replaceState(null, '', '#' + h);
}
map.on('moveend', save);

$('#mode').onclick = e => { const m = e.target.dataset.mode; if (m && m !== S.mode) { S.scene = null; setMode(m); } };
$('#themeTitle').textContent = theme.title; $('#themeSub').textContent = theme.subtitle;
if (themes.length > 1) {
  const s = $('#themeSel'); s.hidden = false; s.innerHTML = themes.map(x => `<option value="${esc(x.id)}"${x.id === theme.id ? ' selected' : ''}>${esc(themeName(x))}</option>`).join('');
  s.onchange = () => { location.hash = 't=' + s.value; location.reload(); };
}

$('#langCode').textContent = lang.short;
$('#langSel').innerHTML = languages.map(l => `<option value="${esc(l.id)}" lang="${esc(l.htmlLang)}"${l === lang ? ' selected' : ''}>${esc(l.name)}</option>`).join('');
$('#langSel').onchange = e => { clearTimeout(saveT); if (ready) writeUrl(); switchTo(e.target.value); };

map.on('load', () => {
  addIcons(map); ready = true; map.setPadding(sheetPad());
  if (innerWidth < 740) setTimeout(() => $('#map .maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'), 5000);
  if (!hash.has('v')) { const s = theme.scenes.find(s => s.id === hash.get('s')); runScene(s?.id || theme.start); if (s) { openTab('scenes'); if (s.id === 'walk' && route) body.querySelector(`[data-day="${R.walkDay}"]`)?.scrollIntoView(); if (s.view) { const c = fit(s.view); const [x, y] = c.center; /* on a phone, fit between the top bar and the sheet */ map.jumpTo({ center: [x, y + (wide() ? 0 : .0045)], zoom: c.zoom - (wide() ? 0 : .7), pitch: 0, bearing: 0, padding: sheetPad() }); } } return; }
  const v = hash.get('v').split(',').map(Number), num = (k, d, a, b) => { const n = Number(hash.get(k)); return hash.has(k) && n >= a && n <= b ? n : d; };
  S.ex = num('e', 3, 1, 5); S.histOp = num('o', .85, 0, 1); S.flood = ['200', '350', '500', '650'].includes(hash.get('f')) ? hash.get('f') : '650'; S.bld = hash.has('bld'); S.era = num('y', 5, 1, 5);
  if (BASES[hash.get('b')]) setBase(hash.get('b'));
  setHist(entries.get(hash.get('h'))?.g === 'history' ? hash.get('h') : null);
  S.mode = null; setMode(hash.get('m') === '2d' ? '2d' : '3d'); map.stop();
  if (v.length === 5 && v.every(Number.isFinite)) map.jumpTo({ center: [v[0], v[1]], zoom: v[2], bearing: v[3], pitch: v[4], ...(S.mode === '3d' ? { elevation: num('z', 0, -100, 20000) } : {}) });
  setLayers((hash.get('l') || '').split(',').filter(Boolean));
  if (BASES[hash.get('c')]?.u) setCompare(hash.get('c'));
});

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

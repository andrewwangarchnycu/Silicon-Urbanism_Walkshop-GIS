import { WRA, BASES, DEM, WELL, FLOOD, FLOOD_X, WELL_X, getJSON, baseStyle, rasterSource, addLocal, addIcons, parseCustom, esc } from './layers.js';
import { elevation, buildProfile, drawProfile } from './profile.js';

const $ = s => document.querySelector(s), store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };
const GROUPS = { theme: '主題圖層', history: '百年歷史地圖', river: '河川與流域', station: '水文測站', ground: '地下水與地層下陷', supply: '水庫與水源保護', irrigation: '灌溉渠道', flood: '淹水與防洪排水', coast: '海岸', geo: '地形與地質敏感', land: '土地利用與界線', custom: '我加入的圖層' };
const wide = () => matchMedia('(min-width: 740px) and (min-height: 481px)').matches;
const hash = new URLSearchParams(location.hash.slice(1));

const [themes, catalog, legend] = await Promise.all([getJSON('themes/index.json'), getJSON('data/catalog.json'), getJSON('data/legend.json')]);
const themeId = themes.find(t => t.id === hash.get('t'))?.id || themes[0].id;
const theme = await getJSON(`themes/${themeId}.json`);

const entries = new Map();
for (const l of theme.local) entries.set(l.id, { ...l, g: 'theme', k: 'local', water: 1, [theme.coverageFlag]: 1 });
for (const l of [...catalog, ...store.get('custom', [])]) entries.set(l.id, l);

const S = { mode: '3d', base: 'photo', hist: null, histOp: .85, layers: [], ex: 3, flood: '650', bld: false, cmp: null, scene: null, tab: null, all: false, q: '', open: new Set(['theme']), line: theme.profile.line, bad: new Set() };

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
  S.bad.add(id); const n = id === 'hist' ? entries.get(S.hist)?.t : id === 'base' ? '底圖' : id === 'dem' ? '地形高程' : entries.get(id)?.t;
  if (n) toast(`「${n}」的來源伺服器沒有回應，稍後再試`);
  if (S.tab === 'layers') renderPanel();
});

function drop(prefix) {
  for (const l of map.getStyle().layers) if (l.id === prefix || l.id.startsWith(prefix + '/')) map.removeLayer(l.id);
}
function dropSource(id) { if (map.getSource(id)) map.removeSource(id); }

function setBase(id) {
  S.base = id; drop('base'); dropSource('base'); delete fails.base;
  const b = BASES[id]; if (!b.u) return;
  map.addSource('base', { type: 'raster', tiles: [b.u], tileSize: 256, maxzoom: b.mz, attribution: '內政部國土測繪中心' });
  map.addLayer({ id: 'base', type: 'raster', source: 'base' }, 'a-base');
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
  const t = token[l.id] = Symbol();
  if (e.k !== 'local') {
    if (!map.getSource(l.id)) map.addSource(l.id, rasterSource(e));
    if (!map.getLayer(l.id)) map.addLayer({ id: l.id, type: 'raster', source: l.id, paint: { 'raster-opacity': l.op } }, 'a-raster');
    return;
  }
  try {
    const specs = await addLocal(map, e, S);
    if (token[l.id] !== t || !S.layers.includes(l)) return;
    drop(l.id);
    for (const [before, spec] of specs) map.addLayer(spec, before);
    applyOpacity(l);
  } catch (err) { console.error(err); S.bad.add(l.id); toast(`「${e.t}」載入失敗`); }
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
  if (cam) map.flyTo({ ...fit(cam), duration: 2200 });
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
const cam = m => ({ center: m.getCenter(), zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch(), padding: m.getPadding() });
function link(a, b) { a.on('move', () => { if (syncing || !mapB) return; syncing = true; b().jumpTo(cam(a)); syncing = false; }); }
function setCompare(base) {
  S.cmp = base; $('#cmp').setAttribute('aria-pressed', !!base);
  if (mapB) { mapB.remove(); mapB = null; }
  $('#mapB').hidden = $('#swipe').hidden = !base;
  if (!base) return save();
  const b = mapB = new maplibregl.Map({ container: 'mapB', style: baseStyle(base), ...cam(map), maxPitch: 80, minZoom: 6, maxZoom: 19, pixelRatio: Math.min(devicePixelRatio, 2), attributionControl: false, maxTileCacheSize: 60 });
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
  setCompare('photo'); toast('左：歷史地圖　右：今日航照');
};

/* ---------- timeline ---------- */
let playT;
$('#years').innerHTML = theme.timeline.map(t => `<button data-id="${esc(t.id)}">${t.y}</button>`).join('') + '<button data-id="">今日</button>';
$('#years').onclick = e => { const b = e.target.closest('button'); if (b) { stop(); S.scene = null; setHist(b.dataset.id || null); if (S.tab === 'layers') renderPanel(); } };
function renderTimeline() {
  const e = entries.get(S.hist);
  document.querySelectorAll('#years button').forEach(b => {
    const on = b.dataset.id === (S.hist || ''); b.setAttribute('aria-pressed', on);
    if (on) { const y = $('#years'); y.scrollTo({ left: b.offsetLeft - y.clientWidth / 2 + b.offsetWidth / 2, behavior: 'smooth' }); }
  });
  $('#histName').textContent = e ? `${e.y || ''} ${e.t}` : `今日：${BASES[S.base].t}`;
  $('#histName').title = $('#histName').textContent;
  $('#histOp').value = S.histOp * 100; $('#histOp').disabled = !e;
}
$('#histOp').oninput = e => { S.histOp = e.target.value / 100; if (map.getLayer('hist')) map.setPaintProperty('hist', 'raster-opacity', S.histOp); save(); };
function stop() { clearInterval(playT); playT = null; $('#play').setAttribute('aria-label', '依年代播放'); $('#play path').setAttribute('d', 'M8 5.5v13l10.5-6.5z'); }
$('#play').onclick = () => {
  if (playT) return stop();
  const ids = [...theme.timeline.map(t => t.id), null]; let i = ids.indexOf(S.hist); if (i >= ids.length - 1) i = -1;
  const next = () => { i++; setHist(ids[i]); if (i >= ids.length - 1) stop(); };
  playT = setInterval(next, 3500); $('#play').setAttribute('aria-label', '停止播放'); $('#play path').setAttribute('d', 'M7 6h3.500v12H7zM13.500 6H17v12h-3.500z'); next();
};

/* ---------- panels ---------- */
const TITLES = { scenes: '導覽', layers: '圖層', view: '立體與底圖', profile: '地形水文剖面', about: '說明與資料來源' };
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => openTab(S.tab === b.dataset.tab ? null : b.dataset.tab));
$('#panelClose').onclick = () => openTab(null);
function openTab(t) {
  if (S.tab === 'profile' && t !== 'profile') clearProfile();
  S.tab = t; closeCard();
  $('#panel').hidden = !t; document.body.classList.toggle('sheet', !!t);
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === t));
  if (ready) map.easeTo({ padding: sheetPad(), duration: 350 });
  if (!t) return;
  $('#panelTitle').textContent = TITLES[t]; $('#panelBody').scrollTop = 0; renderPanel();
  if (t === 'profile') runProfile(S.line, true);
}
const body = $('#panelBody');
function renderPanel() { const y = body.scrollTop; body.innerHTML = PANELS[S.tab](); body.scrollTop = y; if (S.tab === 'layers') listLayers(); }

const lyr = e => {
  const radio = e.g === 'history', on = radio ? S.hist === e.id : S.layers.some(l => l.id === e.id);
  return `<button class="lyr${radio ? ' radio' : ''}" data-layer="${esc(e.id)}" aria-pressed="${on}"><i class="box"></i><span>${e.y && radio ? `${e.y}　` : ''}${esc(e.t)}<small>${esc(e.org)}</small></span></button>`;
};
const floodKey = () => `<div class="legend">${FLOOD.map(f => `<span><i style="background:${f[2]}"></i>${f[0]}</span>`).join('')}</div>`;
const wellKey = () => `<div class="legend">${Object.values(WELL).map(w => `<span><i class="dot" style="background:${w.c}"></i>${w.t}</span>`).join('')}</div>`;
const floodPick = () => `<div class="chips" role="group" aria-label="24 小時累積雨量">${['200', '350', '500', '650'].map(v => `<button class="pill" data-flood="${v}" aria-pressed="${S.flood === v}">${v} mm</button>`).join('')}</div>`;
function keyFor(e) {
  if (e.style === 'flood') return floodPick() + floodKey();
  if (e.style === 'wells') return wellKey();
  if (e.k === 'wra') { const g = (legend[e.id.slice(2)] || []).filter(x => x[1]); return g.length ? `<div class="legend">${g.map(x => `<span><img alt="" src="data:image/png;base64,${x[1]}">${esc(x[0])}</span>`).join('')}</div>` : ''; }
  return '';
}

const PANELS = {
  scenes: () => `<p class="note">從一個問題開始看這座台地。點選後會切換地圖、圖層與視角。</p>` +
    theme.scenes.map(s => `<button class="scene" data-scene="${s.id}" aria-pressed="${S.scene === s.id}"><b>${esc(s.t)}<i>${s.mode.toUpperCase()}</i></b><span>${esc(s.d)}</span></button>`).join('') +
    `<div class="chips" style="margin-top:14px"><button class="btn alt" data-act="share">分享目前畫面</button></div>`,

  layers: () => `${S.layers.length ? `<h3>使用中</h3>` + [...S.layers].reverse().map(l => { const e = entries.get(l.id); return `<div class="act"><div class="row"><span>${esc(e.t)}${S.bad.has(l.id) ? '<br><span class="bad">來源沒有回應</span>' : ''}</span><input type="range" min="5" max="100" value="${l.op * 100}" data-op="${esc(l.id)}" aria-label="${esc(e.t)} 透明度"><button class="icon" data-layer="${esc(l.id)}" aria-label="移除 ${esc(e.t)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>${keyFor(e)}</div>`; }).join('') : ''}
    <h3>圖層目錄</h3>
    <input type="search" id="q" placeholder="搜尋圖層，例如：地下水、堡圖" value="${esc(S.q)}" aria-label="搜尋圖層">
    <div class="chips"><button class="pill" data-all="0" aria-pressed="${!S.all}">${esc(theme.title)}範圍</button><button class="pill" data-all="1" aria-pressed="${S.all}">全臺灣</button></div>
    <div id="list"></div>
    <h3>加入自己的圖層</h3>
    <p class="note">貼上 XYZ 圖磚、WMS（含 LAYERS=）、ArcGIS MapServer 或 GeoJSON 網址。來源須為 https 且允許跨網域讀取。只存在這台裝置。</p>
    <form id="addForm"><div class="row"><input type="text" name="name" placeholder="圖層名稱" aria-label="圖層名稱"></div><div class="row"><input type="url" name="url" required placeholder="https://…" aria-label="圖層網址"></div><button class="btn">加入圖層</button></form>`,

  view: () => `<h3>底圖</h3><div class="chips">${Object.entries(BASES).map(([k, b]) => `<button class="pill" data-base="${k}" aria-pressed="${S.base === k}">${b.t}</button>`).join('')}</div>
    ${S.mode === '2d' ? `<h3>3D</h3><p class="note">目前為 2D。切到 3D 後，地圖會鋪在地形上，井深與淹水深度會立起來。</p><button class="btn" data-act="to3d">切換到 3D</button>` : `
    <h3>地形</h3><div class="row"><label for="ex">垂直誇張</label><input id="ex" type="range" min="1" max="5" step="0.5" value="${S.ex}"><output>${S.ex}×</output></div>
    <div class="row"><button class="lyr" data-act="bld" aria-pressed="${S.bld}"><i class="box"></i><span>3D 建物<small>OpenStreetMap，拉近後顯示</small></span></button></div>
    <h3>視角</h3><div class="chips">${theme.cameras.map((c, i) => `<button class="pill" data-cam="${i}">${esc(c.t)}</button>`).join('')}</div>`}
    <h3>資料視覺化</h3>${['d:flood', 'd:wells'].map(id => entries.get(id)).filter(Boolean).map(e => lyr(e) + (S.layers.some(l => l.id === e.id) ? keyFor(e) : '')).join('')}
    <p class="note">3D 時，淹水柱高為代表水深的 ${FLOOD_X} 倍，井柱高為井深的 ${WELL_X} 倍。井柱往上立，是為了看得見；實際是往地下延伸，真實關係請看「剖面」。</p>`,

  profile: () => `<div class="chips">${theme.profile.presets.map((p, i) => `<button class="pill" data-line="${i}" aria-pressed="${JSON.stringify(p.line) === JSON.stringify(S.line)}">${esc(p.t)}</button>`).join('')}<button class="pill" data-act="draw" aria-pressed="${!!drawing}">${drawing ? '請在地圖點兩下…' : '自己畫一條'}</button></div>
    <div id="chart"><p class="note">計算中…</p></div><div id="chartInfo"></div>`,

  about: () => `<p class="note">以步行工作坊為目的製作的水資源圖台。圖層直接連到各機關的公開服務，內容與更新以原單位為準，不能作為工程、防災或產權依據。</p>
    <h3>資料來源</h3><p class="note">
    經濟部水利署 GIC 公開圖資服務（${catalog.filter(l => l.k === 'wra').length} 層）<br>農業部農田水利署 灌排渠道系統圖<br>內政部國土測繪中心 WMTS<br>臺中市政府都市發展局 大肚台地湧泉水井水堀調查（政府資料開放授權）<br>中央研究院 GIS 專題中心 臺灣／臺中百年歷史地圖（${catalog.filter(l => l.g === 'history').length} 幅）<br>OpenStreetMap 貢獻者、OpenFreeMap（建物）<br>AWS Terrain Tiles（地形高程）</p>
    <h3>使用時請留意</h3><p class="note">歷史地圖經後人對位，與今日地形會有數十公尺誤差。湧泉調查約為 2020 年前後公開，部分湧泉已乾涸。淹水潛勢、井位與渠道在本站以 2026 年 12 月擷取的快照繪製 3D；圖層目錄內的水利署圖層則為即時連線。剖面上的井與泉是把沿線 ${theme.profile.buffer} 公尺內的點投影到線上。</p>
    <h3>加到主畫面</h3><p class="note">在 iPhone 或 iPad 的 Safari 點「分享」，選「加入主畫面」，就能全螢幕開啟。看過的圖磚會暫存，收訊不佳時仍可檢視。</p>`
};

function listLayers() {
  const q = S.q.trim().toLowerCase(), has = e => S.all || e[theme.coverageFlag] || ['geo', 'land', 'custom'].includes(e.g), by = {};
  for (const e of entries.values()) if (has(e) && (!q || (e.t + e.org + (e.y || '')).toLowerCase().includes(q))) (by[e.g] ??= []).push(e);
  by.history?.sort((a, b) => (a.y || 9999) - (b.y || 9999));
  $('#list').innerHTML = Object.entries(GROUPS).filter(([g]) => by[g]).map(([g, t]) => `<details class="grp" data-g="${g}"${q || S.open.has(g) ? ' open' : ''}><summary>${t} <small>${by[g].length}</small></summary>${by[g].map(lyr).join('')}${g === 'custom' ? '<button class="btn alt" data-act="clear">清除全部自訂圖層</button>' : ''}</details>`).join('') || `<p class="note" style="padding:12px 0">沒有符合「${esc(S.q)}」的圖層。${S.all ? '' : '試試切換到「全臺灣」。'}</p>`;
  $('#list').querySelectorAll('details').forEach(d => d.ontoggle = () => { if (!S.q) S.open[d.open ? 'add' : 'delete'](d.dataset.g); });
}

body.addEventListener('click', async ev => {
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.layer) { toggleLayer(d.layer); renderPanel(); }
  else if (d.scene) { runScene(d.scene); }
  else if (d.all) { S.all = d.all === '1'; renderPanel(); }
  else if (d.flood) { S.flood = d.flood; const l = S.layers.find(l => l.id === 'd:flood'); if (l) showLayer(l); renderPanel(); save(); }
  else if (d.base) { setBase(d.base); renderTimeline(); renderPanel(); save(); }
  else if (d.cam) { if (!wide()) openTab(null); map.flyTo({ ...fit(theme.cameras[d.cam]), duration: 2500 }); }
  else if (d.line) { drawing = null; runProfile(theme.profile.presets[d.line].line, true); }
  else if (d.act === 'draw') { drawing = drawing ? null : []; renderPanel(); if (drawing) { $('#chart').innerHTML = '<p class="note">在地圖上點起點，再點終點。</p>'; toast('點選剖面起點'); } else runProfile(S.line); }
  else if (d.act === 'to3d') setMode('3d');
  else if (d.act === 'bld') { S.bld = !S.bld; buildings(); if (S.bld && map.getZoom() < 13) toast('拉近到街區尺度就會出現建物'); renderPanel(); save(); }
  else if (d.act === 'clear') { const c = store.get('custom', []); store.set('custom', []); for (const e of c) { if (S.layers.some(l => l.id === e.id)) toggleLayer(e.id); entries.delete(e.id); } renderPanel(); }
  else if (d.act === 'share') {
    try { if (navigator.share) await navigator.share({ title: document.title, url: location.href }); else { await navigator.clipboard.writeText(location.href); toast('已複製連結'); } } catch (e) { if (e.name !== 'AbortError') toast('無法分享，請直接複製網址列'); }
  }
});
body.addEventListener('input', ev => {
  const t = ev.target;
  if (t.id === 'q') { S.q = t.value; listLayers(); }
  else if (t.dataset.op) { const l = S.layers.find(l => l.id === t.dataset.op); l.op = t.value / 100; applyOpacity(l); save(); }
  else if (t.id === 'ex') { S.ex = +t.value; t.nextElementSibling.textContent = S.ex + '×'; terrain(map); if (mapB) terrain(mapB); save(); }
});
body.addEventListener('submit', ev => {
  ev.preventDefault(); const f = new FormData(ev.target);
  try { const e = parseCustom(f.get('url'), f.get('name').trim()); store.set('custom', [...store.get('custom', []), e]); entries.set(e.id, e); S.open.add('custom'); toggleLayer(e.id); renderPanel(); toast(`已加入「${e.t}」`); }
  catch (e) { toast(e instanceof TypeError ? '網址格式不正確' : e.message, 5000); }
});

function runScene(id) {
  const s = theme.scenes.find(x => x.id === id); stop(); if (S.tab && !wide()) openTab(null);
  S.histOp = s.histOp ?? S.histOp; if (s.flood) S.flood = s.flood;
  if (S.base !== s.base) setBase(s.base);
  setHist(s.hist); setMode(s.mode, s.mode === '3d' ? (s.cam != null ? theme.cameras[s.cam] : theme.view3d) : { ...theme.view2d, pitch: 0, bearing: 0 });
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
    $('#chartInfo').innerHTML = `<div class="legend">${p.springs.length ? '<span><i style="background:var(--spring);border-radius:50% 50% 50% 50%/70% 70% 30% 30%"></i>湧泉・水井・水堀</span>' : ''}${kinds.map(k => `<span><i style="background:var(--${k});width:4px;height:15px"></i>${WELL[k].t}</span>`).join('')}${p.wells.some(w => w.wl != null) ? '<span><i style="background:var(--ink);height:2px"></i>井內水位</span>' : ''}</div>
      <p class="note">A 到 B 全長 ${(p.len / 1000).toFixed(1)} km，最高 ${Math.round(Math.max(...z))} m，最低 ${Math.round(Math.min(...z))} m。垂直方向已放大；符號高度是各點自己的地面高程，所以可能離開剖面線。井與泉取自剖面兩側 ${theme.profile.buffer} m 內。</p>
      ${p.wells.length + p.springs.length ? `<details class="grp"><summary>沿線井泉明細 <small>${p.wells.length + p.springs.length}</small></summary><table><thead><tr><th>名稱</th><th>類型</th><th class="n">地面 m</th><th class="n">井深 m</th></tr></thead><tbody>${[...p.springs, ...p.wells].sort((a, b) => a.d - b.d).map(o => `<tr><td>${esc(o.name)}</td><td>${esc(o.kindName || o.kind)}</td><td class="n">${Math.round(o.z)}</td><td class="n">${o.depth ?? ''}</td></tr>`).join('')}</tbody></table></details>` : '<p class="note">這條線附近沒有井或泉的資料。</p>'}`;
  } catch (e) { console.error(e); if (r === run && $('#chart')) $('#chart').innerHTML = '<p class="note">地形高程讀取失敗，請確認網路後再選一次剖面。</p>'; }
}

/* ---------- identify ---------- */
const HIDE = /^(OBJECTID|Shape|SHAPE|gic_sde|TM_?[XY]|TM2|TWD|twd|X_|Y_|CTR_|COUN_ID|TOWN_?ID|ADMICODE|DEPTID|WR_DIST|MANGT|ZONE$|RVB_NO|BASIN_NO|BASIN_ID|EXTENT|ID$|Id$|FID|ST_OLDNO|UD_|S_FROM|LONG_|LAT_|Lat$|Lng$|NAME_E|ADDR_E|TRI_NAMEE|TRINO|IMG_|path|PERIMETER|Code$|Input_FID|監造單|承辦單|井管材|儀器|Sensor|孔數|是否|異動|水位開|完鑿日|單位洩)/;
const NAME = { NAME: '名稱', Name: '名稱', NAME_C: '站名', ST_NO: '站號', ADDR_C: '地址', TRI_NAME: '河川', STATUS: '狀態', st_status: '狀態', Status: '狀態', RV_NAME: '河川', BASIN_NAME: '流域', DRAIN_NAME: '排水', ORG_MNG: '管理單位', NOTI_NAME: '公告', NOTI_NO: '公告文號', NOTI_D: '公告日期', NOTI_DATE: '公告日期', WELL_NAME: '井名', WELL_DEPTH: '井深 (m)', DESIGN_WY: '設計出水量', D_WELL: '井深 (m)', WELL_NO: '井號', ELEV: '高程 (m)', RIVER_NAME: '河川', RES_NAME: '水庫', flood_dept: '淹水深度 (m)', CityName: '縣市', TownName: '鄉鎮', Side: '岸別', Type: '型式', River: '河川', Reach: '河段', Wra_unit: '管理單位', BANK: '岸別', MILAGE: '里程', NOTE: '備註', REMARKS: '備註', REMARK: '備註', GWZ_NAME: '地下水區', GW_ZONE: '地下水區', ZONNAME: '地下水區', ADDRESS: '地址', LEVEL0: '零點高程', CROSSRIVER: '跨河橋梁', County: '縣市', Town: '鄉鎮', DRAINAGE_A: '集水面積 (km²)', '水位高_': '水位高程 (m)', '管理單': '管理單位', '地下_1': '地下水區', '水資源': '水資源分區', '基準高_': '基準高程 (m)', '井深_m_': '井深 (m)', '所屬縣': '縣市', '所屬鄉': '鄉鎮', '靜水位_': '靜水位 (m)', '抽水量_': '抽水量', '含水_1': '含水層深度 (m)', '透水係': '透水係數', '導水係': '導水係數', depth: '井深 (m)', elev: '井頂高程 (m)', wl: '水位高程 (m)', kindName: '類型', kind: '類型' };
const rows = p => Object.entries(p).filter(([k, v]) => !HIDE.test(k) && k !== 'name' && !(k === 'kind' && p.kindName) && v != null && !['', 'null', 'NULL', '9999', 'Null'].includes(String(v).trim())).slice(0, 16).map(([k, v]) => `<dt>${esc(NAME[k] || k.replace(/_$/, ''))}</dt><dd>${esc(v)}</dd>`).join('');
let cardRun = 0;
function closeCard() { cardRun++; $('#card').hidden = true; document.body.classList.remove('carded'); }
function openCard(title, sub, html) {
  $('#card').innerHTML = `<header><div><h2>${esc(title)}</h2><p class="note" id="cardSub">${esc(sub)}</p></div><button class="icon" aria-label="關閉"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>${html}`;
  $('#card button').onclick = closeCard; $('#card').hidden = false; $('#card').scrollTop = 0; document.body.classList.add('carded');
}
map.on('click', async ev => {
  const { lng, lat } = ev.lngLat;
  if (drawing) {
    drawing.push([+lng.toFixed(5), +lat.toFixed(5)]); drawLine(drawing);
    if (drawing.length === 2) { const l = drawing; drawing = null; if (Math.hypot(l[0][0] - l[1][0], l[0][1] - l[1][1]) < .002) { toast('兩點太近，請重畫'); return renderPanel(); } runProfile(l); } else toast('再點終點');
    return;
  }
  const ids = map.getStyle().layers.filter(l => l.id.startsWith('d:') || l.id.startsWith('x:')).filter(l => l.type !== 'raster').map(l => l.id), pt = ev.point, seen = new Set(), found = [];
  if (ids.length) for (const f of map.queryRenderedFeatures([[pt.x - 14, pt.y - 14], [pt.x + 14, pt.y + 14]], { layers: ids })) { const k = f.source.replace(/3$/, '') + (f.properties.name || '') + (f.properties.c || ''); if (!seen.has(k)) { seen.add(k); found.push(f); } }
  const wra = S.layers.filter(l => entries.get(l.id)?.k === 'wra');
  if (!found.length && !wra.length) return closeCard();
  const r = ++cardRun, sec = f => { const e = entries.get(f.source.replace(/3$/, '')); return e?.style === 'flood' ? `<h3>淹水深度 ${FLOOD[f.properties.c - 1][0]}</h3><p class="note">24 小時 ${S.flood} mm 情境，80 m 網格</p>` : `<h3>${esc(f.properties.name || e?.t)}</h3><dl>${rows(f.properties)}</dl>`; };
  // A tall icon or column is tapped away from its ground point, so report the feature's own position.
  const at = found[0]?.geometry.type === 'Point' ? found[0].geometry.coordinates : [lng, lat];
  const first = found[0], flat = first && entries.get(first.source.replace(/3$/, ''))?.style !== 'flood';
  let html = found.slice(0, 4).map((f, i) => `<section>${i || !flat ? sec(f) : `<dl>${rows(f.properties)}</dl>`}</section>`).join('');
  if (found.length > 4) html += `<p class="note">附近另有 ${found.length - 4} 筆，拉近地圖再點。</p>`;
  openCard(flat ? first.properties.name || entries.get(first.source)?.t : '此處資料', `${at[1].toFixed(5)}, ${at[0].toFixed(5)}`, html + (wra.length ? '<section id="wra"><p class="note">查詢水利署圖層…</p></section>' : ''));
  elevation(...at).then(z => { if (r === cardRun) $('#cardSub').textContent += `　地面高程約 ${Math.round(z)} m`; }).catch(() => {});
  if (!wra.length) return;
  let out;
  try {
    const b = map.getBounds(), q = new URLSearchParams({ geometry: `${lng},${lat}`, geometryType: 'esriGeometryPoint', sr: 4326, layers: 'all:' + wra.map(l => l.id.slice(2)), tolerance: 14, mapExtent: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(), imageDisplay: `${innerWidth},${innerHeight},96`, returnGeometry: false, f: 'json' });
    const d = await (await fetch(`${WRA}/identify?${q}`)).json(), res = d.results || [];
    out = res.length ? res.slice(0, 5).map(x => `<section><h3>${esc(entries.get('w:' + x.layerId)?.t || x.layerName)}</h3><dl>${rows(x.attributes)}</dl></section>`).join('') : '<p class="note">水利署圖層在這一點沒有資料。</p>';
  } catch { out = '<p class="note">水利署伺服器沒有回應，請稍後再點一次。</p>'; }
  if (r === cardRun) $('#wra').outerHTML = `<section>${out}</section>`;
});

/* ---------- state in URL ---------- */
let saveT, ready = false;
function save() {
  if (!ready) return; clearTimeout(saveT);
  saveT = setTimeout(() => {
    const c = map.getCenter(), h = new URLSearchParams({ t: theme.id, m: S.mode, v: [c.lng.toFixed(5), c.lat.toFixed(5), map.getZoom().toFixed(2), map.getBearing().toFixed(0), map.getPitch().toFixed(0)].join(), b: S.base, e: S.ex, f: S.flood });
    if (S.hist) { h.set('h', S.hist); h.set('o', S.histOp); }
    const ls = S.layers.filter(l => !l.id.startsWith('x:')).map(l => l.id); if (ls.length) h.set('l', ls.join());
    if (S.cmp) h.set('c', S.cmp); if (S.bld) h.set('bld', 1); if (hash.has('debug')) h.set('debug', 1);
    history.replaceState(null, '', '#' + h);
  }, 350);
}
map.on('moveend', save);

$('#mode').onclick = e => { const m = e.target.dataset.mode; if (m && m !== S.mode) { S.scene = null; setMode(m); } };
$('#themeTitle').textContent = theme.title; $('#themeSub').textContent = theme.subtitle;
if (themes.length > 1) {
  const s = $('#themeSel'); s.hidden = false; s.innerHTML = themes.map(t => `<option value="${esc(t.id)}"${t.id === theme.id ? ' selected' : ''}>${esc(t.t)}</option>`).join('');
  s.onchange = () => { location.hash = 't=' + s.value; location.reload(); };
}

map.on('load', () => {
  addIcons(map); ready = true; map.setPadding(sheetPad());
  if (innerWidth < 740) setTimeout(() => $('#map .maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'), 5000);
  if (!hash.has('v')) return runScene(theme.start);
  const v = hash.get('v').split(',').map(Number), num = (k, d, a, b) => { const n = Number(hash.get(k)); return hash.has(k) && n >= a && n <= b ? n : d; };
  S.ex = num('e', 3, 1, 5); S.histOp = num('o', .85, 0, 1); S.flood = ['200', '350', '500', '650'].includes(hash.get('f')) ? hash.get('f') : '650'; S.bld = hash.has('bld');
  if (BASES[hash.get('b')]) setBase(hash.get('b'));
  setHist(entries.get(hash.get('h'))?.g === 'history' ? hash.get('h') : null);
  S.mode = null; setMode(hash.get('m') === '2d' ? '2d' : '3d'); map.stop();
  if (v.length === 5 && v.every(Number.isFinite)) map.jumpTo({ center: [v[0], v[1]], zoom: v[2], bearing: v[3], pitch: v[4] });
  setLayers((hash.get('l') || '').split(',').filter(Boolean));
  if (BASES[hash.get('c')]?.u) setCompare(hash.get('c'));
});

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

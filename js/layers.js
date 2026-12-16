// Layer factory: turns catalogue entries into MapLibre sources and layers.
import { t, lang, value, loadData } from './i18n.js';
import { OSM_URL, osmLayers } from './osm.js';
export const WRA = 'https://maps.wra.gov.tw/arcgis/rest/services/WMS/GIC_WMS/MapServer';
const NLSC = id => `https://wmts.nlsc.gov.tw/wmts/${id}/default/GoogleMapsCompatible/{z}/{y}/{x}`;
const nlsc = value('內政部國土測繪中心');

const base = (key, id, mz) => { const o = lang.bases?.[key] || {}; return { t: t('base.' + key), u: id && NLSC(o.id || id), mz, gray: o.gray }; };
export const BASES = {
  gray: base('gray', 'EMAP01', 19), emap: base('emap', 'EMAP5', 19), osm: { t: t('base.osm'), u: OSM_URL, vector: true }, photo: base('photo', 'PHOTO2', 19), relief: base('relief', 'MOI_SHADERMAP', 17), none: base('none')
};
export const baseSource = b => b.vector ? { type: 'vector', url: b.u } : ({ type: 'raster', tiles: [b.u], tileSize: 256, maxzoom: b.mz, attribution: `<a href="https://maps.nlsc.gov.tw/" target="_blank" rel="noopener">${esc(nlsc)}</a>` });
export const baseLayers = b => b.vector ? osmLayers() : [{ id: 'base', type: 'raster', source: 'base', paint: b.gray ? { 'raster-saturation': -1, 'raster-contrast': -.15, 'raster-brightness-min': .25 } : {} }];
export const DEM = {
  type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 14,
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
  attribution: 'DEM: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">AWS Terrain Tiles</a>'
};

export const WELL = {
  obs: { t: t('well.obs'), c: '#257de0' },
  drought: { t: t('well.drought'), c: '#f47230' },
  quality: { t: t('well.quality'), c: '#00b894' }
};
// Settlements by water source. Both kinds of spring share a hue, so shape carries the difference.
export const SETTLE = {
  spring: { t: t('kind.spring'), c: '#2a78d6', d: 'M16 5a11 11 0 1 0 .01 0z' },
  valley: { t: t('kind.valley'), c: '#2a78d6', d: 'M16 2L30 16 16 30 2 16z' },
  well: { t: t('kind.well'), c: '#c2410c', d: 'M6 6h20v20H6z' },
  pond: { t: t('kind.pond'), c: '#1baf7a', d: 'M9 4h14l7 12-7 12H9L2 16z' },
  canal: { t: t('kind.canal'), c: '#eda100', d: 'M16 3L30 28H2z' }
};
// class 1-5 of the WRA flood-potential map: label, representative depth (m), colour
export const FLOOD = [
  [t('flood.1'), .4, '#b5d4f4'], [t('flood.2'), .75, '#7fb2e8'], [t('flood.3'), 1.5, '#4189d6'], [t('flood.4'), 2.5, '#1c5fae'], [t('flood.5'), 4, '#0d366b']
];
export const FLOOD_X = 60, WELL_X = 5; // vertical exaggeration of thematic 3D marks

const json = {};
export const getJSON = u => json[u] ??= fetch(u).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { delete json[u]; throw e; });

export function baseStyle(baseId = 'gray') {
  const b = BASES[baseId], s = {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { dem: DEM },
    layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#dfe6e7' } }]
  };
  if (b?.u) {
    s.sources.base = baseSource(b);
    s.layers.push(...baseLayers(b));
  }
  for (const a of ['a-base', 'a-hist', 'a-raster', 'a-line', 'a-3d', 'a-top', 'a-walk'])
    s.layers.push({ id: a, type: 'background', layout: { visibility: 'none' }, paint: { 'background-opacity': 0 } });
  return s;
}

export function rasterSource(e) {
  const s = { type: 'raster', attribution: e.org ? esc(value(e.org)) : '' };
  if (e.k === 'wra' || e.k === 'arcgis') {
    const root = e.k === 'wra' ? WRA : e.u, show = e.k === 'wra' ? `&layers=show:${e.id.slice(2)}` : '';
    s.tiles = [`${root}/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=1024,1024&dpi=192&format=png32&transparent=true${show}&f=image`];
    s.tileSize = 512;
  } else { s.tiles = [e.u]; s.tileSize = e.ts || 256; s.maxzoom = e.mz || 19; }
  if (e.b) s.bounds = [Math.max(e.b[0], -180), e.b[1], e.b[2], e.b[3]];
  return s;
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

function ring([x, y], r, n) {
  const k = r / 111320, cx = k / Math.cos(y * Math.PI / 180), a = [];
  for (let i = 0; i <= n; i++) { const t = i / n * 2 * Math.PI; a.push([x + cx * Math.cos(t), y + k * Math.sin(t)]); }
  return [a];
}
export function floodCells(d, scenario) {
  const i = d.scenarios.indexOf(scenario), p = 3 - i, [x0, y0] = d.origin, [dx, dy] = d.step, f = [];
  for (const [ix, iy, code] of d.cells) {
    const c = Math.floor(code / 10 ** p) % 10; if (!c) continue;
    const x = x0 + ix * dx, y = y0 + iy * dy, X = x + dx, Y = y + dy;
    f.push({ type: 'Feature', properties: { c, h: FLOOD[c - 1][1] }, geometry: { type: 'Polygon', coordinates: [[[x, y], [X, y], [X, Y], [x, Y], [x, y]]] } });
  }
  return { type: 'FeatureCollection', features: f };
}
const wellColor = ['match', ['get', 'kind'], ...Object.entries(WELL).flatMap(([k, v]) => [k, v.c]), '#888'];
const label = (size, extra = {}) => ({ 'text-font': ['Noto Sans Regular'], 'text-field': ['get', 'name'], 'text-size': size, 'text-anchor': 'top', 'text-offset': [0, 1.1], 'text-optional': true, ...extra });
const halo = { 'text-color': '#14272e', 'text-halo-color': '#fff', 'text-halo-width': 1.6 };

export const CTSP = { tsmc: '#e07b00', park: '#8fa3ad', near: '#c9c3b6', work: 'rgba(224,123,0,.3)', out: '#b3261e', plant: '#7a4b9a', intake: '#0a3f8f', supply: '#2f8fd0', reuse: '#0f8a6d', pond: '#58b7c9', mon: '#14272e', plan: '#ffffff' };
export const CTSP_LINE = { main: { c: '#b3261e', w: 4, dash: [2, 1] }, sewer: { c: '#7a4b9a', w: 2.5 }, ditch: { c: '#1d7fb0', w: 2.5 }, trunk: { c: '#1450c8', w: 4 }, rpipe: { c: '#0f8a6d', w: 4 }, link: { c: '#1450c8', w: 2, dash: [1, 1.5] } };
export const CTSP_ZONE = { wzone: 'rgba(47,143,208,.45)' };
export const CTSP_POWER = { ehv: '#b3124f', dsub: '#5f7480', pzone: 'rgba(179,18,79,.4)', pplan: 'rgba(242,194,48,.55)', ptunnel: 'rgba(224,123,0,.7)' };
export const CTSP_POWER_LINE = { l345: { c: '#b3124f', w: 3.5 }, l161: { c: '#7a4b9a', w: 2.5 }, range: { c: '#14272e', w: 2.5, dash: [3, 1.5] } };
export const ROUTE_STOP = '#a3320b';
export const ROUTE_RIVER = { supply: '#1450c8', wu: '#0f8a6d', zhuoshui: '#7a4b9a' };
const byKey = o => ['match', ['get', '_k'], ...Object.entries(o).flat(), '#888'];
function ctsp(e, src, is3d) {
  const line = { 'line-cap': 'butt', 'line-join': 'round' };
  const solid = ['!', ['in', ['get', '_k'], ['literal', ['site', 'work']]]];
  if (e.style === 'ctsp-buildings') return [
    ['a-line', { id: src + '/w', type: 'fill', source: src, filter: ['==', ['get', '_k'], 'work'], paint: { 'fill-color': CTSP.work } }],
    is3d ? ['a-3d', { id: src + '/a', type: 'fill-extrusion', source: src, filter: solid, paint: { 'fill-extrusion-color': byKey(CTSP), 'fill-extrusion-height': ['get', '_h'], 'fill-extrusion-opacity': .92 } }]
      : ['a-line', { id: src + '/a', type: 'fill', source: src, filter: solid, paint: { 'fill-color': byKey(CTSP), 'fill-outline-color': '#5b4a35' } }],
    ['a-line', { id: src + '/s', type: 'line', source: src, metadata: { quiet: true }, filter: ['!', solid], layout: line, paint: { 'line-color': CTSP.tsmc, 'line-width': 3, 'line-dasharray': [3, 1.5] } }],
    ['a-top', { id: src + '/wl', type: 'symbol', source: src, minzoom: 12.5, filter: ['==', ['get', '_k'], 'work'], layout: label(14, { 'text-offset': [0, 0], 'text-anchor': 'center', 'text-max-width': 10 }), paint: halo }],
    ['a-top', { id: src + '/l', type: 'symbol', source: src, minzoom: 14.5, filter: ['==', ['get', '_k'], 'tsmc'], layout: label(12, { 'text-offset': [0, 0], 'text-anchor': 'center', 'text-max-width': 8 }), paint: halo }]
  ];
  const isPoint = ['==', ['geometry-type'], 'Point'], isArea = ['==', ['geometry-type'], 'Polygon'];
  const strokes = set => Object.entries(set).flatMap(([k, s]) => [
      ['a-line', { id: `${src}/${k}-c`, type: 'line', source: src, metadata: { quiet: true }, filter: ['==', ['get', '_k'], k], layout: line, paint: { 'line-color': '#fff', 'line-width': s.w + 2.5 } }],
      ['a-line', { id: `${src}/${k}`, type: 'line', source: src, filter: ['==', ['get', '_k'], k], layout: line, paint: { 'line-color': s.c, 'line-width': s.w, ...(s.dash ? { 'line-dasharray': s.dash } : {}) } }]]);
  const zones = set => [
    ['a-line', { id: src + '/z', type: 'fill', source: src, filter: isArea, paint: { 'fill-color': byKey(set) } }],
    ['a-line', { id: src + '/zo', type: 'line', source: src, metadata: { quiet: true }, filter: isArea, layout: line, paint: { 'line-color': '#14272e', 'line-width': 1.5 } }]];
  const zoneLabel = ['a-top', { id: src + '/zl', type: 'symbol', source: src, minzoom: 13.8, filter: isArea, layout: label(12, { 'text-offset': [0, 0], 'text-anchor': 'center', 'text-max-width': 8 }), paint: halo }];
  if (e.style === 'ctsp-power') return [
    ...zones(CTSP_POWER), ...strokes(CTSP_POWER_LINE), zoneLabel,
    ['a-top', { id: src + '/a', type: 'symbol', source: src, filter: isPoint, layout: label(13, { 'icon-image': ['concat', 'sub-', ['get', '_k']], 'icon-size': ['match', ['get', '_k'], 'ehv', .55, .38], 'icon-allow-overlap': true, 'text-offset': [0, 1], 'text-max-width': 8, 'symbol-sort-key': ['-', 0, ['get', '_top']] }), paint: halo }]
  ];
  return [
    ...zones(CTSP_ZONE), ...strokes(CTSP_LINE), zoneLabel,
    ['a-top', { id: src + '/a', type: 'circle', source: src, filter: isPoint, paint: { 'circle-color': byKey(CTSP), 'circle-radius': ['match', ['get', '_k'], 'out', 10, 'plant', 9, 7], 'circle-stroke-color': ['match', ['get', '_k'], 'plan', '#14272e', '#fff'], 'circle-stroke-width': 2 } }],
    ['a-top', { id: src + '/l', type: 'symbol', source: src, filter: ['==', ['geometry-type'], 'Point'], layout: label(13, { 'text-offset': [0, .8], 'text-max-width': 9, 'symbol-sort-key': ['match', ['get', '_k'], 'out', 0, 'plant', 1, 'intake', 1, 'plan', 3, 2] }), paint: halo }]
  ];
}

export const POWER = { coal: '#33363b', gas: '#e07b00', hydro: '#2f8fd0', pump: '#0a3f8f', wind: '#0f8a6d', solar: '#f2c230', other: '#8a5a3a' };
export const POWER_SUB = { ehv: '#b3124f', psub: '#7a4b9a', dsub: '#5f7480' };
export const POWER_LINE = { l345: { c: '#b3124f', w: 3.5 }, l161: { c: '#7a4b9a', w: 2.2 }, l69: { c: '#5f7480', w: 1.6 }, lx: { c: '#9a9a9a', w: 1.4 } };
export const POWER_BLD = { coal: '#c98f5f', gas: '#e07b00', stack: '#b3261e', shed: '#b9bec4', yard: 'rgba(30,30,32,.55)', tank: '#58b7c9', aux: '#8fa3ad', ehv: 'rgba(179,18,79,.4)' };
export const POWER_X = 3; // metres of column per MW
function power(map, e, src, is3d, d) {
  const line = { 'line-cap': 'butt', 'line-join': 'round' }, is = (...k) => ['in', ['get', '_k'], ['literal', k]];
  if (e.style === 'power-buildings') return [
    ['a-line', { id: src + '/w', type: 'fill', source: src, filter: is('yard', 'ehv'), paint: { 'fill-color': byKey(POWER_BLD) } }],
    is3d ? ['a-3d', { id: src + '/a', type: 'fill-extrusion', source: src, filter: ['has', '_h'], paint: { 'fill-extrusion-color': byKey(POWER_BLD), 'fill-extrusion-height': ['get', '_h'], 'fill-extrusion-opacity': .92 } }]
      : ['a-line', { id: src + '/a', type: 'fill', source: src, filter: ['has', '_h'], paint: { 'fill-color': byKey(POWER_BLD), 'fill-outline-color': '#14272e' } }],
    ['a-line', { id: src + '/s', type: 'line', source: src, metadata: { quiet: true }, filter: is('site'), layout: line, paint: { 'line-color': '#f2c230', 'line-width': 3, 'line-dasharray': [3, 1.5] } }],
    ['a-top', { id: src + '/l', type: 'symbol', source: src, minzoom: 14.2, filter: is('coal', 'gas', 'shed', 'yard'), layout: label(12, { 'text-offset': [0, 0], 'text-anchor': 'center', 'text-max-width': 8 }), paint: halo }]
  ];
  const plant = is(...Object.keys(POWER)), subs = is('ehv', 'psub'), small = is('dsub'), out = Object.entries(POWER_LINE).reverse().flatMap(([k, s]) => [
    ['a-line', { id: `${src}/${k}-c`, type: 'line', source: src, metadata: { quiet: true }, filter: is(k), layout: line, paint: { 'line-color': '#fff', 'line-width': s.w + 2, 'line-opacity': .7 } }],
    ['a-line', { id: `${src}/${k}`, type: 'line', source: src, filter: ['all', is(k), ['!', ['has', '_c']]], layout: line, paint: { 'line-color': s.c, 'line-width': s.w } }],
    ['a-line', { id: `${src}/${k}-u`, type: 'line', source: src, filter: ['all', is(k), ['has', '_c']], layout: line, paint: { 'line-color': s.c, 'line-width': s.w + .8, 'line-dasharray': [2, 1.2] } }]]);
  if (is3d) {
    if (!map.getSource(src + '3')) map.addSource(src + '3', { type: 'geojson', data: { type: 'FeatureCollection', features: d.features.filter(f => f.properties['裝置容量_MW']).map(f => ({ ...f, geometry: { type: 'Polygon', coordinates: ring(f.geometry.coordinates, 700, 16) } })) } });
    // Columns are for the regional view; close up they would hide the plant itself.
    out.push(['a-3d', { id: src + '/b', type: 'fill-extrusion', source: src + '3', maxzoom: 12.2, paint: { 'fill-extrusion-color': byKey(POWER), 'fill-extrusion-height': ['*', ['get', '_mw'], POWER_X], 'fill-extrusion-opacity': .88 } }]);
  }
  const square = (id, filter, size, extra) => ['a-top', { id: src + id, type: 'symbol', source: src, filter, ...extra, layout: label(12, { 'icon-image': ['concat', 'sub-', ['get', '_k']], 'icon-size': size, 'icon-allow-overlap': true, 'text-offset': [0, .9], 'text-max-width': 8 }), paint: halo }];
  out.push(square('/d', small, ['interpolate', ['linear'], ['zoom'], 10.5, .18, 14, .36], { minzoom: 10 }), square('/e', subs, ['interpolate', ['linear'], ['zoom'], 8, .26, 13, .5], {}),
    ['a-top', { id: src + '/a', type: 'circle', source: src, filter: plant, paint: { 'circle-color': byKey(POWER), 'circle-radius': ['interpolate', ['linear'], ['sqrt', ['get', '_mw']], 1, 6, 77, 17], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } }],
    ['a-top', { id: src + '/l', type: 'symbol', source: src, filter: plant, layout: label(13, { 'symbol-sort-key': ['-', 0, ['get', '_mw']], 'text-max-width': 9, 'text-offset': [0, 1], 'text-field': ['concat', ['get', 'name'], ['case', ['has', '裝置容量_MW'], ['concat', '\n', ['to-string', ['get', '裝置容量_MW']], ' MW'], '']] }), paint: halo }]);
  return out;
}

// Returns layer specs for a themed vector layer. `is3d` picks flat or extruded marks.
export async function addLocal(map, e, st) {
  const is3d = st.mode === '3d', src = e.id, d = await loadData(e), have = map.getSource(src);
  if (e.style === 'flood') {
    const g = floodCells(d, st.flood);
    have ? have.setData(g) : map.addSource(src, { type: 'geojson', data: g, attribution: esc(value(e.org)) });
    const color = ['match', ['get', 'c'], ...FLOOD.flatMap((f, i) => [i + 1, f[2]]), '#888'];
    return is3d
      ? [['a-3d', { id: src + '/a', type: 'fill-extrusion', source: src, paint: { 'fill-extrusion-color': color, 'fill-extrusion-height': ['*', ['get', 'h'], FLOOD_X], 'fill-extrusion-opacity': .88 } }]]
      : [['a-line', { id: src + '/a', type: 'fill', source: src, paint: { 'fill-color': color, 'fill-opacity': .8, 'fill-antialias': false } }]];
  }
  if (!have) map.addSource(src, { type: 'geojson', data: d, attribution: esc(value(e.org)) });
  if (e.style.startsWith('ctsp')) return ctsp(e, src, is3d);
  if (e.style.startsWith('power')) return power(map, e, src, is3d, d);
  if (e.style === 'wells') {
    const out = [];
    if (is3d) {
      if (!map.getSource(src + '3')) map.addSource(src + '3', { type: 'geojson', data: { type: 'FeatureCollection', features: d.features.filter(f => f.properties.depth).map(f => ({ ...f, geometry: { type: 'Polygon', coordinates: ring(f.geometry.coordinates, 75, 10) } })) } });
      out.push(['a-3d', { id: src + '/a', type: 'fill-extrusion', source: src + '3', paint: { 'fill-extrusion-color': wellColor, 'fill-extrusion-height': ['*', ['get', 'depth'], WELL_X], 'fill-extrusion-opacity': .9 } }]);
    } else out.push(['a-top', { id: src + '/a', type: 'circle', source: src, paint: { 'circle-color': wellColor, 'circle-radius': ['interpolate', ['linear'], ['sqrt', ['coalesce', ['get', 'depth'], 4]], 2, 4, 17, 13], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2, 'circle-opacity': .92 } }]);
    out.push(['a-top', { id: src + '/l', type: 'symbol', source: src, minzoom: 13, layout: label(12, { 'text-field': ['concat', ['get', 'name'], ['case', ['has', 'depth'], ['concat', '  ', ['to-string', ['get', 'depth']], ' m'], '']] }), paint: halo }]);
    return out;
  }
  if (e.style === 'route-rivers') return [
    ['a-line', { id: src + '/c', type: 'line', source: src, metadata: { quiet: true }, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 5.5, 'line-opacity': .75 } }],
    ['a-line', { id: src + '/a', type: 'line', source: src, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': byKey(ROUTE_RIVER), 'line-width': 3 } }],
    ['a-top', { id: src + '/l', type: 'symbol', source: src, layout: label(13, { 'symbol-placement': 'line', 'text-anchor': 'center', 'text-offset': [0, .9], 'symbol-spacing': 400 }), paint: halo }]
  ];
  if (e.style === 'route') return [
    ['a-walk', { id: src + '/a', type: 'circle', source: src, paint: { 'circle-color': ROUTE_STOP, 'circle-radius': ['step', ['zoom'], 8, 10, 16], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } }],
    ['a-walk', { id: src + '/n', type: 'symbol', source: src, minzoom: 10, layout: { 'text-field': ['get', '_tag'], 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#fff' } }],
    ['a-walk', { id: src + '/l', type: 'symbol', source: src, layout: label(14, { 'text-offset': [0, 1.2], 'text-max-width': 9 }), paint: { ...halo, 'text-halo-width': 2 } }]
  ];
  if (e.style === 'walk') {
    // The line only links stops in order, so it is dashed and takes no taps.
    if (!map.getSource(src + '3')) map.addSource(src + '3', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: d.features.map(f => f.geometry.coordinates) } } });
    return [
      ['a-line', { id: src + '/c', type: 'line', source: src + '3', metadata: { quiet: true }, paint: { 'line-color': '#fff', 'line-width': 6, 'line-opacity': .8 } }],
      ['a-line', { id: src + '/d', type: 'line', source: src + '3', metadata: { quiet: true }, paint: { 'line-color': '#14272e', 'line-width': 3, 'line-dasharray': [2, 1.5] } }],
      ['a-walk', { id: src + '/a', type: 'circle', source: src, paint: { 'circle-color': '#14272e', 'circle-radius': ['step', ['zoom'], 7, 10, 15], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } }],
      ['a-walk', { id: src + '/n', type: 'symbol', source: src, minzoom: 10, layout: { 'text-field': ['to-string', ['get', '_n']], 'text-font': ['Noto Sans Regular'], 'text-size': 16, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#fff' } }],
      ['a-walk', { id: src + '/l', type: 'symbol', source: src, minzoom: 10, layout: label(15, { 'text-offset': [0, 1.2], 'text-allow-overlap': true }), paint: { ...halo, 'text-halo-width': 2 } }]
    ];
  }
  if (e.style === 'settlements') {
    return [['a-top', { id: src + '/a', type: 'symbol', source: src, filter: ['<=', ['get', '_era'], st.era], layout: label(13, { 'icon-image': ['concat', 'set-', ['get', 'kind']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, .3, 14, .45], 'icon-allow-overlap': true, 'text-offset': [0, .8] }), paint: halo }]];
  }
  if (e.style === 'springs' || e.style === 'stations') {
    const icon = e.style === 'springs' ? 'drop' : 'gauge';
    return [['a-top', { id: src + '/a', type: 'symbol', source: src, layout: label(13, { 'symbol-sort-key': ['-', 0, ['coalesce', ['get', '_top'], 0]], 'icon-image': icon, 'icon-size': .5, 'icon-anchor': icon === 'drop' ? 'bottom' : 'center', 'icon-allow-overlap': true, 'text-offset': [0, icon === 'drop' ? .2 : .9] }), paint: halo }]];
  }
  const color = e.color || '#0b6fa4';
  const out = [
    ['a-line', { id: src + '/c', type: 'line', source: src, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': (e.width || 3) + 2, 'line-opacity': .65 } }],
    ['a-line', { id: src + '/a', type: 'line', source: src, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': e.width || 3 } }]
  ];
  if (e.custom) out.push(
    ['a-line', { id: src + '/f', type: 'fill', source: src, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': color, 'fill-opacity': .25 } }],
    ['a-top', { id: src + '/p', type: 'circle', source: src, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': color, 'circle-radius': 6, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } }]);
  return out;
}

export function addIcons(map) {
  const mk = (id, draw) => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'); draw(x); map.addImage(id, x.getImageData(0, 0, 64, 64));
  };
  mk('drop', x => { x.beginPath(); x.moveTo(32, 4); x.bezierCurveTo(36, 18, 52, 26, 52, 41); x.arc(32, 41, 20, 0, Math.PI); x.bezierCurveTo(12, 26, 28, 18, 32, 4); x.closePath(); x.fillStyle = '#b23a26'; x.strokeStyle = '#fff'; x.lineWidth = 6; x.stroke(); x.fill(); });
  for (const [k, s] of Object.entries(SETTLE)) mk('set-' + k, x => { const p = new Path2D(s.d); x.scale(1.75, 1.75); x.translate(2.3, 2.3); x.lineJoin = 'round'; x.strokeStyle = '#fff'; x.lineWidth = 4; x.stroke(p); x.fillStyle = s.c; x.fill(p); });
  for (const [k, c] of Object.entries(POWER_SUB)) mk('sub-' + k, x => { x.fillStyle = '#fff'; x.fillRect(6, 6, 52, 52); x.fillStyle = c; x.fillRect(12, 12, 40, 40); });
  mk('gauge', x => { x.fillStyle = '#fff'; x.fillRect(12, 12, 40, 40); x.fillStyle = '#14272e'; x.fillRect(17, 17, 30, 30); x.fillStyle = '#fff'; for (const y of [23, 31, 39]) x.fillRect(22, y, 12, 3); });
}

// Accept a pasted URL and describe it as a catalogue entry.
export function parseCustom(url, name) {
  const u = new URL(url.trim());
  if (u.protocol !== 'https:') throw new Error(t('custom.https'));
  const raw = decodeURI(u.href), e = { id: 'x:' + Date.now().toString(36), t: name || u.hostname, org: u.hostname, g: 'custom' };
  if (/\{z\}/.test(raw)) return { ...e, k: 'xyz', u: raw, mz: 19 };
  if (/\/MapServer\/?$/i.test(u.pathname)) return { ...e, k: 'arcgis', u: u.origin + u.pathname.replace(/\/$/, '') };
  if (/\.(geo)?json$/i.test(u.pathname) || /f=geojson/i.test(u.search)) return { ...e, k: 'local', style: 'line', custom: true, color: '#6a4ce2', file: u.href };
  const q = Object.fromEntries([...u.searchParams].map(([k, v]) => [k.toUpperCase(), v]));
  if (q.LAYERS) return { ...e, k: 'xyz', mz: 20, ts: 512, u: `${u.origin}${u.pathname}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=${encodeURIComponent(q.LAYERS)}&STYLES=${encodeURIComponent(q.STYLES || '')}&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=512&HEIGHT=512&FORMAT=image/png&TRANSPARENT=true` };
  throw new Error(t('custom.unknown'));
}

// OpenStreetMap base map for walkers: English names first, footpaths drawn to stand out.
// Vector tiles from OpenFreeMap (OpenMapTiles schema). Footpaths are in the tiles from zoom 13.
export const OSM_URL = 'https://tiles.openfreemap.org/planet';
export const PATHS = { path: { c: '#c2185b', dash: [2.2, 1] }, steps: { c: '#c2185b', dash: [.5, .5] }, track: { c: '#8a5a12', dash: [4, 1.2] } };

// Local trails that have only a Chinese name in OpenStreetMap.
const TRAILS = { 主步道: 'Main Trail', A步道: 'Trail A', B步道: 'Trail B', C步道: 'Trail C', 古井天梯: 'Old Well Stairs' };
const zh = ['coalesce', ['get', 'name:nonlatin'], ['get', 'name'], ''];
const en = ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name:latin'], ['get', 'name'], ''];
const enTrail = ['match', ['get', 'name'], ...Object.entries(TRAILS).flat(), en];
const both = e => ['case', ['==', e, ['get', 'name']], ['get', 'name'], ['format', e, {}, '\n', {}, zh, { 'font-scale': .78 }]];
const w = (...s) => ['interpolate', ['exponential', 1.5], ['zoom'], ...s];
const is = (k, ...v) => ['in', ['get', k], ['literal', v]];
const REG = ['Noto Sans Regular'], BOLD = ['Noto Sans Bold'];

export function osmLayers() {
  const L = [], add = (id, type, layer, o) => L.push({ id: 'base/' + id, type, source: 'base', 'source-layer': layer, ...o });
  const line = { 'line-cap': 'round', 'line-join': 'round' }, road = ['==', ['geometry-type'], 'LineString'];
  L.push({ id: 'base/bg', type: 'background', paint: { 'background-color': '#f6f4ee' } });
  add('cover', 'fill', 'landcover', { paint: { 'fill-color': ['match', ['get', 'class'], 'wood', '#cfe3c4', 'grass', '#e0edd3', 'farmland', '#f1eeda', 'sand', '#f3e8c8', 'wetland', '#d5e8e2', '#eef0e4'], 'fill-antialias': false } });
  add('use', 'fill', 'landuse', { filter: is('class', 'residential', 'industrial', 'commercial', 'retail', 'cemetery', 'military', 'school', 'university', 'college', 'hospital'), paint: { 'fill-color': ['match', ['get', 'class'], 'cemetery', '#d3dfca', 'military', '#eadfd8', ['school', 'university', 'college', 'hospital'], '#f2ead2', '#ebe8e1'], 'fill-opacity': .8 } });
  add('water', 'fill', 'water', { paint: { 'fill-color': '#a9d3e6' } });
  add('stream', 'line', 'waterway', { layout: line, paint: { 'line-color': '#4f9fc4', 'line-width': w(11, .8, 16, 3) } });
  add('bldg', 'fill', 'building', { minzoom: 14, paint: { 'fill-color': '#ddd7cc', 'fill-outline-color': '#c9c1b3' } });
  const classes = [['service', 'minor', 'service', 13, '#ffffff', [13, .8, 18, 11]], ['main', 'secondary', 'tertiary', 8, '#fff3c4', [9, .8, 13, 3.4, 18, 20]], ['major', 'primary', 'trunk', 7, '#fbdc8c', [7, .8, 13, 4.4, 18, 24]], ['motorway', 'motorway', 'motorway', 5, '#f2b36b', [6, 1, 13, 5, 18, 26]]];
  for (const [id, a, b, min, , s] of classes) add(id + '-edge', 'line', 'transportation', { minzoom: min, filter: ['all', road, is('class', a, b)], layout: line, paint: { 'line-color': '#b9b1a2', 'line-width': w(...s.map((v, i) => i % 2 ? v + 1.4 : v)) } });
  for (const [id, a, b, min, c, s] of classes) add(id, 'line', 'transportation', { minzoom: min, filter: ['all', road, is('class', a, b)], layout: line, paint: { 'line-color': c, 'line-width': w(...s) } });
  add('rail', 'line', 'transportation', { filter: ['all', road, is('class', 'rail', 'transit')], paint: { 'line-color': '#6e6e78', 'line-width': w(10, .8, 16, 2.6), 'line-dasharray': [5, 2] } });
  const kind = { path: ['all', road, ['==', ['get', 'class'], 'path'], ['!', is('subclass', 'steps', 'platform')]], steps: ['all', road, ['==', ['get', 'subclass'], 'steps']], track: ['all', road, ['==', ['get', 'class'], 'track']] };
  for (const [k, f] of Object.entries(kind)) add(k + '-edge', 'line', 'transportation', { minzoom: 12, filter: f, layout: line, paint: { 'line-color': '#fff', 'line-width': w(13, 3.6, 16, 7, 18, 10) } });
  for (const [k, f] of Object.entries(kind)) add(k, 'line', 'transportation', { minzoom: 12, filter: f, layout: { 'line-join': 'round' }, paint: { 'line-color': PATHS[k].c, 'line-width': k === 'steps' ? w(13, 2.4, 16, 5.5, 18, 8) : w(13, 1.9, 16, 3.6, 18, 5), 'line-dasharray': PATHS[k].dash } });
  const halo = { 'text-halo-color': '#fff', 'text-halo-width': 1.7 };
  add('stream-name', 'symbol', 'waterway', { minzoom: 13, filter: ['has', 'name'], layout: { 'symbol-placement': 'line', 'text-field': en, 'text-font': ['Noto Sans Italic'], 'text-size': 12 }, paint: { ...halo, 'text-color': '#1c6f96' } });
  add('road-name', 'symbol', 'transportation_name', { minzoom: 12, filter: ['!', is('class', 'path', 'track')], layout: { 'symbol-placement': 'line', 'text-field': enTrail, 'text-font': REG, 'text-size': w(12, 10.5, 17, 14), 'symbol-spacing': 320 }, paint: { ...halo, 'text-color': '#4c4a45' } });
  add('poi-dot', 'circle', 'poi', { minzoom: 15, filter: ['all', ['has', 'name'], is('class', 'place_of_worship', 'park', 'attraction', 'railway', 'information', 'college', 'museum')], paint: { 'circle-radius': 3, 'circle-color': '#6b5b95', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.2 } });
  add('poi', 'symbol', 'poi', { minzoom: 15, filter: ['all', ['has', 'name'], is('class', 'place_of_worship', 'park', 'attraction', 'railway', 'information', 'college', 'museum')], layout: { 'text-field': both(en), 'text-font': REG, 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, .5], 'text-max-width': 9 }, paint: { ...halo, 'text-color': '#51447a' } });
  add('water-name', 'symbol', 'water_name', { minzoom: 13, layout: { 'text-field': both(en), 'text-font': ['Noto Sans Italic'], 'text-size': 12 }, paint: { ...halo, 'text-color': '#1c6f96' } });
  add('trail-name', 'symbol', 'transportation_name', { minzoom: 13, filter: is('class', 'path', 'track'), layout: { 'symbol-placement': 'line', 'text-field': enTrail, 'text-font': BOLD, 'text-size': w(13, 11.5, 17, 15), 'text-offset': [0, -1], 'symbol-spacing': 260 }, paint: { ...halo, 'text-halo-width': 2, 'text-color': '#9c1049' } });
  add('place', 'symbol', 'place', { filter: is('class', 'city', 'town', 'suburb', 'village', 'hamlet', 'neighbourhood', 'quarter'), layout: { 'text-field': both(en), 'text-font': BOLD, 'text-size': ['match', ['get', 'class'], 'city', 18, ['town', 'suburb'], 15.5, 12.5], 'text-max-width': 8, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 20] }, paint: { ...halo, 'text-color': '#2d3b40' } });
  return L;
}

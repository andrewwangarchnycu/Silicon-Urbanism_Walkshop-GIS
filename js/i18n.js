// Language loading. Each language is a folder i18n/<id>/ holding ui.json, layers.json,
// theme-<theme>.json and data-<theme>.json. A missing file or key falls through the
// language's `fallback` chain and finally to the Chinese source text.
const get = u => fetch(u).then(r => { if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); });
const read = () => { try { return localStorage.getItem('lang'); } catch { return null; } };

const index = await get('i18n/index.json');
export const languages = index.languages;
const byId = id => languages.find(l => l.id === id);

function detect() {
  const explicit = byId(new URLSearchParams(location.hash.slice(1)).get('lang')) || byId(read());
  if (explicit) return explicit;
  for (const n of navigator.languages || [navigator.language]) {
    const tag = n.toLowerCase(), hit = languages.find(l => l.match.some(m => tag === m.toLowerCase() || tag.startsWith(m.toLowerCase() + '-')));
    if (hit) return hit;
  }
  return languages.find(l => l.match.includes('*')) || byId(index.default);
}
export const lang = detect();

const chain = [];
for (let l = lang; l && !chain.includes(l); l = byId(l.fallback)) chain.push(l);
// The source language keeps its layer, theme and data text in the data files themselves.
const loadAll = name => Promise.all(chain.filter(l => name === 'ui' || l.id !== index.default).map(l => get(`i18n/${l.id}/${name}.json`).catch(e => { console.warn(e.message); return null; })));
const [ui, layers] = await Promise.all([loadAll('ui'), loadAll('layers')]);
const find = (sets, section, key) => { for (const s of sets) { const v = (section ? s?.[section] : s)?.[key]; if (v != null) return v; } };

export function t(key, vars = {}) {
  const s = find(ui, 'text', key);
  if (s == null) { console.warn('i18n: missing', key); return key; }
  return s.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
}
export const field = k => find(ui, 'fields', k) ?? k.replace(/_$/, '');
// Short recurring data values (station status, agency, well type). Unknown values pass through.
export const value = v => find(ui, 'values', String(v).trim()) ?? v;
export const layerTitle = e => find(layers, null, e.id) ?? e.t;
export const themeName = e => find(ui, 'themes', e.id) ?? e.t;

let data = [];
export async function localizeTheme(theme) {
  const [over, d] = await Promise.all([loadAll('theme-' + theme.id), loadAll('data-' + theme.id)]); data = d;
  const pick = (section, key, src) => find(over, section, key) ?? src;
  theme.title = pick(null, 'title', theme.title); theme.subtitle = pick(null, 'subtitle', theme.subtitle);
  for (const l of theme.local) { l.src = l.t; l.t = pick('local', l.id, l.t); }
  for (const p of theme.profile.presets) p.t = pick('presets', p.id, p.t);
  for (const c of theme.cameras) c.t = pick('cameras', c.id, c.t);
  for (const s of theme.scenes) { const o = pick('scenes', s.id, {}); s.t = o.t ?? s.t; s.d = o.d ?? s.d; }
  for (const n of theme.notes || []) Object.assign(n, pick('notes', n.id, {}));
  if (theme.notesSource) Object.assign(theme.notesSource, pick(null, 'notesSource', {}));
  return theme;
}

const cache = {};
// Layer data with translated names and texts. The original name is kept: signs on site are in Chinese.
export function loadData(e) {
  return cache[e.file] ??= get(e.file).then(d => {
    for (const f of d.features || []) {
      const p = f.properties; if (!p) continue;
      const src = p.name, o = find(data, e.id, f.id) || {}, name = o.name ?? find(data, 'names', src);
      Object.assign(p, o);
      if (name && name !== src) { p.name = name; p.name_src = src; }
    }
    return d;
  }).catch(err => { delete cache[e.file]; throw err; });
}

export function applyStatic() {
  const h = document.documentElement; h.lang = lang.htmlLang; h.dir = lang.dir;
  document.title = t('app.title');
  document.querySelector('meta[name=description]').content = t('app.description');
  document.querySelector('meta[name=apple-mobile-web-app-title]').content = t('app.short');
  document.querySelector('link[rel=manifest]').href = `i18n/${lang.id}/manifest.webmanifest`;
  for (const e of document.querySelectorAll('[data-i18n]')) e.textContent = t(e.dataset.i18n);
  for (const e of document.querySelectorAll('[data-i18n-label]')) e.setAttribute('aria-label', t(e.dataset.i18nLabel));
  h.dataset.ready = '';
}

// Remembers the choice, or puts it in the URL where storage is blocked, then reloads into the same view.
export function switchTo(id) {
  const h = new URLSearchParams(location.hash.slice(1)); h.delete('lang');
  try { localStorage.setItem('lang', id); } catch { h.set('lang', id); }
  history.replaceState(null, '', '#' + h); location.reload();
}

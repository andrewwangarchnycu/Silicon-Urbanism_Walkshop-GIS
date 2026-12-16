"""Check every language in i18n/index.json. Errors fail; gaps that fall back are only reported.
usage: python tools/check_i18n.py"""
import json, os, re, sys
sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.join(os.path.dirname(__file__), '..')
def load(*p):
    f = os.path.join(ROOT, *p)
    return json.load(open(f, encoding='utf-8')) if os.path.exists(f) else None
idx = load('i18n', 'index.json'); src = idx['default']; base = load('i18n', src, 'ui.json')['text']
ids = {l['id'] for l in idx['languages']}; layers = {e['id'] for e in load('data', 'catalog.json')}; err = []; gap = []
js = ''.join(open(os.path.join(ROOT, 'js', f), encoding='utf-8').read() for f in os.listdir(os.path.join(ROOT, 'js'))) + open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
for k in set(re.findall(r"""\bt\('([\w.]+)'""", js)) | set(re.findall(r'data-i18n(?:-label)?="([\w.]+)"', js)):
    if not k.endswith('.') and k not in base: err.append(f'{src}: key used in code but missing: {k}')
def holes(s): return sorted(re.findall(r'\{\w+\}', s))
def compare(lang, name, want, got):
    for k in sorted(want - got): gap.append(f'{lang}/{name}: {k}')
    for k in sorted(got - want): err.append(f'{lang}/{name}: unknown key {k}')
for l in idx['languages']:
    i = l['id']
    if l['fallback'] and l['fallback'] not in ids: err.append(f'{i}: fallback {l["fallback"]} does not exist')
    if not load('i18n', i, 'manifest.webmanifest'): err.append(f'{i}: manifest.webmanifest missing')
    ui = load('i18n', i, 'ui.json')
    if not ui: err.append(f'{i}: ui.json missing'); continue
    compare(i, 'ui', set(base), set(ui['text']))
    for k, v in ui['text'].items():
        if k in base and holes(v) != holes(base[k]): err.append(f'{i}/ui {k}: placeholders {holes(v)} should be {holes(base[k])}')
    if i == src: continue
    compare(i, 'layers', layers, set(load('i18n', i, 'layers.json') or {}))
    for th in load('themes', 'index.json'):
        t = load('themes', th['id'] + '.json'); o = load('i18n', i, f'theme-{th["id"]}.json') or {}
        for sec, items in (('local', t['local']), ('presets', t['profile']['presets']), ('cameras', t['cameras']), ('scenes', t['scenes']), ('notes', t.get('notes', []))):
            compare(i, f'theme-{th["id"]}.{sec}', {x['id'] for x in items}, set(o.get(sec, {})))
        d = load('i18n', i, f'data-{th["id"]}.json') or {}
        for lay in t['local']:
            if lay['id'] in d: compare(i, f'data-{th["id"]}.{lay["id"]}', {str(f['id']) for f in load(*lay['file'].split('/'))['features'] if '_osm' not in f['properties']}, set(d[lay['id']]))
for g in gap: print('falls back:', g)
for e in err: print('ERROR', e)
print(f'{len(ids)} languages, {len(gap)} gaps, {len(err)} errors'); sys.exit(bool(err))

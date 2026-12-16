"""Write i18n/en/layers.json (layer id -> English title) from data/catalog.json.
Regular titles come from rules; the rest from the table below. Fails if any layer is left untranslated."""
import json, os, re, sys
sys.stdout.reconfigure(encoding='utf-8')
ROOT = os.path.join(os.path.dirname(__file__), '..')
cat = json.load(open(os.path.join(ROOT, 'data', 'catalog.json'), encoding='utf-8'))
US, JP, TW = 'US Army', 'Japanese-era', 'Taiwan'
K = {'5K': '1:5,000', '10K': '1:10,000', '20K': '1:20,000', '25K': '1:25,000', '50K': '1:50,000', '100K': '1:100,000', '150K': '1:150,000', '200K': '1:200,000', '250K': '1:250,000', '300K': '1:300,000', '400K': '1:400,000', '500K': '1:500,000'}
H = {
 '1956_Landuse': 'Land use and forest types of Taiwan', '1956_Landuse_250K_1': 'Land use and forest type classes, Taiwan Province', '1956_Landuse_250K_2': 'Timber volume and conservation classes, Taiwan Province',
 '1959_Landuse_windbreak_25K': 'Coastal and farmland windbreaks', '1974_Landuse_250K': 'Land use on slopeland',
 'AM25K_1944A': f'{US} topographic map, 1:25,000', 'AM25K_1944B': f'{US} aerial photo map, 1:25,000', 'AM50K_1944': f'{US} topographic map, 1:50,000', 'AMCityPlan_1945': f'{US} city maps of Taiwan', 'AMS250K_1944': f'{US} topographic map, 1:250,000',
 'Admin_1901a': f'{JP} divisions: prefectures (cho), 1900s', 'Admin_1901b': f'{JP} divisions: townships (bao and li), 1900s', 'Admin_1901c': f'{JP} divisions: villages, 1900s',
 'Admin_1930a': f'{JP} divisions: prefectures (shu and cho), 1930s', 'Admin_1930b': f'{JP} divisions: counties and cities, 1930s', 'Admin_1930c': f'{JP} divisions: towns and villages, 1930s',
 'JM100K_1905': f'{JP} map of Taiwan, 1:100,000', 'JM1M_1931': 'Public irrigation associations: irrigated and drained areas', 'JM200K_1897': f'{JP} provisional map, 1:200,000', 'JM200K_1897_new': f'{JP} provisional map, 1:200,000 (new scan)',
 'JM200K_1932': f'{JP} imperial map, 1:200,000', 'JM200K_1944': f'{JP} imperial map, 1:200,000 (later reprint)', 'JM20K_1904': 'Taiwan Baotu (Meiji edition), 1:20,000', 'JM20K_1904_triangulation': 'Triangulation points and benchmarks, early Japanese era',
 'JM20K_1921': 'Taiwan Baotu (Taisho edition), 1:20,000', 'JM25K_1921': f'{JP} topographic map, 1:25,000', 'JM25K_1942': f'{JP} topographic map, 1:25,000 (Showa revision)', 'JM25K_1944': f'{JP} topographic map, 1:25,000 (revised from aerial photos)',
 'JM300K_1924': f'{JP} general map, 1:300,000 (1st ed.)', 'JM300K_1934': f'{JP} general map, 1:300,000 (3rd ed.)', 'JM300K_1939': f'{JP} general map, 1:300,000 (5th ed.)', 'JM400K_1899': f'{JP} general map, 1:400,000', 'JM500K_1936': f'{JP} map of Taiwan, 1:500,000',
 'JM50K_1916': f'{JP} topographic map of Indigenous lands, 1:50,000', 'JM50K_1920': f'{JP} topographic map, 1:50,000 (Civil Engineering Bureau)', 'JM50K_1924': f'{JP} topographic map, 1:50,000 (Land Survey Department)', 'JM50K_1924_new': f'{JP} topographic map, 1:50,000 (Land Survey Department, new scan)',
 'JMGeo_1930s': f'{JP} geological map', 'JMWar_1895': 'Battle map of the Japanese invasion of Taiwan', 'Map_LSB1_Hualien': f'{JP} state forest land, Hualien', 'Map_LSB1_Taitung': f'{JP} state forest land, Taitung',
 'Sunriver_50K_N_2017': 'Geography and culture atlas, northern Taiwan', 'TM100K_1953': 'Transport map of Taiwan, 1:100,000', 'TM100K_1984': 'Transport map of Taiwan, 1:100,000', 'TM10K_1970': 'Topographic map of Taiwan, 1:10,000 (aerial survey)', 'TM10K_1974': 'Topographic map of Taiwan, 1:10,000 (military)',
 'TM150K_1953': 'Taiwan Sugar railway network, 1:150,000', 'TM1M_1980': 'Forest district boundaries', 'TM300K_1959': 'Map of Taiwan Province, 1:300,000', 'TM500K_1966': 'Map of Taiwan, 1:500,000', 'TM500K_1978': 'Numbered main highways, 1:500,000',
 'TM50K_1966': 'Water works, hydrological stations and datum points', 'TM50K_2000A': 'Satellite image map, 1:50,000 (1999 earthquake area)', 'TM50K_2000B': 'Satellite topographic map, 1:50,000 (1999 earthquake area)', 'TM5K_1962': 'Tidal flats of the west coast',
 'Taiwan_Corona_1966': 'Corona satellite imagery', 'Taiwan_Corona_1969': 'Corona satellite imagery', 'Yushan_50K_1933': 'Niitaka (Yushan) climbing map, 1:50,000', 'abm': 'Qianlong-era Indigenous boundary (Ka Chih-ming and Chen Chao-yung)',
 'Admin_1000615_1992': 'Wuri administrative map', 'Admin_1000615_2005': 'Wuri administrative map', 'Admin_1000615_2021': 'Wuri administrative map', 'Daan_River_2.5K': "Da'an River survey", 'Gonguan_airport_1956': 'Gongguan (Ching Chuan Kang) airfield area',
 'Taichung_10K_1948': 'Taichung city map', 'Taichung_10K_1959': 'Taichung urban plan', 'Taichung_16K_2006': 'Taichung administrative map', 'Taichung_1911': 'Taichung town survey', 'Taichung_1913': 'Taichung town survey', 'Taichung_1926': 'Taichung city improvement plan', 'Taichung_1928': 'Taichung city improvement plan', 'Taichung_1937': 'Taichung city map', 'Taichung_1970': 'Taichung topographic map',
 'Taichung_200K_1920': 'Taichung Prefecture', 'Taichung_20K_1895': 'Taichung area, 1:20,000', 'Taichung_20K_1917': 'Taichung, 1:20,000', 'Taichung_25K_1950': 'Taichung, 1:25,000', 'Taichung_25K_1972a': 'Xitun District', 'Taichung_25K_1972b': 'Beitun District', 'Taichung_25K_1972c': 'Central District', 'Taichung_25K_1972d': 'East District', 'Taichung_25K_1972e': 'South District', 'Taichung_25K_1972f': 'Taichung city map',
 'Taichung_2K_1899': 'Taichung town plan', 'Taichung_30K_1912': 'Taichung town plan', 'Taichung_4.8K_1960s': 'Dongshizi area, Taichung', 'Taichung_500K_1937': 'Irrigation associations of Taichung Prefecture', 'Taichung_5K_1900': 'Sketch map inside Taichung city walls', 'Taichung_5K_1970': 'Taichung topographic map, 1:5,000', 'Taichung_Gongaun_2.5K_1928': 'Gongguan area, Shalu', 'Taichung_Nantun_2003': 'Nantun District', 'Taichung_dajiariver_1916': 'Dajia River survey', 'Taipchung_25K_1982B': 'Taichung city map',
 'map_wra_00240': 'Houli New Canal area', 'map_wra_00501': 'Wu River near Dadu Bridge', 'map_wra_00502': 'Dali River, Wu River tributary'}
N = {'B5000': 'Base topographic map, 1:5,000', 'CITY': 'City and county boundaries', 'GeoSensitive2': 'Geologically sensitive areas (landslides)', 'GeoSensitive': 'Geologically sensitive areas', 'LUIMAP': 'Land use survey, all classes', 'ROAD': 'Road network', 'SHELTERS': 'Emergency shelters', 'SoilLiquefaction': 'Soil liquefaction potential (basic)', 'SoilLiquefaction2': 'Soil liquefaction potential (intermediate)', 'TOWN': 'Township and district boundaries', 'Village': 'Village boundaries', 'nURBAN1': 'Non-urban land use zones', 'nURBAN2': 'Non-urban land use types', 'LUIMAP01': 'Land use: agriculture', 'LUIMAP02': 'Land use: forest', 'LUIMAP04': 'Land use: water', 'LUIMAP05': 'Land use: buildings', 'LUIMAP82': 'Land use survey, 1993', 'LUIMAP95': 'Land use survey, 2006–2008', 'MOI_ASPECT': 'Slope aspect', 'MOI_HILLSHADE': 'Hillshade', 'MOI_SHADERMAP': 'Shaded relief', 'MOI_SLOPEP_LV7_2': 'Slope in 7 classes (2010–2015)', 'MOI_CONTOUR_2': 'Contours (2010–2015)', 'DDEM05': 'Lidar terrain change over 0.5 m, 2nd minus 1st survey', 'DDEM052': 'Lidar terrain change over 0.5 m, 3rd minus 2nd survey'}
W = {0: 'River level stations (active)', 1: 'River level stations (closed)', 2: 'River discharge stations (active)', 3: 'River discharge stations (closed)', 4: 'River sediment stations', 5: 'River cross-section markers', 6: 'Rain gauges (active)', 7: 'Rain gauges (closed)', 8: 'Tide stations', 9: 'Nearshore weather stations', 10: 'Data buoys', 11: 'River cross-section lines', 12: 'River network (lines)', 13: 'River network (areas)', 14: 'River basins', 15: 'River management branch areas', 16: 'Groundwater quality wells', 17: 'Groundwater observation wells (active)', 18: 'Groundwater observation wells (all years)', 19: 'Subsidence stations', 20: 'Levelling benchmarks', 21: 'Subsidence monitoring wells', 22: 'Drought relief wells', 23: 'Groundwater control areas (class 1)', 24: 'Groundwater control areas (class 2)', 25: 'Groundwater regions', 82: 'Saline groundwater areas', 83: 'Aquifer zones (layer 1)', 84: 'Aquifer zones (layer 2)', 85: 'Water agency offices', 86: 'Reservoirs and weirs', 87: 'Reservoir storage areas', 88: 'Drinking water source protection areas', 89: 'Drinking water source protection areas (inside)', 90: 'Drinking water source protection areas (outside)', 91: 'Water resources office areas', 92: 'Taipei water source special area', 93: 'Water regions (north, central, south, east)', 94: 'Reservoir catchments', 95: 'Reservoir catchments (inside)', 96: 'Reservoir catchments (outside)', 97: 'Sluice gates', 98: 'Pumping stations', 99: 'Levees and revetments', 100: 'River zone lines', 101: 'River zones', 102: 'Seawall zones', 103: 'National regional drain zones', 104: 'River map sheets', 105: 'Seawall map sheets', 106: 'Drainage map sheets', 117: 'Coastal protection zone', 118: 'Coastal buffer zone', 119: 'National regional drain lines', 120: 'Seawall lines', 147: 'River boundary points'}
CNT = {'雲林': 'Yunlin', '桃園': 'Taoyuan', '臺北': 'Taipei', '臺南': 'Tainan', '屏東': 'Pingtung', '苗栗': 'Miaoli', '高雄': 'Kaohsiung', '宜蘭': 'Yilan', '嘉義': 'Chiayi', '彰化': 'Changhua'}

def title(e):
    kind, i = e['id'].split(':', 1); s = e['t']
    if kind == 'h':
        if i in H: return H[i]
        if m := re.match(r'1979_Landuse_25K_(\w+)', i): return f'Land and irrigation, {m[1]}'
        if i.startswith('Taichung_aerialphoto'): return 'Aerial photo of Taichung'
        if m := re.match(r'TM(\d+K)_', i):
            ed = re.search(r'經建(\d)版', s); return f'Topographic map of Taiwan, {K[m[1]]}' + (f' (Economic Development ed. {ed[1]})' if ed else '')
        if i.startswith('Taichung_') and '街' in s: return 'Taichung street map'
    elif kind == 'n': return N.get(i)
    elif kind == 'i': return 'Irrigation and drainage canals'
    elif kind == 'w':
        if int(i) in W: return W[int(i)]
        if m := re.match(r'淹水潛勢 (\d+) 小時 (\d+) mm', s): return f'Flood potential, {m[2]} mm in {m[1]} hours'
        if m := re.match(r'(\d{4}) 年平均下陷', s): return f'Subsidence rate contours, {m[1]}'
        if m := re.match(r'(..)累積下陷', s): return f'Cumulative subsidence contours, {CNT[m[1]]}'
        if m := re.match(r'(\d{3}) 年(非?)汛期河川(裸露地|深槽水域)', s): return f'River {"bare ground" if m[3] == "裸露地" else "low-flow channel"}, {int(m[1]) + 1911} {"dry" if m[2] else "flood"} season'

out = {e['id']: title(e) for e in cat}
if missing := [(e['id'], e['t']) for e in cat if not out[e['id']]]: sys.exit(f'untranslated: {missing}')
json.dump(out, open(os.path.join(ROOT, 'i18n', 'en', 'layers.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(out), 'titles')

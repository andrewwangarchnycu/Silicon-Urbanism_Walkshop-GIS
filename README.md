# 矽城市走讀-大肚山台地與北鳳凰城

**Walking Silicon Urbanism: The Dadu Plateau and North Phoenix**

臺灣水資源 GIS 與百年歷史地圖。

*Water resource GIS layers and a century of historical maps of Taiwan. The site is available in Traditional Chinese and English.*

給 iPad 與 iPhone 用的網頁地圖（PWA）。第一個主題是臺中**大肚山**。

網址：https://andrewwangarchnycu.github.io/Silicon-Urbanism_Walkshop-GIS/

## 功能

- **2D／3D 切換**：歷史地圖與航照可鋪在地形上；淹水深度、井深以立體柱呈現。
- **年代軸**：1897–2001 共 13 個年代，可播放、調透明度、與今日航照左右對照。
- **圖層目錄**：310 個公開圖層，可搜尋，也可貼網址加入自己的圖層。
- **地形水文剖面**：選預設線或在地圖上點兩下，井與泉會投影到剖面。
- **點選查詢**：點地圖查井、泉、測站與水利署圖層的屬性。
- **中英雙語**：依裝置語言自動選擇，標題旁可切換，會保留目前畫面。網址加 `#lang=en` 可直接開英文版。
- **七日走讀導覽**：依天展開，每站有簡介、現場觀察、討論問題與延伸閱讀。直達連結：`#s=route`。內容在 `data/dadu-route.geojson`，英文在 `i18n/en/data-dadu.json`；河川線由 `tools/build_route_rivers.py` 產生（OpenStreetMap）。講座、餐食、住宿與人員資料不放上網。
- **走讀路線**：五個停車點、海拔、附近資料點與 Google 地圖導航。直達連結：網址加 `#s=walk`。行程內容在 `data/dadu-walk.geojson`，英文在 `i18n/en/data-dadu.json`。
- **清代聚落與取水**：66 個聚落依湧泉、坑谷出泉、井水、埤塘、河圳分類，可依拓墾年代逐步顯示。
- **文史筆記**：11 則與水有關的台地歷史，可從筆記飛到地點。
- **分享**：網址會記住目前的視角與圖層。

## 部署

純靜態網站，沒有建置步驟。在 GitHub 的 Settings → Pages，Source 選 *Deploy from a branch*，分支 `main`，資料夾 `/ (root)`。

本機預覽：`python -m http.server 8000`，開啟 http://localhost:8000

## 新增主題

1. 複製 `themes/dadu.json` 成 `themes/<id>.json`，改標題、視角、年代軸、情境與 `local` 圖層。
2. 在 `themes/index.json` 加一筆 `{ "id": "<id>", "t": "名稱" }`。有兩個以上主題時，左上角會出現切換選單。
3. `coverageFlag` 對應 `data/catalog.json` 中標記「此範圍有資料」的欄位。
4. 要離線可用，把新檔案加進 `sw.js` 的 `FILES`。

`local` 的 `style` 可用 `springs`、`wells`、`flood`、`stations`、`settlements`、`line`。`notes` 可放文史筆記（選用）。

## 新增語言

不用改主程式。以日文為例：

1. 複製 `i18n/en/` 成 `i18n/ja/`，翻譯裡面的檔案：

   | 檔案 | 內容 | 必要 |
   |---|---|---|
   | `ui.json` | 介面文字、欄位名、常見資料值 | 是 |
   | `manifest.webmanifest` | 加到主畫面時的名稱 | 是 |
   | `layers.json` | 310 個圖層名稱 | 否 |
   | `theme-<主題>.json` | 主題標題、情境、視角 | 否 |
   | `data-<主題>.json` | 湧泉、河川等名稱與說明 | 否 |

2. 在 `i18n/index.json` 加一筆：
   `{ "id": "ja", "name": "日本語", "short": "日", "htmlLang": "ja", "dir": "ltr", "match": ["ja"], "fallback": "en" }`
3. 執行 `python tools/check_i18n.py`，會列出缺漏與錯誤。
4. 要離線可用，把新檔案加進 `sw.js`。

沒翻到的文字會依 `fallback` 退回英文，再退回中文，所以可以分批翻譯。`{name}` 這類大括號要原樣保留。中文是原始語言，圖層與主題的中文直接寫在 `data/` 與 `themes/`。`bases` 可指定該語言使用的底圖。

新增主題時，也要為各語言加上 `theme-<id>.json`（可選 `data-<id>.json`）。

## 資料來源

| 單位 | 內容 | 方式 |
|---|---|---|
| 經濟部水利署 | 河川、地下水、淹水潛勢、排水、海岸等 | 即時連線；大肚山範圍另有 2026-12 快照 |
| 農業部農田水利署 | 灌排渠道系統圖 | 即時連線 |
| 內政部國土測繪中心 | 電子地圖、正射影像、土地利用、地形 | 即時連線 |
| 臺中市政府都市發展局 | 大肚台地湧泉水井水堀（28 處，另由工作坊補充「陳家水堀」） | 快照 |
| 田應平、陳瑩貞（2019），《台灣土地研究》22(2)，171–197，[doi](https://doi.org/10.6677/JTLR.201911_22(2).0003) | 66 個清代聚落的取水方式、拓墾年代、海拔與坡度；文史筆記 | 由論文表格與地圖整理，位置誤差約 100–300 公尺 |
| 中央研究院 GIS 專題中心 | 臺灣與臺中百年歷史地圖 | 即時連線 |
| OpenStreetMap／OpenFreeMap | 英文步道底圖、3D 建物 | 即時連線 |
| 中部科學園區管理局：[台中園區逕流廢水削減計畫（2005）](https://www.ctsp.gov.tw/files/093821e5-a05a-4606-aee2-909a8ba7588a.pdf)、[環境保護監督小組簡報（2016）](https://www.ctsp.gov.tw/files/64285e92-fd74-4c40-a691-0e5b39062f10.pdf) | 中科台中園區放流口、放流專管、污水管、滯洪池、水質監測點 | 由附圖推算位置，現況可能不同 |
| 臺中市政府：[中科擴建二期細部計畫書](https://www.ud.taichung.gov.tw/media/1112429/%E4%B8%AD%E7%A7%91%E6%93%B4%E4%BA%8C%E6%93%AC%E5%AE%9A%E7%B4%B0%E9%83%A8%E8%A8%88%E7%95%AB%E6%9B%B8.pdf)、[烏溪流域水污染源背景分析（111 年）](https://www.epb.taichung.gov.tw/media/897282/111-wb-sip-final-ch233-%E7%83%8F%E6%BA%AA.pdf) | 供水與再生水來源、規劃設施、放流量 | 整理 |
| OpenStreetMap | 台積電廠區、周邊建物、中科一帶水道（排除軍事用地） | 2026-12 快照，[ODbL](https://www.openstreetmap.org/copyright) |
| 臺中市政府水利局：[水湳水資源回收中心放流水回收再利用先期計畫書（2020）](https://www.wrs.taichung.gov.tw/media/681339/%E6%B0%B4%E6%B9%B3%E6%A1%88_%E5%85%88%E6%9C%9F%E8%A8%88%E7%95%AB%E6%9B%B8%E6%9A%A8%E5%BB%BA%E8%A8%AD%E5%8F%8A%E8%B2%A1%E5%8B%99%E8%A8%88%E7%95%AB_%E5%85%AC%E9%96%8B%E8%B3%87%E6%96%99.pdf) | 中科再生水管路線、加壓站、配水池 | 依文件所述道路繪製 |
| 台灣電力公司：[第六輸變電計畫](https://service.taipower.com.tw/data/opendata/apply/file/d023004/001.pdf)、[第七輸變電計畫](https://service.taipower.com.tw/data/opendata/apply/file/d023004/002.pdf) | 中科超高壓變電所與電源線說明 | 整理 |
| 台灣電力公司：[各機組發電量即時資訊](https://service.taipower.com.tw/data/opendata/apply/file/d006001/001.json) | 中部電廠裝置容量、機組狀態 | 2026-12-16 快照 |
| OpenStreetMap | 臺中、彰化、南投、苗栗的電廠、變電所、輸電線（排除軍事用地） | 2026-12 快照，[ODbL](https://www.openstreetmap.org/copyright)；地下電纜多半未收錄 |
| 內政部國土測繪中心正射影像（2024） | 台中發電廠燃氣新機組、9 與 10 號機、室內煤倉輪廓 | 依影像描繪 |
| AWS Terrain Tiles | 地形高程 | 即時連線 |

各圖資權利屬原單位，使用前請確認其授權條款。本站不能作為工程、防災或產權依據。

`tools/` 是產生 `data/` 的腳本。補充水堀改 `tools/springs_extra.json`，聚落改 `tools/settlements.tsv`，再執行 `python tools/build_settlements.py`。中科圖層先執行 `tools/build_ctsp.py`，再執行 `tools/build_ctsp_utilities.py`（引水管線、電力設施）。電力圖層由 `tools/build_power.py` 產生。地圖引擎為 MapLibre GL JS（BSD-3-Clause）。

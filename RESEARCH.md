# Phase 0 研究紀錄

## Taipei Rush 公開資料

[官方介紹](https://www.taipei-rush.app/about.html) 確認 aicodewithme 是作者、作品在網頁執行並支援手機。 [官方首頁](https://www.taipei-rush.app/) 明列 WebGL 啟動失敗訊息。 [TechNews 報導](https://technews.tw/2026/09/30/taipei-gta/) 提及 AI 輔助開發和作者公布的 Token 支出，對底層函式庫採推測語氣。公開一手資料未提供可驗證的城市生成、建物資料源、分區或碰撞架構。本專案使用獨立寫成的程式、規則、介面和資產。

## 技術對照

| 方案 | 適用點 | 決定 |
| --- | --- | --- |
| [Three.js WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html) + [InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) | 控制網格、相機、光線、LOD、批次、重複物件與互動。 | 採用 WebGL 2、無伺服器狀態。幾何生成與資料載入分離。 |
| [OSM2World](https://osm2world.org/) | 開源 OSM 至 3D，能輸出 glTF，且讀取更多地物標籤。 | 保留作後續圖資對照。Phase 0 直接從小型 tile 資料生成，易於測試同一管線的近遠 LOD 與碰撞。 |
| [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/examples/display-a-globe-with-a-fill-extrusion-layer/) | Map 視角、向量底圖與多邊形拉伸。 | Phase 0 優先支援街面級相機和自訂街景實例。 |
| [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) | GitHub Free 的公開儲存庫可發布靜態網頁，與建置及測試流程共用。 | 採 GitHub Pages 靜態部署。Render 等比較方案有工作區用量與超額費用管理考量。 |

## 地理處理決策

- [OSM Export](https://www.openstreetmap.org/export) 支援小範圍 XML。擴到全市改用 [Geofabrik 臺灣快照](https://download.geofabrik.de/asia/taiwan/)。Phase 0 採實際下載的 OSM 0.6 bbox XML。
- 使用局部等距圓柱近似，正 x 向東、正 z 向南，單位公尺。適合這次小範圍的相機與碰撞。道路切到 bbox 內，最長約 30 公尺一段；跨區建物保留完整輪廓。建物用屋頂三角化及外牆拉伸，牆面裝飾、樹冠與路燈使用固定規則。
- 基本高度優先讀 `height`，其次 `building:levels × 3.15 m`，缺值時用 OSM ID 決定預設。實際高度與推估的筆數公開記錄。
- 126 公尺方格配合 Chebyshev 半徑 2 或 3。渲染採分區頂點批次及近遠幾何；碰撞使用完整足跡、洞與 20 公尺空間索引。依 1.5 秒移動視窗幀率、滯後門檻調畫質。
- [OSM 授權](https://www.openstreetmap.org/copyright) 與 [OSMF 署名指引](https://osmfoundation.org/wiki/Attribution_Guidelines)。Demo 顯示固定署名，衍生資料庫可直接從公開儲存庫下載。

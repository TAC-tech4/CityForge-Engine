# CityForge Engine · Phase 0

[開啟臺北西門町 3D Demo](https://tac-tech4.github.io/CityForge-Engine/) · [測試與發布紀錄](https://github.com/TAC-tech4/CityForge-Engine/actions)

以 OpenStreetMap 的建物輪廓、道路中心線和樹點資料生成約 1.00 km² 的步行場景。手機使用左側搖桿和右側拖曳。桌面使用 WASD 或方向鍵和滑鼠拖曳。可切換西門町、西門紅樓與北門一帶等三個起點。

## 雲端開發

```sh
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

Node 24、支援 WebGL 2 的瀏覽器。已配置 Chromium 時可用 `BROWSER_PATH` 指定執行檔。用 `DEMO_URL` 指向已發布的網址可跑同一組瀏覽器測試。加入 `?diagnostics` 可在場景 canvas 檢查分區數、三角面、位置、FPS 與畫質設定。

`public/city` 是可發布的地理資料快照。重建或換區域時使用 Python 3：

```sh
python3 scripts/import_osm.py --download
python3 scripts/import_osm.py --bbox WEST,SOUTH,EAST,NORTH --input data/area.osm --output public/city --download
```

預設下載西門町框範圍，`--download` 可省略以使用已下載的 XML。地圖更新會改變結果，發布建置使用儲存庫內的固定圖資。原始擷取範圍、輸入 SHA-256 與資料筆數記錄在 `public/city/manifest.json`。

## 文件

- [AGENTS.md](AGENTS.md) 後續 Work 任務與驗收規則
- [PROGRESS.md](PROGRESS.md) 已完成項目、驗證與限制
- [ROADMAP.md](ROADMAP.md) 下一階段順序與驗收條件
- [RESEARCH.md](RESEARCH.md) 來源與技術選擇

地理資料 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，衍生資料庫以 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。詳見 [DATA.md](public/city/DATA.md)。

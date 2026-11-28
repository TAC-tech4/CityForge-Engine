# CityForge Engine 工作規則

- 嚴格開發，預算 NT$0，Owner 目前使用 iPhone。開發、測試與發布在雲端完成。操作限 `TAC-tech4/CityForge-Engine`。
- 開始時讀本檔、PROGRESS.md、ROADMAP.md、RESEARCH.md，並查 main HEAD、Pages 和 Actions 的實際狀態。
- 保留 OpenStreetMap 署名、ODbL 連結、輸入來源與真實資料標記。新增地理資料或資產時，先核對再記錄授權。以可重現的規則清楚標示街景推估。
- `scripts/import_osm.py` 處理來源。 `public/city` 是可直接部署的固定資料，會隨建置打包。新版 schema 必須增加 manifest 版本。
- `src/geometry.js` 生成場景，`src/spatial.js` 負責碰撞與分區計算，`src/stream.js` 控制載入和回收，`src/input.js` 處理所有輸入。
- 每次交付執行 `npm test`、`npm run build`、`npm run test:browser`。發布後再用 `DEMO_URL` 跑瀏覽器驗收。標明測試設備或模擬器及缺口。
- 額度或權限中斷時，先保存程式與地圖到本儲存庫，更新 PROGRESS.md，寫清楚失敗輸出與接續命令。

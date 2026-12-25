# 隔日沖工作台

手機 PWA：每天 13:20 定案今天進場或空手（大盤下跌日才進場，一天最多 1 檔），附目標價、交易日誌與回測。獨立於記帳 App，localStorage 鍵與快取都用 `overnight` 前綴。

- `rules.json`：2026-12-25 登記的規則 B（A 版每天選 2 檔，已停用）。改規則要換 id，紙上成績才不會混在一起。
- `collector/collect.py eod`：收盤後補官方日線，產生隔天底稿、除外名單與紙上成績 → `overnight-data` 分支
- `collector/collect.py live`：13:05–13:26 讀證交所盤中報價，13:20 定案 → `overnight-live` 分支（單一提交，覆蓋）
- App 從 `overnight-live` 分支讀 `live.json`、`track.json`
- 排程：`.github/workflows/overnight-eod.yml`、`overnight-live.yml`
- `holidays.json`：證交所開休市日期，每年 12 月要更新
- 測試：`node overnight/tests/core.test.mjs`、`python3 overnight/tests/collect_test.py`

回測只能說明過去，不是投資建議。

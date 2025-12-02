總結流程圖
（1）檢查 DB 是否已經有這個 file_name
    ↓
（2）沒有才處理 html → 轉 json → 準備寫入
    ↓
（3）對每個 json item，再查 DB 複合主鍵（Partnumber, file_name）是否存在 → 存在就跳過，不存在才 insert
    ↓
（4）寫入 DB


重點結論：
只要同一個 file_name 已經在 DB 裡，就會整份檔案直接跳過，不會重複處理。

即使 file_name 沒有重複，如果同一檔案內有多個不同料號，還是會一個一個用（Partnumber, file_name）為主鍵檢查，不重複寫入。


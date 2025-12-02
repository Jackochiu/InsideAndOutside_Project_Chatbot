# MOSFET Web Service 部署說明

## 專案結構
```
project/
├── app.py                 # Flask 後端 API
├── templates/
│   └── index.html        # HTML 模板
├── static/
│   ├── app.js           # JavaScript 前端邏輯 (將 Part 1-7 合併)
│   └── WTF.png         # Logo 圖片
└── requirements.txt     # Python 依賴項目
```

## 安裝步驟

### 1. 準備環境
```bash
# 創建虛擬環境
python -m venv mosfet_web
cd mosfet_web
source bin/activate  # Linux/Mac
# 或
Scripts\activate.bat  # Windows
```

### 2. 安裝依賴項目
建立 `requirements.txt` 檔案：
```
Flask==2.3.3
Flask-CORS==4.0.0
pyodbc==4.0.39
pandas==2.0.3
```

安裝依賴：
```bash
pip install -r requirements.txt
```

### 3. 設定資料庫
- 確保 SQL Server 正在運行
- 修改 `app.py` 中的資料庫連接參數：
  - SQL_SERVER
  - SQL_DATABASE
  - SQL_USERNAME
  - SQL_PASSWORD

### 4. 合併 JavaScript 檔案
將 Part 1-7 的 JavaScript 程式碼合併到 `static/app.js`：
1. 複製 Part 1 的程式碼
2. 接著複製 Part 2-7 的程式碼（不包含重複的 class 定義）
3. 移除每個 Part 開頭的註解行

### 5. 創建資料夾和檔案
```bash
mkdir templates static
# 將 HTML 檔案放入 templates/
# 將 JavaScript 檔案放入 static/
# 將 WTF.png 放入 static/
```

### 6. 運行應用程式
```bash
python app.py
```

應用程式將在 http://localhost:5000 上運行

## 配置注意事項

### 資料庫連接
- 確保 SQL Server 允許外部連接
- 如果需要，調整防火牆設置
- 驗證 ODBC Driver 版本是否正確

### 網路訪問
- 如果需要其他電腦訪問，修改 `app.py` 中的：
  ```python
  app.run(debug=False, host='0.0.0.0', port=5000)
  ```
- 確保防火牆允許 5000 端口的流量

### 生產環境部署
對於生產環境，建議：
1. 使用 WSGI 服務器（如 Gunicorn）：
   ```bash
   pip install gunicorn
   gunicorn -w 4 -b 0.0.0.0:5000 app:app
   ```

2. 使用 Nginx 作為反向代理
3. 設置 SSL 憑證
4. 使用環境變數儲存敏感信息（如資料庫密碼）

## 故障排除

### 常見問題
1. **資料庫連接失敗**
   - 檢查 SQL Server 是否運行
   - 驗證連接參數是否正確
   - 確認網路連通性

2. **靜態檔案無法載入**
   - 確保檔案路徑正確
   - 檢查 Flask 靜態檔案配置

3. **CORS 錯誤**
   - 確保 Flask-CORS 已正確安裝和配置

### 日誌檢查
- 啟用 Flask 調試模式查看詳細錯誤：
  ```python
  app.run(debug=True)
  ```
- 檢查瀏覽器開發者工具的控制台和網路標籤

## 自定義設置

### 修改介面
- 編輯 `templates/index.html` 改變頁面布局
- 修改 `static/app.js` 添加新功能
- 調整 CSS 樣式改變外觀

### 添加新功能
- 在 `app.py` 添加新的 API 端點
- 在前端添加相應的 JavaScript 功能
- 更新資料庫查詢以支援新的過濾條件

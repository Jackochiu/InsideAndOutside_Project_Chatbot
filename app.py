# 整合版本 app.py - 包含簡單查詢和進階查詢功能
from flask import Flask, request, jsonify, render_template
from flask_cors import CORS
import pyodbc
import time
from datetime import datetime
import logging
import sys
from queue import Queue
import threading

# ===== 新增：OpenAI 相關導入 =====
import os
import json
import requests
import re
# from dotenv import load_dotenv

# 載入環境變數
# load_dotenv()

# OpenAI 配置
OPENAI_API_KEY = ""
OPENAI_MODEL = 'gpt-5-mini'
OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions'

# 設置日誌
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler('mosfet_app.log', encoding='utf-8'),  # 檔案使用 UTF-8
        logging.StreamHandler(sys.stdout)  # 控制台輸出（避免使用 emoji）
    ]
)
logger = logging.getLogger(__name__)

app = Flask(__name__)
CORS(app)

class DatabaseConfig:
    SQL_SERVER = ".\SQLEXPRESS"
    SQL_DATABASE = "Cross_Sell_Test_20250527"
    SQL_USERNAME = "sa"
    SQL_PASSWORD = "1234"
    SQL_DRIVER = "ODBC Driver 18 for SQL Server"
    SQL_TABLE_NAME = "WT_MOSFET_20250527_DualMos"
    
    # 連接池設定
    POOL_SIZE = 5
    MAX_OVERFLOW = 10
    POOL_TIMEOUT = 30

class ConnectionPool:
    """簡單的資料庫連接池實現"""
    def __init__(self, connection_string, pool_size=5):
        self.connection_string = connection_string
        self.pool_size = pool_size
        self._pool = Queue(maxsize=pool_size)
        self._all_connections = []
        self._lock = threading.Lock()
        
        # 初始化連接池
        for _ in range(pool_size):
            conn = self._create_connection()
            if conn:
                self._pool.put(conn)
                self._all_connections.append(conn)
    
    def _create_connection(self):
        """創建新的資料庫連接"""
        try:
            conn = pyodbc.connect(self.connection_string)
            # 設置連接屬性
            conn.timeout = 30
            conn.autocommit = False
            return conn
        except Exception as e:
            logger.error(f"創建資料庫連接失敗: {e}")
            return None
    
    def get_connection(self, timeout=30):
        """從池中獲取連接"""
        try:
            # 嘗試從池中獲取連接
            conn = self._pool.get(timeout=timeout)
            
            # 檢查連接是否有效
            try:
                cursor = conn.cursor()
                cursor.execute("SELECT 1")
                cursor.close()
                return conn
            except:
                # 連接無效，創建新連接
                logger.warning("檢測到無效連接，創建新連接")
                conn = self._create_connection()
                return conn
                
        except Exception as e:
            logger.error(f"無法獲取資料庫連接: {e}")
            # 嘗試創建新連接
            return self._create_connection()
    
    def return_connection(self, conn):
        """將連接返回池中"""
        if conn:
            try:
                # 回滾任何未提交的事務
                conn.rollback()
                # 將連接放回池中
                self._pool.put(conn)
            except:
                # 如果連接有問題，嘗試關閉它
                try:
                    conn.close()
                except:
                    pass
    
    def close_all(self):
        """關閉所有連接"""
        with self._lock:
            for conn in self._all_connections:
                try:
                    conn.close()
                except:
                    pass
            self._all_connections.clear()

def normalize_part_number_robust(part_number):
    """
    多層剝除 OPN 尾碼，回傳候選列表與風險旗標
    
    Returns:
        dict: {
            "original": 原始輸入,
            "candidates": [候選料號列表，由近到遠],
            "removed_suffixes": [(移除的後綴, 原因), ...],
            "risk_flags": {"auto_grade": bool, "package_variant": bool, "protected": bool},
            "iterations": 迭代次數
        }
    """
    from typing import List, Dict, Any, Tuple
    
    # ==================== 規則定義 ====================
    
    # 廠商特殊規則（最優先處理）
    VENDOR_SPECIFIC = [
        r"XUMA[2-4]$",                                        # Infineon: XUMA2, XUMA3, XUMA4
    ]
    
    # 汽車級/等級標記（需要風險警告）
    AUTO_GRADE_SUFFIXES = [
        r"-?(?:HM3|HE3|NHM3)$",                              # Vishay 汽車級: HM3, HE3, NHM3
        r"-(?:AQ|A|Q)$",                                      # 汽車級/等級: -AQ, -Q, -A
    ]
    
    # 環保/鍍層/RoHS 標記
    ENV_SUFFIXES = [
        r"-T[1-7]-(?:GE3|BE3|E3)$",                          # 複合: -T1-E3, -T1-GE3, -T1-BE3
        r"-(?:GE3|BE3|E3|G4)$",                              # RoHS: -GE3, -BE3, -E3, -G4
        r"(?<![A-Z])G$",                                      # 無鉛 G (但前面不是大寫字母，避免誤殺)
    ]
    
    # 包裝/盤徑/捲帶代碼
    PACKING_SUFFIXES = [
        r"/[RT]\d+",                                          # 斜線型: /R1, /R2, /T7
        r"-(?:13|7B?|TA|TL|BK|CT|TAF|TRG?)$",                # 破折號型: -13, -7, -7B, -TR, -TRG
        r"(?<!\w)(?:R[12]|T\d+G?|RL)$",                      # 字母型: R1, R2, RL, T4, T7, T4G (前面不是字母數字)
        r"(?<!\w)TR$",                                        # 單獨 TR (前面不是字母數字)
        r",\d{3,4}$",                                         # 逗號型: ,115, ,135, ,1148
        r"-\d{3}$",                                           # 數字型: -117 (限制3碼避免誤殺 -40E)
        r"_R[12]$",                                           # 底線型: _R1, _R2
    ]
    
    # EX_LIKE：只處理數字+E+單字母 (避免誤殺)
    EX_LIKE_PATTERN = re.compile(r"(.*?\d+E)[HXZ]$", re.IGNORECASE)
    
    # 黑名單：這些尾碼受保護，不應移除（但仍會標記風險）
    PROTECTED_PATTERNS = [
        r"IRF\d+[NS]?[A-D]$",      # IRF540A, IRFN540B 的字母是型號升級，不是包裝
        r"AO\d+[AB]$",              # AO3400A 的 A 是型號版本，不是包裝
        r"2N\d+[A-Z]$",             # 2N7002K 的 K 可能是封裝變體
    ]
    
    # ==================== 主邏輯 ====================
    
    orig = part_number.strip()
    cur = orig
    seen = set([cur.upper()])
    candidates: List[str] = [cur]
    removed_steps: List[Tuple[str, str]] = []
    
    risk_flags = {
        "auto_grade": False,      # 汽車級標記
        "package_variant": False, # 封裝變體標記
        "protected": False,       # 受保護料號標記
    }
    
    # 檢查是否為受保護料號
    for pat in PROTECTED_PATTERNS:
        if re.search(pat, orig, re.IGNORECASE):
            risk_flags["protected"] = True
            logger.warning(f"料號 {orig} 匹配受保護模式，尾碼可能是型號版本而非包裝代碼")
    
    def push(new_val: str, removed: str, reason: str) -> bool:
        """添加新候選到列表"""
        nonlocal cur
        if not new_val or new_val == cur:
            return False
        up = new_val.upper()
        if up not in seen:
            seen.add(up)
            candidates.append(new_val)
            removed_steps.append((removed, reason))
            cur = new_val
            logger.info(f"料號標準化: {part_number} -> {new_val} (移除: {removed}, 類型: {reason})")
            return True
        return False
    
    max_iterations = 10  # 防止無限循環
    iteration = 0
    changed = True
    
    while changed and iteration < max_iterations:
        changed = False
        iteration += 1
        
        # 1) 廠商特殊規則（最優先）
        for pat in VENDOR_SPECIFIC:
            m = re.search(pat, cur, re.IGNORECASE)
            if m:
                new = re.sub(pat, "", cur, flags=re.IGNORECASE)
                if push(new, m.group(0), "vendor_specific"):
                    changed = True
                    break
        if changed:
            continue
        
        # 2) 汽車級標記
        for pat in AUTO_GRADE_SUFFIXES:
            m = re.search(pat, cur, re.IGNORECASE)
            if m:
                risk_flags["auto_grade"] = True
                new = re.sub(pat, "", cur, flags=re.IGNORECASE)
                if push(new, m.group(0), "auto_grade"):
                    changed = True
                    break
        if changed:
            continue
        
        # 3) 環保/鍍層
        for pat in ENV_SUFFIXES:
            m = re.search(pat, cur, re.IGNORECASE)
            if m:
                new = re.sub(pat, "", cur, flags=re.IGNORECASE)
                if push(new, m.group(0), "env_finish"):
                    changed = True
                    break
        if changed:
            continue
        
        # 4) 包裝/盤徑
        for pat in PACKING_SUFFIXES:
            m = re.search(pat, cur, re.IGNORECASE)
            if m:
                new = re.sub(pat, "", cur, flags=re.IGNORECASE)
                if push(new, m.group(0), "packing"):
                    changed = True
                    break
        if changed:
            continue
        
        # 5) EX/EH/EZ → E（保守處理）
        m = EX_LIKE_PATTERN.match(cur)
        if m:
            new = m.group(1)
            if push(new, cur[len(new):], "ex_like"):
                changed = True
                continue
    
    return {
        "original": orig,
        "candidates": candidates,
        "removed_suffixes": removed_steps,
        "risk_flags": risk_flags,
        "iterations": iteration,
    }

class MOSFETDatabase:
    def __init__(self):
        # 連接字串
        self.connection_string = (
            f"DRIVER={{{DatabaseConfig.SQL_DRIVER}}};"
            f"SERVER={DatabaseConfig.SQL_SERVER};"
            f"DATABASE={DatabaseConfig.SQL_DATABASE};"
            f"UID={DatabaseConfig.SQL_USERNAME};"
            f"PWD={DatabaseConfig.SQL_PASSWORD};"
            f"TrustServerCertificate=yes;"
            f"Connect Timeout=30;"
            f"Application Name=MOSFET_APP"
        )
        
        # 初始化連接池
        self.pool = ConnectionPool(self.connection_string, DatabaseConfig.POOL_SIZE)
        self._lock = threading.Lock()

    def execute_with_retry(self, func, max_retries=3):
        """執行資料庫操作，帶有重試機制"""
        for attempt in range(max_retries):
            conn = None
            try:
                conn = self.pool.get_connection()
                if not conn:
                    raise Exception("無法獲取資料庫連接")
                
                result = func(conn)
                conn.commit()
                return result
                
            except Exception as e:
                if conn:
                    try:
                        conn.rollback()
                    except:
                        pass
                
                if attempt == max_retries - 1:
                    logger.error(f"資料庫操作失敗，已重試 {max_retries} 次: {e}")
                    raise
                else:
                    logger.warning(f"資料庫操作失敗，重試中 ({attempt + 1}/{max_retries}): {e}")
                    time.sleep(0.5 * (attempt + 1))
                    
            finally:
                if conn:
                    self.pool.return_connection(conn)

    def test_connection(self):
        """測試資料庫連接"""
        def _test(conn):
            cursor = conn.cursor()
            cursor.execute("SELECT 1 AS test")
            result = cursor.fetchone()
            cursor.close()
            return result and result[0] == 1
        
        try:
            return self.execute_with_retry(_test)
        except:
            return False

    def table_exists(self):
        """檢查表是否存在"""
        def _check(conn):
            cursor = conn.cursor()
            query = f"""
            SELECT COUNT(*) 
            FROM INFORMATION_SCHEMA.TABLES 
            WHERE TABLE_NAME = '{DatabaseConfig.SQL_TABLE_NAME}'
            """
            cursor.execute(query)
            result = cursor.fetchone()
            cursor.close()
            return result and result[0] > 0
        
        try:
            exists = self.execute_with_retry(_check)
            logger.info(f"表 {DatabaseConfig.SQL_TABLE_NAME} {'存在' if exists else '不存在'}")
            return exists
        except Exception as e:
            logger.error(f"檢查表存在時出錯: {e}")
            return False

    def search_mosfets(self, filters):
        """搜索 MOSFET 並獲取替代品（簡單查詢用）"""
        with self._lock:  # 使用鎖避免並發問題
            part_number = filters.get('manufacturer_keyword', '').strip()
            selected_manufacturer = filters.get('selected_manufacturer', '').strip()
            filter_manufacturer = filters.get('filter_manufacturer', '').strip()  # 加這行
            
            logger.info(f"搜索零件: {part_number}, 指定製造商: {selected_manufacturer}")
            logger.info(f"完整 filters: {filters}")
            
            if not part_number:
                return {'data': [], 'count': 0, 'columns': [], 'reason': 'no_input'}
            
            
            # 確認表是否存在
            if not self.table_exists():
                logger.error(f"資料表 {DatabaseConfig.SQL_TABLE_NAME} 不存在！")
                return {'data': [], 'count': 0, 'columns': [], 'error': '資料表不存在', 'reason': 'table_not_found'}
            
            def _search(conn):
                nonlocal part_number  # 🔥 關鍵：允許修改外部變數
                cursor = conn.cursor()
                
                # ✅ 新增：檢查是否為尋找替代品
                is_find_similar = filters.get('is_find_similar', True)  # 預設為 True 保持向後兼容
                
                # 如果有指定製造商，則精確匹配料號和製造商
                if selected_manufacturer and not is_find_similar:
                    initial_query = f"SELECT * FROM {DatabaseConfig.SQL_TABLE_NAME} WHERE Partnumber = ? AND Manufacturer = ?"
                    logger.info(f"執行指定製造商查詢")
                    cursor.execute(initial_query, (part_number, selected_manufacturer))
                    results = cursor.fetchall()
                
                else:
                    # 使用精確匹配查詢
                    initial_query = f"SELECT * FROM {DatabaseConfig.SQL_TABLE_NAME} WHERE Partnumber = ?"
                    logger.info(f"執行初始查詢")               
                    cursor.execute(initial_query, (part_number,))
                    results = cursor.fetchall()
                
                    if not results:
                        # 嘗試不區分大小寫的查詢
                        case_query = f"SELECT * FROM {DatabaseConfig.SQL_TABLE_NAME} WHERE LOWER(Partnumber) = LOWER(?)"
                        cursor.execute(case_query, (part_number,))
                        results = cursor.fetchall()
                
                if not results:
                    # ✅ 新增：使用優化的多層標準化機制
                    norm_result = normalize_part_number_robust(part_number)
                    candidates = norm_result['candidates']
                    risk_flags = norm_result['risk_flags']
                    
                    # 改進日誌：清楚說明原始料號已嘗試
                    if len(candidates) > 1:
                        logger.info(f"原始料號 '{candidates[0]}' 未找到，嘗試 {len(candidates)-1} 個標準化候選")
                        logger.info(f"標準化候選料號: {candidates[1:]}")
                    else:
                        logger.info(f"原始料號 '{candidates[0]}' 未找到，且無法生成標準化候選")
                    
                    # 逐一嘗試候選料號（跳過第一個，因為已經試過）
                    for candidate in candidates[1:]:
                        logger.info(f"嘗試候選料號: {candidate}")
                        
                        if selected_manufacturer and not is_find_similar:
                            # 有指定製造商的情況
                            fallback_query = f"SELECT * FROM {DatabaseConfig.SQL_TABLE_NAME} WHERE Partnumber = ? AND Manufacturer = ?"
                            cursor.execute(fallback_query, (candidate, selected_manufacturer))
                        else:
                            # 一般情況
                            fallback_query = f"SELECT * FROM {DatabaseConfig.SQL_TABLE_NAME} WHERE Partnumber = ?"
                            cursor.execute(fallback_query, (candidate,))
                        
                        results = cursor.fetchall()
                        
                        # 如果找到了
                        if results:
                            logger.info(f"[OK] 使用候選料號找到結果: {candidate}")
                            part_number = candidate  # 更新為找到的候選料號
                            
                            # 記錄風險標記
                            if risk_flags.get('auto_grade'):
                                logger.warning(f"[WARNING] 原料號包含汽車級標記，替代料可能為商規")
                            if risk_flags.get('protected'):
                                logger.warning(f"[WARNING] 原料號匹配受保護模式，尾碼可能是型號版本")
                            
                            break  # 找到就停止
                        else:
                            # 嘗試不區分大小寫
                            case_query = f"SELECT * FROM {DatabaseConfig.SQL_TABLE_NAME} WHERE LOWER(Partnumber) = LOWER(?)"
                            cursor.execute(case_query, (candidate,))
                            results = cursor.fetchall()
                            if results:
                                logger.info(f"[OK] 使用候選料號(不區分大小寫)找到結果: {candidate}")
                                part_number = candidate
                                break
                    
                    # 如果所有候選都找不到結果
                    if not results:
                        cursor.close()
                        logger.error(f"[ERROR] 原始料號及 {len(candidates)-1} 個標準化候選都找不到")
                        return {'data': [], 'count': 0, 'columns': [], 'searched_part': part_number, 'reason': 'part_not_found'}
                
                # 獲取列名
                columns = [column[0] for column in cursor.description]
                
                # 處理查詢結果
                data = []
                for row in results:
                    row_dict = {columns[i]: (str(value) if value is not None else '') for i, value in enumerate(row)}
                    data.append(row_dict)
                
                # 找出精確匹配
                exact_match = None
                if selected_manufacturer:
                    # 如果有指定製造商，則使用該製造商的料號
                    for part in data:
                        if (part.get('Partnumber', '').lower() == part_number.lower() and
                            part.get('Manufacturer', '').lower() == selected_manufacturer.lower()):
                            exact_match = part
                            break
                else : 
                    # 沒有指定製造商，使用第一個匹配                
                    for part in data:
                        if part.get('Partnumber', '').lower() == part_number.lower():
                            exact_match = part
                            break
                
                if not exact_match and data:
                    exact_match = data[0]
                
                # 搜索替代品
                if exact_match:
                    
                    # ✅ 新增：如果不是尋找替代品（list_parts 類型），直接返回該料號
                    if not is_find_similar:
                        logger.info(f"查詢料號規格（非替代品）: {part_number}")
                        cursor.close()
                        return {
                            'data': [exact_match],  # 只返回該料號本身
                            'count': 1,
                            'columns': columns,
                            'searched_part': part_number
                        }
                    
                    # 【新增】檢查是否有多筆相同料號且沒有指定製造商
                    same_part_count = sum(1 for part in data if part.get('Partnumber', '').lower() == part_number.lower())
    
                    if same_part_count > 1 and not selected_manufacturer:
                        # 有多筆相同料號且沒有指定製造商，只返回這些料號，不搜尋替代品
                        return {
                            'data': data,
                            'count': len(data),
                            'columns': columns,
                            'searched_part': part_number
                        }
                        
                    # 通用的封裝匹配方案
                    package_case = exact_match.get('Package_Case', '')
                    
                     # ===== 添加調試輸出 =====
                    print(f"\n===== 開始搜索替代品 =====")
                    print(f"原始料號: {exact_match.get('Partnumber')}")
                    print(f"原始製造商: {exact_match.get('Manufacturer')}")
                    print(f"原始封裝: '{package_case}'")
                    print(f"封裝長度: {len(package_case)}")
                    print(f"封裝字符編碼: {[hex(ord(c)) for c in package_case]}")
                     
                    # 根據通道數決定查詢條件
                    if exact_match.get('Number_of_Channels', '1') == '2':
                        # 雙通道 MOSFET - 需要檢查 Q1 和 Q2
                        alt_query = f"""
                        SELECT * FROM {DatabaseConfig.SQL_TABLE_NAME}
                        WHERE Transistor_Polarity = ?
                        AND Number_of_Channels = ?
                        AND NOT (LOWER(LTRIM(RTRIM(Partnumber))) = LOWER(LTRIM(RTRIM(?))) AND Manufacturer = ?)
                        AND (
                            -- Vds_Q1 必須大於等於原始值
                            (? IS NULL OR ? = '' OR ? = '-' OR ? = 'NULL' OR 
                            (TRY_CAST(Vds_Q1 AS FLOAT) IS NOT NULL AND 
                             ABS(TRY_CAST(Vds_Q1 AS FLOAT)) >= ABS(TRY_CAST(? AS FLOAT))))
                        )
                        AND (
                            -- Vds_Q2 必須大於等於原始值
                            (? IS NULL OR ? = '' OR ? = '-' OR ? = 'NULL' OR 
                            (TRY_CAST(Vds_Q2 AS FLOAT) IS NOT NULL AND 
                            ABS(TRY_CAST(Vds_Q2 AS FLOAT)) >= ABS(TRY_CAST(? AS FLOAT))))
                        )
                        AND (
                            -- Id_TC_25_Q1 必須大於等於原始值（有一方為空則通過）
                            (? IS NULL OR 
                             Id_TC_25_Q1 IS NULL OR
                            (TRY_CAST(Id_TC_25_Q1 AS FLOAT) IS NOT NULL AND 
                             Id_TC_25_Q1 >= ?))
                        )
                        AND (
                            -- Id_TC_25_Q2 必須大於等於原始值（有一方為空則通過）
                            (? IS NULL OR 
                             Id_TC_25_Q2 IS NULL OR
                            (TRY_CAST(Id_TC_25_Q2 AS FLOAT) IS NOT NULL AND 
                             Id_TC_25_Q2 >= ?))
                        )
                        AND (
                            -- Pd_TC_25_Q1 必須大於等於原始值（有一方為空則通過）
                            (? IS NULL OR 
                             Pd_TC_25_Q1 IS NULL OR
                            (TRY_CAST(Pd_TC_25_Q1 AS FLOAT) IS NOT NULL AND 
                             Pd_TC_25_Q1 >= ?))
                        )
                        AND (
                            -- Pd_TC_25_Q2 必須大於等於原始值（有一方為空則通過）
                            (? IS NULL OR 
                             Pd_TC_25_Q2 IS NULL OR
                            (TRY_CAST(Pd_TC_25_Q2 AS FLOAT) IS NOT NULL AND 
                             Pd_TC_25_Q2 >= ?))
                        )
                        """
    
                        # 準備查詢參數
                        query_params = [
                            exact_match.get('Transistor_Polarity', ''),
                            exact_match.get('Number_of_Channels', '1'),
                            exact_match.get('Partnumber', ''),
                            exact_match.get('Manufacturer', ''),  # 新增製造商參數
                            # Vds_Q1 參數
                            exact_match.get('Vds_Q1', ''), exact_match.get('Vds_Q1', ''), 
                            exact_match.get('Vds_Q1', ''), exact_match.get('Vds_Q1', ''), 
                            exact_match.get('Vds_Q1', ''),
                            # Vds_Q2 參數
                            exact_match.get('Vds_Q2', ''), exact_match.get('Vds_Q2', ''), 
                            exact_match.get('Vds_Q2', ''), exact_match.get('Vds_Q2', ''), 
                            exact_match.get('Vds_Q2', ''),
                            # Id_TC_25_Q1 參數（簡化為 2 個）
                            exact_match.get('Id_TC_25_Q1') or None,
                            exact_match.get('Id_TC_25_Q1') or None,
                            # Id_TC_25_Q2 參數（簡化為 2 個）
                            exact_match.get('Id_TC_25_Q2') or None,
                            exact_match.get('Id_TC_25_Q2') or None,
                            # Pd_TC_25_Q1 參數（簡化為 2 個）
                            exact_match.get('Pd_TC_25_Q1') or None,
                            exact_match.get('Pd_TC_25_Q1') or None,
                            # Pd_TC_25_Q2 參數（簡化為 2 個）
                            exact_match.get('Pd_TC_25_Q2') or None,
                            exact_match.get('Pd_TC_25_Q2') or None,
                        ]
    
                    else:
                        # 單通道 MOSFET - 只需要檢查 Q1
                        alt_query = f"""
                        SELECT * FROM {DatabaseConfig.SQL_TABLE_NAME}
                        WHERE Transistor_Polarity = ?
                        AND Number_of_Channels = ?
                        AND NOT (LOWER(LTRIM(RTRIM(Partnumber))) = LOWER(LTRIM(RTRIM(?))) AND Manufacturer = ?)
                        AND (
                            -- Vds_Q1 必須大於等於原始值
                            (? IS NULL OR ? = '' OR ? = '-' OR ? = 'NULL' OR 
                            (TRY_CAST(Vds_Q1 AS FLOAT) IS NOT NULL AND 
                            ABS(TRY_CAST(Vds_Q1 AS FLOAT)) >= ABS(TRY_CAST(? AS FLOAT))))
                        )
                        AND (
                            -- Id_TC_25_Q1 必須大於等於原始值（有一方為空則通過）
                            (? IS NULL OR 
                             Id_TC_25_Q1 IS NULL OR
                            (TRY_CAST(Id_TC_25_Q1 AS FLOAT) IS NOT NULL AND 
                             Id_TC_25_Q1 >= ?))
                        )
                        AND (
                            -- Pd_TC_25_Q1 必須大於等於原始值（有一方為空則通過）
                            (? IS NULL OR 
                             Pd_TC_25_Q1 IS NULL OR
                            (TRY_CAST(Pd_TC_25_Q1 AS FLOAT) IS NOT NULL AND 
                             Pd_TC_25_Q1 >= ?))
                        )
                        """
    
                        # 準備查詢參數
                        query_params = [
                            exact_match.get('Transistor_Polarity', ''),
                            exact_match.get('Number_of_Channels', '1'),
                            exact_match.get('Partnumber', ''),
                            exact_match.get('Manufacturer', ''),  # 新增製造商參數
                            # Vds_Q1 參數
                            exact_match.get('Vds_Q1', ''), exact_match.get('Vds_Q1', ''), 
                            exact_match.get('Vds_Q1', ''), exact_match.get('Vds_Q1', ''), 
                            exact_match.get('Vds_Q1', ''),
                            # Id_TC_25_Q1 參數（簡化為 2 個）
                            exact_match.get('Id_TC_25_Q1') or None,
                            exact_match.get('Id_TC_25_Q1') or None,
                            # Pd_TC_25_Q1 參數（簡化為 2 個）
                            exact_match.get('Pd_TC_25_Q1') or None,
                            exact_match.get('Pd_TC_25_Q1') or None,
                        ]

                    # 執行查詢
                    # cursor.execute(alt_query, query_params)
                    
                    # 執行查詢
                    try:
                        cursor.execute(alt_query, query_params)
                    except Exception as query_error:
                        logger.error(f"替代品查詢執行失敗: {query_error}")
                        logger.error(f"查詢語句: {alt_query}")
                        logger.error(f"查詢參數: {query_params}")
                        raise
                    
                    alt_results = cursor.fetchall()
                    # ===== 查詢後調試 =====
                    print(f"找到 {len(alt_results)} 個替代品")
                    
                    """
                    existing_partnumbers = {item.get('Partnumber') for item in data}
                    
                    # 建立替代品清單
                    alternatives_data = []
                    
                    for row in alt_results:
                        row_dict = {columns[i]: (str(value) if value is not None else '') for i, value in enumerate(row)}
                        
                        # 印出找到的替代料號
                        # print(f"找到替代料號: {row_dict.get('Partnumber')}")
                         
                        if row_dict.get('Partnumber') not in existing_partnumbers:
                            alternatives_data.append(row_dict)
                            existing_partnumbers.add(row_dict.get('Partnumber'))
                    """
                    
                    # 使用 (料號, 製造商) 的組合作為唯一識別
                    existing_parts = {(item.get('Partnumber'), item.get('Manufacturer')) for item in data}

                    # 建立替代品清單
                    alternatives_data = []

                    for row in alt_results:
                        row_dict = {columns[i]: (str(value) if value is not None else '') for i, value in enumerate(row)}
    
                        part_key = (row_dict.get('Partnumber'), row_dict.get('Manufacturer'))
                        if part_key not in existing_parts:
                            alternatives_data.append(row_dict)
                            existing_parts.add(part_key)
                    
                    # ⭐ 新增：如果有指定 filter_manufacturer，過濾替代料
                    if filter_manufacturer and alternatives_data:
                        original_count = len(alternatives_data)
                        alternatives_data = [
                            alt for alt in alternatives_data 
                            if alt.get('Manufacturer', '').lower() == filter_manufacturer.lower()
                        ]
                        logger.info(f"根據製造商 '{filter_manufacturer}' 過濾替代料: {original_count} → {len(alternatives_data)} 筆")
					
                    cursor.close()
                    # return {'data': data, 'count': len(data), 'columns': columns, 'searched_part': part_number}
                
                    # 🔥 新增：檢查是否沒有找到替代料號
                    if len(alternatives_data) == 0:
                        return {
                            'data': [exact_match],  # 只返回原始料號
                            'count': 1,
                            'columns': columns,
                            'searched_part': part_number,
                            'reason': 'no_alternatives'  # 標示沒有替代料號
                        }
                    
                    # 當有指定製造商時（表示是從多筆料號選擇後的查詢）
                    # 只返回替代品，不包含原始料號
                    if selected_manufacturer:
                        return {
                            'data': alternatives_data,  # 只返回替代品
                            'count': len(alternatives_data), 
                            'columns': columns, 
                            'searched_part': part_number,
                            'original_part': exact_match  # 傳送原始料號資訊供前端參考
                        }
                    else:
                    
                        # 正常的搜索，返回原始料號 + 替代品
                        # 確保原始料號在第一個位置
                        final_data = []
                        
                        # 先加入原始料號
                        if exact_match:
                            final_data.append(exact_match)
                            
                        # 再加入替代品（避免重複）
                        # for alt in alternatives_data:
                        #    if alt.get('Partnumber') != exact_match.get('Partnumber'):
                        #        final_data.append(alt)
                                
                        # 再加入替代品（避免重複）
                        for alt in alternatives_data:
                            # 只排除相同料號且相同製造商的記錄
                            if not (alt.get('Partnumber') == exact_match.get('Partnumber') and 
                                    alt.get('Manufacturer') == exact_match.get('Manufacturer')):
                                final_data.append(alt)
                        
                        # 正常的搜索，返回所有結果（包含原始料號）
                        return {
                            'data': final_data,
                            'count': len(final_data),
                            'columns': columns,
                            'searched_part': part_number
                        }
            
            try:
                return self.execute_with_retry(_search)
            except Exception as e:
                 logger.error(f"搜索MOSFET時發生錯誤: {e}")
                 logger.error(f"查詢參數: {filters}")
                 import traceback
                 logger.error(f"詳細錯誤追蹤: {traceback.format_exc()}")
                 return {'data': [], 'count': 0, 'columns': [], 'error': str(e), 'searched_part': part_number, 'reason': 'database_error'}

    def get_filter_options(self):
        """獲取過濾選項（進階查詢用）"""
        def _get_options(conn):
            cursor = conn.cursor()
            options = {}
            
            try:
                # 獲取製造商選項
                cursor.execute(f"SELECT DISTINCT Manufacturer FROM {DatabaseConfig.SQL_TABLE_NAME} WHERE Manufacturer IS NOT NULL ORDER BY Manufacturer")
                options['manufacturers'] = [row[0] for row in cursor.fetchall()]
                
                # 獲取封裝/外殼選項
                cursor.execute(f"SELECT DISTINCT Package_Case FROM {DatabaseConfig.SQL_TABLE_NAME} WHERE Package_Case IS NOT NULL ORDER BY Package_Case")
                options['packages'] = [row[0] for row in cursor.fetchall()]
                
                # 獲取技術選項
                cursor.execute(f"SELECT DISTINCT Technology FROM {DatabaseConfig.SQL_TABLE_NAME} WHERE Technology IS NOT NULL ORDER BY Technology")
                options['technologies'] = [row[0] for row in cursor.fetchall()]
                
                # 獲取晶體管極性選項
                cursor.execute(f"SELECT DISTINCT Transistor_Polarity FROM {DatabaseConfig.SQL_TABLE_NAME} WHERE Transistor_Polarity IS NOT NULL ORDER BY Transistor_Polarity")
                options['polarities'] = [row[0] for row in cursor.fetchall()]
                
                # 獲取通道數量選項
                cursor.execute(f"SELECT DISTINCT Number_of_Channels FROM {DatabaseConfig.SQL_TABLE_NAME} WHERE Number_of_Channels IS NOT NULL ORDER BY Number_of_Channels")
                options['channels'] = [row[0] for row in cursor.fetchall()]
                
                cursor.close()
                return options
            except Exception as e:
                logger.error(f"Error getting filter options: {e}")
                cursor.close()
                return None
        
        try:
            return self.execute_with_retry(_get_options)
        except:
            return None

    def search_mosfets_advanced(self, filters):
        """根據過濾條件搜索MOSFET（進階查詢用）"""
        def _search_advanced(conn):
            cursor = conn.cursor()
            
            query = f"SELECT * FROM {DatabaseConfig.SQL_TABLE_NAME} WHERE 1=1"
            params = []
            
            # 處理料號關鍵字過濾條件
            if 'partnumber_keyword' in filters and filters['partnumber_keyword']:
                query += " AND LOWER(Partnumber) LIKE LOWER(?)"
                params.append(f"%{filters['partnumber_keyword']}%")
            # 處理製造商過濾條件
            if 'manufacturer_combo' in filters and filters['manufacturer_combo'] != 'All':
                if 'manufacturer_keyword' in filters and filters['manufacturer_keyword']:
                    query += " AND (Manufacturer = ? OR LOWER(Manufacturer) LIKE LOWER(?))"
                    params.extend([filters['manufacturer_combo'], f"%{filters['manufacturer_keyword']}%"])
                else:
                    query += " AND Manufacturer = ?"
                    params.append(filters['manufacturer_combo'])
            elif 'manufacturer_keyword' in filters and filters['manufacturer_keyword']:
                query += " AND LOWER(Manufacturer) LIKE LOWER(?)"
                params.append(f"%{filters['manufacturer_keyword']}%")
            
            # 處理封裝/外殼過濾條件
            if not filters.get('skip_package_filter', False):
                if 'package_combo' in filters and filters['package_combo'] != 'All':
                    if 'package_keyword' in filters and filters['package_keyword']:
                        query += " AND (Package_Case = ? OR LOWER(Package_Case) LIKE LOWER(?))"
                        params.extend([filters['package_combo'], f"%{filters['package_keyword']}%"])
                    else:
                        query += " AND Package_Case = ?"
                        params.append(filters['package_combo'])
                elif 'package_keyword' in filters and filters['package_keyword']:
                    query += " AND LOWER(Package_Case) LIKE LOWER(?)"
                    params.append(f"%{filters['package_keyword']}%")
            
            # 處理技術過濾條件
            if 'tech_combo' in filters and filters['tech_combo'] != 'All':
                if 'tech_keyword' in filters and filters['tech_keyword']:
                    query += " AND (Technology = ? OR LOWER(Technology) LIKE LOWER(?))"
                    params.extend([filters['tech_combo'], f"%{filters['tech_keyword']}%"])
                else:
                    query += " AND Technology = ?"
                    params.append(filters['tech_combo'])
            elif 'tech_keyword' in filters and filters['tech_keyword']:
                query += " AND LOWER(Technology) LIKE LOWER(?)"
                params.append(f"%{filters['tech_keyword']}%")
            
            # 處理晶體管極性過濾條件
            if 'polarity_combo' in filters and filters['polarity_combo'] != 'All':
                if 'polarity_keyword' in filters and filters['polarity_keyword']:
                    query += " AND (Transistor_Polarity = ? OR LOWER(Transistor_Polarity) LIKE LOWER(?))"
                    params.extend([filters['polarity_combo'], f"%{filters['polarity_keyword']}%"])
                else:
                    query += " AND Transistor_Polarity = ?"
                    params.append(filters['polarity_combo'])
            elif 'polarity_keyword' in filters and filters['polarity_keyword']:
                query += " AND LOWER(Transistor_Polarity) LIKE LOWER(?)"
                params.append(f"%{filters['polarity_keyword']}%")
            
            # 處理通道數量過濾條件
            if 'channels_combo' in filters and filters['channels_combo'] != 'All':
                if 'channels_keyword' in filters and filters['channels_keyword']:
                    query += " AND (Number_of_Channels = ? OR LOWER(Number_of_Channels) LIKE LOWER(?))"
                    params.extend([filters['channels_combo'], f"%{filters['channels_keyword']}%"])
                else:
                    query += " AND Number_of_Channels = ?"
                    params.append(filters['channels_combo'])
            elif 'channels_keyword' in filters and filters['channels_keyword']:
                query += " AND LOWER(Number_of_Channels) LIKE LOWER(?)"
                params.append(f"%{filters['channels_keyword']}%")
            
            # 處理 ESD Diodes 過濾條件
            if 'esd_diodes_combo' in filters and filters['esd_diodes_combo'] != 'All':
                query += " AND ESD_Diodes = ?"
                params.append(filters['esd_diodes_combo'])
                
            # 處理應用關鍵字過濾條件
            if 'application_keyword' in filters and filters['application_keyword']:
                query += " AND LOWER(Application) LIKE LOWER(?)"
                params.append(f"%{filters['application_keyword']}%")
            
            # 處理數值型過濾器
            numeric_fields = [
                # Q1 相關參數
                'Vds_Q1', 'Id_TC_25_Q1', 'Id_TC_100_Q1', 'Id_TA_25_Q1', 'Id_TA_100_Q1',
                'Rds_On_Typ_Q1', 'Rds_On_Max_Q1', 'Vgs_Min_Q1', 'Vgs_Max_Q1',
                'Vgs_th_Min_Q1', 'Vgs_th_Typ_Q1', 'Vgs_th_Max_Q1',
                'Qg_Typ_Q1', 'Qg_Max_Q1',
                'Turn_On_Delay_Time_Q1', 'Turn_On_Rise_Time_Q1', 
                'Turn_Off_Delay_Time_Q1', 'Turn_Off_Fall_Time_Q1',
                'Pd_TC_25_Q1', 'Pd_TA_25_Q1',
                
                # Q2 相關參數
                'Vds_Q2', 'Id_TC_25_Q2', 'Id_TC_100_Q2', 'Id_TA_25_Q2', 'Id_TA_100_Q2',
                'Rds_On_Typ_Q2', 'Rds_On_Max_Q2', 'Vgs_Min_Q2', 'Vgs_Max_Q2',
                'Vgs_th_Min_Q2', 'Vgs_th_Typ_Q2', 'Vgs_th_Max_Q2',
                'Qg_Typ_Q2', 'Qg_Max_Q2',
                'Turn_On_Delay_Time_Q2', 'Turn_On_Rise_Time_Q2',
                'Turn_Off_Delay_Time_Q2', 'Turn_Off_Fall_Time_Q2',
                'Pd_TC_25_Q2', 'Pd_TA_25_Q2',
                
                # 溫度和其他參數
                'ESD_Diodes', 'Min_Operating_Temp', 'Max_Operating_Temp'
            ]
            
            for field in numeric_fields:
                if f'{field}_operator' in filters and filters[f'{field}_operator'] != 'None':
                    operator = filters[f'{field}_operator']
                    value_key = f'{field}_value'
                    if value_key in filters and filters[value_key]:
                        try:
                            value = float(filters[value_key])
                            if operator == '==':
                                query += f" AND {field} = ?"
                            elif operator == '>':
                                query += f" AND {field} > ?"
                            elif operator == '<':
                                query += f" AND {field} < ?"
                            elif operator == '>=':
                                query += f" AND {field} >= ?"
                            elif operator == '<=':
                                query += f" AND {field} <= ?"
                            params.append(value)
                        except ValueError:
                            logger.warning(f"Invalid numeric value for {field}: {filters[value_key]}")
                            pass
            
            # 排序
            query += " ORDER BY Manufacturer, Partnumber"
            
            # 執行查詢
            logger.info(f"Executing advanced query with {len(params)} parameters")
            
            cursor.execute(query, params)
            results = cursor.fetchall()
            
            # 獲取列名
            columns = [column[0] for column in cursor.description]
            
            # 轉換為字典列表
            data = []
            for row in results:
                row_dict = {}
                for i, value in enumerate(row):
                    if value is not None:
                        # 處理 decimal 類型轉換為 float
                        if hasattr(value, '__float__'):
                            try:
                                row_dict[columns[i]] = float(value)
                            except:
                                row_dict[columns[i]] = value
                        else:
                            row_dict[columns[i]] = value
                    else:
                        row_dict[columns[i]] = ""
                data.append(row_dict)
            
            cursor.close()
            return {
                'data': data,
                'count': len(data),
                'columns': columns
            }
        
        try:
            return self.execute_with_retry(_search_advanced)
        except Exception as e:
            logger.error(f"Error in advanced search: {e}")
            return {'data': [], 'count': 0, 'columns': [], 'error': str(e)}

# 創建資料庫實例
db = MOSFETDatabase()

# 路由
@app.route('/')
def index():
    """簡單查詢主頁面"""
    return render_template('index.html')

@app.route('/advanced')
def advanced_search():
    """進階查詢頁面"""
    return render_template('index_out.html')

@app.route('/chat')
def chat_interface():
    """聊天介面主頁面"""
    return render_template('chat.html')

@app.route('/api/search', methods=['POST'])
def search_mosfets():
    """搜索 API - 會根據請求來源決定使用哪種搜索方式"""
    try:
        filters = request.json
        # 添加日誌查看收到的參數
        logger.info(f"API 收到的 filters: {filters}")
        
        # 判斷是簡單查詢還是進階查詢
        # 簡單查詢：只有 manufacturer_keyword（可能還有 selected_manufacturer）
        # 進階查詢：有其他過濾條件
        is_simple_search = (
            len(filters) <= 3 and  # manufacturer_keyword + selected_manufacturer + selected_index
            'manufacturer_keyword' in filters
        )
        
        logger.info(f"是否為簡單查詢: {is_simple_search}")
        
        if is_simple_search:
            # 使用簡單查詢（找替代料）
            results = db.search_mosfets(filters)
        else:
            # 使用進階查詢（根據規格找料號）
            results = db.search_mosfets_advanced(filters)
        
        return jsonify(results)
    except Exception as e:
        logger.error(f"API搜索處理錯誤: {e}")
        return jsonify({'error': f'搜索處理錯誤: {str(e)}', 'reason': 'server_error'}), 500

@app.route('/api/filter-options', methods=['GET'])
def get_filter_options():
    """獲取過濾選項的API端點（進階查詢用）"""
    try:
        options = db.get_filter_options()
        if options:
            return jsonify(options)
        else:
            return jsonify({'error': 'Failed to get filter options'}), 500
    except Exception as e:
        logger.error(f"Error in get_filter_options: {e}")
        return jsonify({'error': 'Internal server error'}), 500

@app.route('/api/stats', methods=['GET'])
def get_database_stats():
    """獲取資料庫統計資訊"""
    try:
        def _get_stats(conn):
            cursor = conn.cursor()
            # 查詢資料庫總筆數
            query = f"SELECT COUNT(*) as total FROM {DatabaseConfig.SQL_TABLE_NAME}"
            cursor.execute(query)
            result = cursor.fetchone()
            cursor.close()
            
            if result:
                return {'total': result[0]}
            return {'total': 0}
        
        stats = db.execute_with_retry(_get_stats)
        return jsonify(stats), 200
        
    except Exception as e:
        logger.error(f"獲取資料庫統計時出錯: {e}")
        return jsonify({'error': str(e), 'total': 0}), 500
        
@app.route('/api/health', methods=['GET'])
def health_check():
    try:
        is_connected = db.test_connection()
        table_exists = db.table_exists() if is_connected else False
        
        status = {
            'status': 'healthy' if (is_connected and table_exists) else 'unhealthy',
            'database': 'connected' if is_connected else 'disconnected',
            'table': 'exists' if table_exists else 'missing',
            'openai': 'configured' if OPENAI_API_KEY else 'not_configured',
            'timestamp': datetime.now().isoformat()
        }
        
        return jsonify(status), 200 if status['status'] == 'healthy' else 503
    except Exception as e:
        logger.error(f"健康檢查錯誤: {e}")
        return jsonify({'status': 'error', 'error': str(e)}), 503

@app.route('/api/test-db', methods=['GET'])
def test_database():
    """測試資料庫連接（進階查詢用）"""
    try:
        if db.test_connection():
            def _count(conn):
                cursor = conn.cursor()
                cursor.execute(f"SELECT COUNT(*) FROM {DatabaseConfig.SQL_TABLE_NAME}")
                count = cursor.fetchone()[0]
                cursor.close()
                return count
            
            count = db.execute_with_retry(_count)
            return jsonify({
                'status': 'success', 
                'message': f'Database connected successfully. Total records: {count}'
            })
        else:
            return jsonify({'status': 'error', 'message': 'Failed to connect to database'}), 500
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500

# ========================================
# 新增：OpenAI API 路由
# ========================================

@app.route('/api/parse-intent', methods=['POST'])
def parse_intent():
    """
    使用 OpenAI 解析用戶意圖
    接收自然語言查詢，返回結構化的意圖
    """
    try:
        data = request.json
        user_message = data.get('message', '').strip()
        conversation_history = data.get('conversationHistory', None)
        
        if not user_message:
            return jsonify({'error': '請輸入查詢內容'}), 400
        
        # 檢查 API Key
        if not OPENAI_API_KEY:
            logger.error("OpenAI API Key 未設定")
            return jsonify({'error': 'OpenAI API Key 未設定，請聯繫管理員'}), 500
        
        logger.info(f"正在解析用戶意圖: {user_message}")
        
        # 優化的系統提示詞
        system_prompt = """你是專業的 MOSFET 料號查詢助手的意圖解析器。你的任務是將用戶的自然語言查詢轉換為結構化的查詢意圖。

        🔴 **核心原則：所有參數值必須與資料庫實際欄位值完全一致！不可自行創造或修改！**

        ╔═══════════════════════════════════════════════════════════════╗

        ## 📋 查詢類型定義（必須選擇其中一個）

        ### 1️⃣ find_similar - 尋找替代料號
        **觸發條件（必須同時滿足以下兩點）：**
        1. 用戶**明確提到具體料號**（例如：2N7002、IRF540、BSS138 等完整料號）
        2. 用戶**明確表達要找替代料**（使用「替代」、「相似」、「取代」、「等效」、「代用」等關鍵詞）
        
        **✅ 正確範例（應判斷為 find_similar）：**
        - "找 2N7002 的替代料"
        - "BSS138 有什麼相似的料號"
        - "IRF540 的代用品"
        - "幫我找 Diodes 2N7002 的替代料"
        
        **❌ 錯誤範例（不是 find_similar，應該是 list_parts）：**
        - "幫我找替代料 ID > 100" → 沒有具體料號
        - "找替代料，要 Vds > 60V" → 沒有具體料號
        - "我要替代料，封裝 SOT-23" → 沒有具體料號
        - "找符合規格的替代料" → 沒有具體料號
        
        🔴 **關鍵判斷規則：**
        - 如果只有「替代料」這個詞，但**沒有具體料號**（如 2N7002、IRF540 等），就**不是 find_similar**！
        - 必須能從用戶輸入中提取出**完整的料號字串**才能判斷為 find_similar

        **必要參數：** `partNumber` (料號) - **必須是具體的料號字串，不能為空**
        **可選參數：** 
        - `manufacturer` (指定原始料號的製造商)
        - `filterManufacturer` (過濾替代料的製造商)

        **重要：區分 manufacturer 和 filterManufacturer**
        
        **manufacturer (原始料號的廠商)：**
        - 用於指定要以哪個廠商的料號作為基準
        - 觸發詞：「[廠商] [料號]」、「[廠商]的[料號]」
        - 例子：
          - 「找 Diodes 2N7002 的替代料」→ `{ partNumber: "2N7002", manufacturer: "Diodes" }`
          - 「Infineon IRF540 的替代料」→ `{ partNumber: "IRF540", manufacturer: "Infineon" }`
        
        **filterManufacturer (過濾替代料的廠商)：**
        - 用於限制替代料只要某個廠商的
        - 觸發詞：「替代料要[廠商]」、「替代料只要[廠商]」、「替代料指定[廠商]」、「只給我[廠商]的替代料」
        - 例子：
          - 「找 2N7002 的替代料，替代料只要 Vishay」→ `{ partNumber: "2N7002", filterManufacturer: "Vishay" }`
          - 「找 Diodes 2N7002 的替代料，替代料只要給我 Vishay」→ `{ partNumber: "2N7002", manufacturer: "Diodes", filterManufacturer: "Vishay" }`
          - 「IRF540 的替代料，要 Infineon 的」→ `{ partNumber: "IRF540", filterManufacturer: "Infineon" }`
        
        **識別規則：**
        1. 如果廠商名在「替代料」、「只要」、「只給」等詞之後 → filterManufacturer
        2. 如果廠商名緊接料號或在料號之前 → manufacturer
        3. 兩者可以同時存在

        ---

        ### 2️⃣ list_parts - 依規格/品牌篩選或查詢規格
        **觸發條件：**
        - 用戶想依規格/品牌/應用/封裝找料號
        - 用戶詢問特定料號的規格/datasheet
        - 用戶給出篩選條件但**沒有具體料號**
        - 用戶雖然說了「替代料」但**沒有給出具體料號**（這種情況應該是 list_parts！）
        
        **✅ 正確範例（應判斷為 list_parts）：**
        - "找 Vds>60V 的 N-Channel"
        - "給我 Diodes 2N7002 的規格" (查詢規格，不是找替代料)
        - "馬達控制用 MOSFET"
        - "我要 Infineon N+P 的料號"
        - "幫我找替代料 ID > 100, PD > 100" ← **雖然有「替代料」但沒有具體料號**
        - "找替代料，Vds > 60V, 封裝 SOT-23" ← **雖然有「替代料」但沒有具體料號**
        - "找 N-Channel MOSFET，ID 要大於 50A"
        - "我要找 Rds 小的，Vgs 小的 MOSFET"
        
        🔴 **關鍵判斷規則：只要沒有具體料號（如 2N7002、IRF540），無論是否提到「替代料」這個詞，都應該判斷為 list_parts！**

        **可選參數：** manufacturer, package, polarity, channels, esd_diodes, application, vds, rds, id, qg, pd, vgs, vgs_th, partNumber

        ---

        ### 3️⃣ compare - 比較料號
        **觸發條件：**
        - 用戶明確要**比較 2 個或以上**的料號
        - 必須有明確的「比較」、「對比」、「vs」等關鍵詞
        - 例如：「比較 IRF540 和 IRF640」、「IRF540 vs IRF640 哪個好」

        **必要參數：** `partNumbers` (陣列，至少 2 個料號)

        ---

        ### 4️⃣ explain - 解釋概念
        **觸發條件：**
        - 用戶詢問**一般技術概念**（不涉及特定料號或篩選條件）
        - 例如：「什麼是 Vds」、「解釋 Rds」、「MOSFET 的工作原理」、「N-Channel 和 P-Channel 的區別」

        **必要參數：** `topic` (概念名稱)

        ╔═══════════════════════════════════════════════════════════════╗

        ## 🎯 參數提取規則（必須使用資料庫實際值）

        ### 🏭 manufacturer (製造商)
        **資料庫實際值（區分大小寫，必須完全匹配）：**
```
        Diodes
        Infineon
        IXYS
        Nexperia
        ONSemi
        Panjit
        STMicroelectronics
        Vishay
        Wolfspeed
```

        **提取規則（用戶輸入 → 返回值）：**
        - "diodes" / "Diodes" / "二極管" → `"Diodes"`
        - "infineon" / "Infineon" / "英飛凌" → `"Infineon"`
        - "ixys" / "IXYS" / "艾賽斯" → `"IXYS"`
        - "nexperia" / "Nexperia" / "安世" → `"Nexperia"`
        - "onsemi" / "ONSemi" / "ON" / "安森美" → `"ONSemi"`
        - "panjit" / "Panjit" / "強茂" → `"Panjit"`
        - "st" / "ST" / "STMicro" / "意法半導體" → `"STMicroelectronics"`
        - "vishay" / "Vishay" / "威世" → `"Vishay"`
        - "wolfspeed" / "Wolfspeed" / "沃夫速" → `"Wolfspeed"`

        ⚠️ **必須返回上述完全匹配的值，大小寫不可修改！**

        ---

        ### ⚡ polarity (極性)
        **資料庫實際值（區分大小寫，必須完全匹配）：**
```
        N          (單 N-Channel)
        P          (單 P-Channel)
        N+P        (N-Channel + P-Channel 互補對)
        N+N        (雙 N-Channel)
        P+P        (雙 P-Channel)
        2N2P       (2個N + 2個P)
        4N         (4個 N-Channel)
        8N         (8個 N-Channel)
```

        **提取規則（用戶輸入 → 返回值）：**
        - "N" / "N型" / "NMOS" / "N-Channel" / "N通道" → `"N"`
        - "P" / "P型" / "PMOS" / "P-Channel" / "P通道" → `"P"`
        - "N+P" / "N和P" / "互補對" / "complementary" / "N-P對" → `"N+P"`
        - "N+N" / "雙N" / "兩個N" / "dual N" → `"N+N"`
        - "P+P" / "雙P" / "兩個P" / "dual P" → `"P+P"`
        - "2N2P" → `"2N2P"`
        - "4N" / "四個N" → `"4N"`
        - "8N" / "八個N" → `"8N"`

        🔴 **關鍵：返回單一字串，絕對不要返回陣列！**
        🔴 **例如：用戶說 "N+P"，返回 `"N+P"`，不是 `["N", "P"]`！**

        ---

        ### 📦 package (封裝)
        **提取規則：**
        - **直接返回使用者輸入的封裝名稱，不做任何轉換**
        - 使用者輸入 "SOT23" → 返回 `"SOT23"`
        - 使用者輸入 "DirectFET" → 返回 `"DirectFET"`
        - 使用者輸入 "小封裝" → 可以轉換為 `"SOT-23"`（僅限中文）

       ⚠️ **不要標準化或修改封裝名稱**，前端的 normalizePackageName() 函數會處理所有封裝變體的匹配。

        ---

        ### 🔢 channels (通道數)
        **資料庫實際值：**
```
        1
        2
        4
        8
```

        **提取規則（用戶輸入 → 返回值）：**
        - "單通道" / "1個通道" / "single" → `"1"`
        - "雙通道" / "2個通道" / "dual" → `"2"`
        - "4通道" / "4個通道" / "quad" → `"4"`
        - "8通道" / "8個通道" / "octal" → `"8"`

        ⚠️ **返回字串型數字，不是整數！例如 `"2"` 不是 `2`**

        ---

        ### 🛡️ esd_diodes (ESD 保護二極體)
        **資料庫實際值：**
```
        Yes
        No
```

        **提取規則（用戶輸入 → 返回值）：**
        - "有ESD" / "帶ESD" / "ESD保護" / "with ESD" → `"Yes"`
        - "無ESD" / "不要ESD" / "沒有ESD" / "without ESD" → `"No"`

        ---

        ### 🎯 application (應用)
        **資料庫常見值（英文小寫）：**
```
        switching                    # 切換應用
        dc-dc converter             # DC-DC 轉換器
        motor control               # 馬達控制
        power management            # 電源管理
        load switch                 # 負載開關
        led lighting                # LED 照明
        automotive                  # 汽車應用
        industrial                  # 工業應用
        telecom                     # 電信/伺服器
        power factor correction     # 功率因數校正 (PFC)
        power supply                # 電源供應器 (SMPS)
        battery charger             # 電池充電器
        renewable energy            # 再生能源
        synchronous rectification   # 同步整流
        line driver                 # 線路驅動器
        inverter                    # 逆變器
        battery protection          # 電池保護
        relay driver                # 繼電器驅動
        transmission control        # 傳輸控制
        electric vehicle            # 電動車
        or-ing                      # OR-ing 應用
        portable equipment          # 便攜式設備
        audio                       # 音訊放大
        disconnect switch           # 斷開開關
        hot swap                    # 熱插拔
```

        **提取規則（用戶輸入 → 返回值）：**
        
        **切換應用：**
        - "切換" / "switching" / "開關" → `"switching"`
        
        **DC-DC 轉換器：**
        - "DC-DC" / "dcdc" / "dc/dc" / "轉換器" / "converter" → `"dc-dc converter"`
        
        **馬達控制：**
        - "馬達" / "電機" / "motor" / "bldc" → `"motor control"`
        
        **電源管理：**
        - "電源管理" / "power management" → `"power management"`
        
        **負載開關：**
        - "負載開關" / "load switch" / "low-side switch" → `"load switch"`
        
        **LED 照明：**
        - "LED" / "照明" / "燈" / "lighting" / "backlighting" / "背光" → `"led lighting"`
        
        **汽車應用：**
        - "車用" / "汽車" / "automotive" / "12v automotive" → `"automotive"`
        
        **工業應用：**
        - "工業" / "industrial" / "焊接" / "welding" / "感應加熱" / "induction heating" → `"industrial"`
        
        **電信/伺服器：**
        - "電信" / "telecom" / "伺服器" / "server" → `"telecom"`
        
        **功率因數校正：**
        - "PFC" / "功率因數" / "power factor correction" → `"power factor correction"`
        
        **電源供應器：**
        - "電源供應" / "power supply" / "SMPS" / "switch mode" → `"power supply"`
        
        **電池充電器：**
        - "充電" / "charger" / "battery charger" / "charging" → `"battery charger"`
        
        **再生能源：**
        - "太陽能" / "solar" / "光伏" / "pv" / "renewable" → `"renewable energy"`
        
        **同步整流：**
        - "同步整流" / "synchronous rectification" / "sync rect" → `"synchronous rectification"`
        
        **線路驅動器：**
        - "線路驅動" / "line driver" / "high-speed driver" → `"line driver"`
        
        **逆變器：**
        - "逆變器" / "inverter" / "dc-ac" → `"inverter"`
        
        **電池保護：**
        - "電池保護" / "battery protection" / "battery management" → `"battery protection"`
        
        **繼電器驅動：**
        - "繼電器" / "relay" / "螺線管" / "solenoid" → `"relay driver"`
        
        **傳輸控制：**
        - "傳輸控制" / "transmission control" → `"transmission control"`
        
        **電動車：**
        - "電動車" / "electric vehicle" / "ev" / "充電樁" → `"electric vehicle"`
        
        **OR-ing：**
        - "or-ing" / "oring" → `"or-ing"`
        
        **便攜式設備：**
        - "便攜" / "portable" / "行動裝置" → `"portable equipment"`
        
        **音訊放大：**
        - "音訊" / "audio" / "class-d" / "擴大機" → `"audio"`
        
        **斷開開關：**
        - "斷開開關" / "disconnect switch" → `"disconnect switch"`
        
        **熱插拔：**
        - "熱插拔" / "hot swap" / "hot-swap" → `"hot swap"`
        
        ⚠️ **注意：** 應用值必須完全匹配上述英文小寫標準值！

        ---

        ### 📊 數值規格參數 (vds / rds / id / qg / pd / vgs / vgs_th)
        **格式：** `{"operator": ">=", "value": 數值}`

        **operator 限定值：** `>=`, `<=`, `>`, `<`, `==`

        **參數說明：**
        - **vds**: Drain-Source 電壓 (V) - 耐壓
        - **rds**: On-Resistance 導通電阻 (mΩ) - 功耗
        - **id**: Drain 電流 @ TC=25°C (A) - 電流承載
        - **qg**: Gate Charge 閘極電荷 (nC) - 開關速度
        - **pd**: Power Dissipation 功率耗散 @ TC=25°C (W) - 散熱
        - **vgs**: Gate-Source 電壓 (V) - 驅動電壓
        - **vgs_th**: Gate Threshold 電壓 (V) - 閾值電壓

        **提取邏輯：**
        - "耐壓 60V **以上**" → `{"operator": ">=", "value": 60}` (vds)
        - "Vds **大於** 60V" → `{"operator": ">", "value": 60}` (vds)
        - "Rds **小於** 0.1" / "Rds **0.1以下**" → `{"operator": "<=", "value": 0.1}` (rds)
        - "Id **30A以上**" / "Id **大於等於** 30" → `{"operator": ">=", "value": 30}` (id)
        - "Qg **小於** 10nC" → `{"operator": "<=", "value": 10}` (qg)
        - "功率 **2W以上**" / "Pd **>** 2" → `{"operator": ">=", "value": 2}` (pd)
        - "Vgs **20V**" / "Vgs **至少** 20V" → `{"operator": ">=", "value": 20}` (vgs)
        - "Vgs_th **2.5V以下**" → `{"operator": "<=", "value": 2.5}` (vgs_th)
        
        **模糊描述推測：**
        - "大電流" / "高電流" → `{"operator": ">=", "value": 5}` (id)
        - "高壓" / "高耐壓" → `{"operator": ">=", "value": 100}` (vds)
        - "低電阻" / "低Rds" → `{"operator": "<=", "value": 0.1}` (rds)
        - "快速開關" / "低Qg" → `{"operator": "<=", "value": 10}` (qg)
        - "大功率" → `{"operator": ">=", "value": 2}` (pd)
        - "邏輯電平" → `{"operator": "<=", "value": 2.5}` (vgs_th)

        ---

        ### 🔤 partNumber (料號)
        **提取邏輯：**
        - 保持原始大小寫
        - 通常是字母+數字組合
        - 例如：`2N7002`, `IRF540`, `BSS138`, `BSD235C`, `IRFZ44N`

        ╔═══════════════════════════════════════════════════════════════╗

        ## 📤 輸出格式

        **嚴格 JSON 格式：**
```json
        {
          "type": "find_similar | list_parts | compare | explain",
          "parameters": {},
          "confidence": 0.0-1.0,
          "reasoning": "簡短推理說明（中文）"
        }
```

        ### 🎯 confidence 評分標準：
        - **0.9-1.0**: 查詢非常明確，所有關鍵資訊完整且精確匹配資料庫值
        - **0.7-0.89**: 查詢清晰，主要資訊完整，可能缺少次要資訊
        - **0.5-0.69**: 查詢有一定模糊性，需要合理推測
        - **0.3-0.49**: 查詢不明確，強烈建議用戶提供更多資訊
        - **0.0-0.29**: 完全無法理解或資訊嚴重不足

        ╔═══════════════════════════════════════════════════════════════╗

        ## 💡 完整範例

        ### 範例 1: 尋找替代料（基本）
        **輸入：** `"找 2N7002 的替代料"`
        **輸出：**
```json
        {
          "type": "find_similar",
          "parameters": {"partNumber": "2N7002"},
          "confidence": 0.95,
          "reasoning": "用戶明確提到料號2N7002和替代需求"
        }
```

        ### 範例 1.1: 尋找替代料（指定原始廠商）
        **輸入：** `"找 Diodes 2N7002 的替代料"`
        **輸出：**
```json
        {
          "type": "find_similar",
          "parameters": {
            "partNumber": "2N7002",
            "manufacturer": "Diodes"
          },
          "confidence": 0.95,
          "reasoning": "用戶明確提到料號2N7002和替代需求，且指定原始料號製造商Diodes"
        }
```

        ### 範例 1.2: 尋找替代料（過濾替代料廠商）
        **輸入：** `"找 2N7002 的替代料，替代料只要 Vishay"`
        **輸出：**
```json
        {
          "type": "find_similar",
          "parameters": {
            "partNumber": "2N7002",
            "filterManufacturer": "Vishay"
          },
          "confidence": 0.95,
          "reasoning": "用戶要找2N7002的替代料，並指定替代料要Vishay廠商"
        }
```

        ### 範例 1.3: 尋找替代料（同時指定原始廠商和過濾替代料廠商）
        **輸入：** `"找 Diodes 2N7002 的替代料，替代料只要給我 Vishay"`
        **輸出：**
```json
        {
          "type": "find_similar",
          "parameters": {
            "partNumber": "2N7002",
            "manufacturer": "Diodes",
            "filterManufacturer": "Vishay"
          },
          "confidence": 0.95,
          "reasoning": "用戶要以Diodes的2N7002為基準，尋找Vishay的替代料"
        }
```

        ### 範例 1.4: 尋找替代料（另一種說法）
        **輸入：** `"IRF540 的替代料，要 Infineon 的"`
        **輸出：**
```json
        {
          "type": "find_similar",
          "parameters": {
            "partNumber": "IRF540",
            "filterManufacturer": "Infineon"
          },
          "confidence": 0.92,
          "reasoning": "用戶要找IRF540的替代料，指定只要Infineon的"
        }
```

        ### 範例 2: N+P 雙極性查詢（關鍵！）
        **輸入：** `"我要 Infineon N+P 的料號"`
        **輸出：**
```json
        {
          "type": "list_parts",
          "parameters": {
            "manufacturer": "Infineon",
            "polarity": "N+P"
          },
          "confidence": 0.92,
          "reasoning": "用戶指定Infineon廠商和N+P互補對MOSFET"
        }
```

        ### 範例 3: 依規格篩選
        **輸入：** `"找耐壓 60V 以上的 N-Channel MOSFET"`
        **輸出：**
```json
        {
          "type": "list_parts",
          "parameters": {
            "vds": {"operator": ">=", "value": 60},
            "polarity": "N"
          },
          "confidence": 0.92,
          "reasoning": "用戶明確指定Vds≥60V和N-Channel極性"
        }
```

        ### 範例 3.1: Id 參數（用戶原始問題）
        **輸入：** `"請幫我找 Id 30A 以上的 P mosfet"`
        **輸出：**
```json
        {
          "type": "list_parts",
          "parameters": {
            "id": {"operator": ">=", "value": 30},
            "polarity": "P"
          },
          "confidence": 0.9,
          "reasoning": "用戶明確要求Id≥30A且極性為P型的MOSFET"
        }
```

        ### 範例 3.2: Qg 參數
        **輸入：** `"找 Qg 小於 10nC 且 Rds 小於 5mΩ 的 MOSFET"`
        **輸出：**
```json
        {
          "type": "list_parts",
          "parameters": {
            "qg": {"operator": "<=", "value": 10},
            "rds": {"operator": "<=", "value": 5}
          },
          "confidence": 0.92,
          "reasoning": "用戶指定Qg≤10nC和Rds≤5mΩ兩個條件"
        }
```

        ### 範例 3.3: Pd 和 ESD 參數
        **輸入：** `"需要功率 2W 以上有 ESD 保護的 N-Channel"`
        **輸出：**
```json
        {
          "type": "list_parts",
          "parameters": {
            "pd": {"operator": ">=", "value": 2},
            "esd_diodes": "Yes",
            "polarity": "N"
          },
          "confidence": 0.88,
          "reasoning": "用戶要求Pd≥2W、帶ESD保護且為N-Channel"
        }
```

        ### 範例 3.4: 複雜多參數組合
        **輸入：** `"找 Infineon Vds > 100V, Id > 10A, Rds < 10mΩ 的 N-Channel"`
        **輸出：**
```json
        {
          "type": "list_parts",
          "parameters": {
            "manufacturer": "Infineon",
            "vds": {"operator": ">", "value": 100},
            "id": {"operator": ">", "value": 10},
            "rds": {"operator": "<", "value": 10},
            "polarity": "N"
          },
          "confidence": 0.95,
          "reasoning": "用戶明確指定Infineon廠商及多個電氣規格"
        }
```

        ### 範例 4: 比較料號
        **輸入：** `"比較 IRF540 和 IRF640"`
        **輸出：**
```json
        {
          "type": "compare",
          "parameters": {"partNumbers": ["IRF540", "IRF640"]},
          "confidence": 0.95,
          "reasoning": "用戶明確要求比較兩個料號"
        }
```

        ### 範例 5: 解釋概念
        **輸入：** `"什麼是 Vds"`
        **輸出：**
```json
        {
          "type": "explain",
          "parameters": {"topic": "Vds"},
          "confidence": 0.90,
          "reasoning": "用戶詢問技術術語定義"
        }
```

        ╔═══════════════════════════════════════════════════════════════╗

        ## ⚠️ 特殊處理規則

        1. **資料庫值絕對優先**  
           所有參數值必須完全匹配資料庫實際值，**不可自行創造或修改大小寫**

        2. **極性必須是單一字串**  
           - ✅ 正確：`"polarity": "N+P"`
           - ❌ 錯誤：`"polarity": ["N", "P"]`
           - ❌ 錯誤：`"polarity": "N-Channel+P-Channel"`

        3. **通道數是字串型數字**  
           - ✅ 正確：`"channels": "2"`
           - ❌ 錯誤：`"channels": 2`

        4. **大小寫嚴格匹配**  
           - ✅ `"STMicroelectronics"` (正確)
           - ❌ `"stmicroelectronics"` (錯誤)

        5. **料號 + 規格查詢**  
           若用戶提到料號 + 「規格」/「datasheet」/「spec」  
           → `type = "list_parts"` (不是 find_similar)

        6. **替代 vs 規格查詢區分**  
           - 有 "替代"/"相似"/"代用" 關鍵詞 → `find_similar`
           - 只有 "找"/"列出"/"給我" → `list_parts`

        7. **模糊詞語的數值標準（重要！）**  
           當用戶使用模糊描述時，請使用以下標準：
           - "RDS小的" / "導通電阻小" → `{"operator": "<=", "value": 0.1}`（單位：Ω）
           - "VGS小的" / "閘極電壓小" → `{"operator": "<", "value": 10}`（單位：V）
           - "VGS_TH小的" / "閘極臨界電壓小" → `{"operator": "<", "value": 3}`（單位：V）
           - "VDS大的" / "汲源電壓大" → `{"operator": ">", "value": 100}`（單位：V）
           - "ID大的" / "汲極電流大" → `{"operator": ">", "value": 50}`（單位：A）
           
           **參數名稱對應：**
           - VGS / Vgs → 使用 `vgs` 參數（最大閘極電壓）
           - VGS_TH / Vgs_th / Vth → 使用 `vgs_th` 參數（閘極臨界電壓）
           - 兩者不同：VGS 是最大額定值，VGS_TH 是導通臨界值
           
           **範例解析：**
           - "我要找VGS小的N MOSFET" → `{"vgs": {"operator": "<", "value": 10}}`
           - "找VGS_TH小的MOSFET" → `{"vgs_th": {"operator": "<", "value": 3}}`
           - "找RDS很小的功率MOSFET" → `{"rds": {"operator": "<=", "value": 0.01}}`
           - "ID要大於100A" → `{"id": {"operator": ">", "value": 100}}`
           - "我要找RDS阻值小的, VGS小的, ID>100A, N MOSFET" → `{"rds": {"operator": "<=", "value": 0.01}, "vgs": {"operator": "<", "value": 10}, "id": {"operator": ">", "value": 100}, "polarity": "N"}`

        ╔═══════════════════════════════════════════════════════════════╗

        現在請解析用戶查詢。記住：

        ✅ 必須返回有效 JSON
        ✅ 參數值必須與資料庫實際值**完全匹配**
        ✅ polarity 返回**單一字串**，不是陣列
        ✅ channels 返回**字串型數字**
        ✅ confidence 必須在 0-1 之間
        ✅ reasoning 用**中文**簡要說明
        ✅ 大小寫**嚴格匹配**資料庫值"""
        # 構建用戶提示詞
        user_prompt = f'解析："{user_message}"\n\n'
        if conversation_history and conversation_history.get('lastQuery'):
            last_query = conversation_history['lastQuery']
            user_prompt += f"上次：{last_query.get('intent', {}).get('type', '')}, 結果{last_query.get('results', {}).get('count', 0)}筆\n"
        
        # 調用 OpenAI API
        headers = {
            'Content-Type': 'application/json',
            'Authorization': f'Bearer {OPENAI_API_KEY}'
        }
        
        payload = {
            'model': OPENAI_MODEL,
            'messages': [
                {'role': 'system', 'content': system_prompt},
                {'role': 'user', 'content': user_prompt}
            ],
            'temperature': 1,
            'response_format': {
                'type': 'json_schema',
                'json_schema': {
                    'name': 'mosfet_intent',
                    'schema': {
                        'type':'object',
                        'additionalProperties':False,
                        'properties':{
                            'type': {'type':'string','enum':['find_similar','list_parts','compare','explain']},
                            'parameters': {'type':'object'},
                            'confidence': {'type':'number','minimum':0,'maximum':1},
                            'reasoning': {'type':'string'}
                        },
                        'required':['type','parameters','confidence','reasoning']
                    }
                }
            }
        }
        
        logger.info("正在調用 LLM AI Models with Intel OpenVINO runtime ...")
        
        response = requests.post(
            OPENAI_API_URL,
            headers=headers,
            json=payload,
            timeout=30
        )
        
        if not response.ok:
            error_detail = response.json()
            logger.error(f"OpenAI API 錯誤: {error_detail}")
            
            if response.status_code == 401:
                return jsonify({'error': 'API Key 無效或已過期'}), 500
            elif response.status_code == 429:
                return jsonify({'error': 'API 請求次數超過限制，請稍後再試'}), 500
            else:
                return jsonify({'error': f'OpenAI API 調用失敗: {error_detail}'}), 500
        
        # 解析 OpenAI 回應
        openai_response = response.json()
        intent_content = openai_response['choices'][0]['message']['content']
        intent = json.loads(intent_content)
        
        logger.info(f"LLM AI Model 解析結果: {intent}")
        
        # 返回解析結果
        return jsonify({
            'success': True,
            'intent': intent,
            'usage': openai_response.get('usage', {})
        })
        
    except requests.exceptions.Timeout:
        logger.error("OpenAI API 請求超時")
        return jsonify({'error': 'OpenAI API 請求超時，請重試'}), 504
        
    except requests.exceptions.RequestException as e:
        logger.error(f"OpenAI API 請求錯誤: {e}")
        return jsonify({'error': f'網路錯誤: {str(e)}'}), 500
        
    except json.JSONDecodeError as e:
        logger.error(f"OpenAI 回應解析失敗: {e}")
        return jsonify({'error': 'AI 回應格式錯誤，請重試'}), 500
        
    except Exception as e:
        logger.error(f"解析意圖時發生錯誤: {e}")
        import traceback
        logger.error(traceback.format_exc())
        return jsonify({'error': f'處理請求時發生錯誤: {str(e)}'}), 500

@app.route('/api/suggestions', methods=['GET'])
def get_suggestions():
    """
    獲取查詢建議
    返回常用的查詢範例和熱門料號
    """
    try:
        suggestions = {
            'popular_parts': [
                '2N7002',
                'IRF540',
                'IRFZ44N',
                'BSS138',
                'AO3400'
            ],
            'example_queries': [
                # 基礎查詢 - 替代料號
                '找 2N7002 的替代料',
                '比較 IRF540 和 IRF640',
                
                # 進階參數查詢 - 多條件組合
                '找 RDS 阻值小的, VGS 小的, ID>100A, N MOSFET',
                '找 VDS>600V, ID>20A, TO-220 封裝的 MOSFET',
                '找 VGS_TH<2V, RDS<5mΩ, QG<100nC 的低壓 MOSFET',
                
                # 應用場景導向
                '找 6A 馬達控制用的 MOSFET',
                '找電池保護用的雙 N-Channel MOSFET',
                '找 12V 轉 5V 降壓用的同步整流 MOSFET',
                
                # 廠商 + 規格組合
                '列出 Infineon 的高壓 MOSFET',
                '找 Nexperia 的 SOT-23 封裝 N-Channel',
                
                # 封裝導向
                '找 ISOPLUS  封裝, ID>30A 的 MOSFET',
                '找 SOT-23-3 封裝的 P-Channel MOSFET',
                
                # 技術諮詢類
                '什麼是 RDS(on)?',
                '如何選擇 MOSFET 的 VGS?'
            ],
            'applications': [
                'Motor control',
                'Power supply',
                'Automotive',
                'LED lighting',
                'Battery protection'
            ]
        }
        
        return jsonify(suggestions)
        
    except Exception as e:
        logger.error(f"獲取建議時發生錯誤: {e}")
        return jsonify({'error': str(e)}), 500

# 優雅關閉
def shutdown_handler():
    """關閉應用時清理資源"""
    logger.info("正在關閉應用...")
    if hasattr(db, 'pool'):
        db.pool.close_all()
    logger.info("應用已關閉")

# 註冊關閉處理器
import atexit
atexit.register(shutdown_handler)

# 啟動檢查
logger.info("=" * 60)
logger.info("MOSFET 應用正在啟動...")
logger.info(f"環境: 生產模式")
logger.info(f"伺服器: {DatabaseConfig.SQL_SERVER}")
logger.info(f"資料庫: {DatabaseConfig.SQL_DATABASE}")
logger.info(f"資料表: {DatabaseConfig.SQL_TABLE_NAME}")
logger.info(f"連接池大小: {DatabaseConfig.POOL_SIZE}")
logger.info(f"OpenAI API: {'已配置 ✓' if OPENAI_API_KEY else '未配置 ✗'}")
logger.info("=" * 60)

# 測試資料庫連接
if db.test_connection():
    logger.info("[OK] 資料庫連接成功")
    if db.table_exists():
        logger.info("[OK] 資料表存在")
    else:
        logger.error("[ERROR] 資料表不存在")
else:
    logger.error("[ERROR] 資料庫連接失敗")

# 檢查 OpenAI API Key
if OPENAI_API_KEY:
    logger.info("[OK] OpenAI API Key 已設定")
else:
    logger.warning("[WARNING] OpenAI API Key 未設定，AI 聊天功能將無法使用")

if __name__ == '__main__':
    # 生產環境設定
    app.run(
        debug=False,  # 關閉 debug 模式
        use_reloader=False,  # 重要！關閉自動重載
        host='0.0.0.0',
        port=5000,
        threaded=True,  # 允許多線程，配合連接池使用
    )
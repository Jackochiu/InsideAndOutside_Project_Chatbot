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

# 設置日誌
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler('mosfet_app.log'),
        logging.StreamHandler(sys.stdout)
    ]
)
logger = logging.getLogger(__name__)

app = Flask(__name__)
CORS(app)

class DatabaseConfig:
    SQL_SERVER = "127.0.0.1"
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
            
            logger.info(f"搜索零件: {part_number}, 指定製造商: {selected_manufacturer}")
            logger.info(f"完整 filters: {filters}")
            
            if not part_number:
                return {'data': [], 'count': 0, 'columns': [], 'reason': 'no_input'}
            
            
            # 確認表是否存在
            if not self.table_exists():
                logger.error(f"資料表 {DatabaseConfig.SQL_TABLE_NAME} 不存在！")
                return {'data': [], 'count': 0, 'columns': [], 'error': '資料表不存在', 'reason': 'table_not_found'}
            
            def _search(conn):
                cursor = conn.cursor()
                
                # 如果有指定製造商，則精確匹配料號和製造商
                if selected_manufacturer:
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
                    cursor.close()
                    return {'data': [], 'count': 0, 'columns': [], 'searched_part': part_number, 'reason': 'no_match'}
                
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
                     
                    # 將特殊符號和空格替換為 % 來做模糊匹配
                    # 例如：PowerFLAT™ 5x6 → PowerFLAT%5x6
                    # 例如：TO-220AB → TO%220AB
                    # package_pattern = package_case.replace('™', '%').replace('®', '%').replace(' ', '%')
                    # package_pattern = f"%{package_case.replace('™', '').replace('®', '').replace(' ', '%')}%"
                    
                    # 標準化封裝名稱：移除特殊符號、空格、連字符、底線，並轉換為小寫
                    #pattern_core = (
                    #    package_case
                    #    .lower()
                    #    .replace('™', '')
                    #    .replace('®', '')
                    #    .replace('Ⓡ', '')  # <--- 加這個！
                    #    .replace('-', '')
                    #    .replace('_', '')
                    #    .replace(' ', '')
                    #)
                    
                    #print(f"[Debug] pattern_core: '{pattern_core}'")
                    #package_pattern = f"%{pattern_core}%"
                    
                    # ===== 添加調試輸出 =====
                    #print(f"標準化後的封裝: '{pattern_core}'")
                    #print(f"查詢模式: '{package_pattern}'")
                    #alt_query = f"""
                    #SELECT * FROM {DatabaseConfig.SQL_TABLE_NAME} 
                    #WHERE Transistor_Polarity = ? 
                    #AND Package_Case LIKE ?
                    #AND Number_of_Channels = ?
                    #AND Partnumber <> ?
                    #"""
    
                    # 使用 SQL 內建函數進行相同的標準化處理
                    #alt_query = f"""
                    #SELECT * FROM {DatabaseConfig.SQL_TABLE_NAME}
                    #WHERE Transistor_Polarity = ?
                    #AND Number_of_Channels = ?
                    #AND LOWER(LTRIM(RTRIM(Partnumber))) <> LOWER(LTRIM(RTRIM(?)))
                    #AND LOWER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(Package_Case, '™', ''), '®', ''), 'Ⓡ', ''), '-', ''), '_', ''), ' ', '')) LIKE ?
                    #"""
                    
                    # 使用 SQL 內建函數進行相同的標準化處理
                    alt_query = f"""
                    SELECT * FROM {DatabaseConfig.SQL_TABLE_NAME}
                    WHERE Transistor_Polarity = ?
                    AND Number_of_Channels = ?
                    AND LOWER(LTRIM(RTRIM(Partnumber))) <> LOWER(LTRIM(RTRIM(?)))
                    """
    
                    # ===== 查詢前調試 =====
                    print(f"\n執行替代品查詢:")
                    print(f"  Transistor_Polarity = {exact_match.get('Transistor_Polarity', '')}")
                    print(f"  Number_of_Channels = {exact_match.get('Number_of_Channels', '1')}")
                    print(f"  排除 Partnumber = {exact_match.get('Partnumber', '')}")
                    # print(f"  Package 模式 = {package_pattern}")

                    cursor.execute(alt_query, (
                        exact_match.get('Transistor_Polarity', ''),
                        exact_match.get('Number_of_Channels', '1'),
                        exact_match.get('Partnumber', ''),
                    ))
                    
                    alt_results = cursor.fetchall()
                    # ===== 查詢後調試 =====
                    print(f"找到 {len(alt_results)} 個替代品")
                    
                    # 在找到 0 個替代品後，加入這個測試
                    if len(alt_results) == 0:
                        # 測試 SQL 的 REPLACE 函數處理結果
                        test_query = f"""
                        SELECT 
                            Partnumber,
                            Package_Case,
                            LOWER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(Package_Case, '™', ''), '®', ''), 'Ⓡ', ''), '-', ''), '_', ''), ' ', '')) as Processed_Package,
                            CASE 
                                WHEN LOWER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(Package_Case, '™', ''), '®', ''), 'Ⓡ', ''), '-', ''), '_', ''), ' ', '')) LIKE ? 
                                THEN 'MATCH' 
                                ELSE 'NO_MATCH' 
                            END as Match_Result
                        FROM {DatabaseConfig.SQL_TABLE_NAME}
                        WHERE Partnumber IN ('DMC2058UDVW-13', 'DMC2058UDVW-7')
                        """
    
                        cursor.execute(test_query, (package_pattern,))
                        test_results = cursor.fetchall()
    
                        print("\n===== SQL REPLACE 測試結果 =====")
                        for row in test_results:
                            print(f"料號: {row[0]}")
                            print(f"原始封裝: '{row[1]}'")
                            print(f"處理後封裝: '{row[2]}'") # SQL REPLACE 處理的結果
                            print(f"匹配結果: {row[3]}")
                            print(f"預期模式: '{package_pattern}'")  # Python 處理的結果
                            print("---")
                    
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
                
                    cursor.close()
                    # return {'data': data, 'count': len(data), 'columns': columns, 'searched_part': part_number}
                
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
                        for alt in alternatives_data:
                            if alt.get('Partnumber') != exact_match.get('Partnumber'):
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
logger.info("=" * 60)

# 測試資料庫連接
if db.test_connection():
    logger.info("✅ 資料庫連接成功")
    if db.table_exists():
        logger.info("✅ 資料表存在")
    else:
        logger.error("❌ 資料表不存在")
else:
    logger.error("❌ 資料庫連接失敗")

if __name__ == '__main__':
    # 生產環境設定
    app.run(
        debug=False,  # 關閉 debug 模式
        use_reloader=False,  # 重要！關閉自動重載
        host='0.0.0.0',
        port=5000,
        threaded=True,  # 允許多線程，配合連接池使用
    )
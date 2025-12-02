// static/chatbot.js — 完整版本（含所有改進）
// 主要功能：
// 1. AI 意圖解析
// 2. 替代料查詢（含相似度評分）
// 3. 料號比較（含兼容性檢查）
// 4. 規格篩選
// 5. Excel 導出
// 6. 智能視覺化

class MOSFETChatbot {
    constructor() {
        this.apiUrl = '/api';
        
        this.conversationHistory = [];
        this.lastQuery = null;
        this.lastResults = null;
        this.currentDisplayData = null; // 存儲當前顯示的數據供導出
        this.similarityThreshold = 60;
        this.packageNormalizationMap = this.createPackageNormalizationMap();
        this._packageLookupMap = null;
        
        this.initializeApp();
        this.loadSuggestions(); // 載入建議範例
    }

    // ✅ 調用後端 API 解析意圖
    async parseIntent(message) {
        let requestBody = { message: message };
        
        // 包含上次查詢的上下文
        if (this.lastQuery) {
            requestBody.conversationHistory = { lastQuery: this.lastQuery };
        }

        try {
            console.log('發送到後端解析:', requestBody);
            
            const response = await fetch(`${this.apiUrl}/parse-intent`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(requestBody)
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || `後端 API 失敗 (${response.status})`);
            }

            const data = await response.json();
            
            if (!data.success) {
                throw new Error(data.error || 'AI 解析失敗');
            }
            
            const intent = data.intent;
            console.log('後端解析結果:', intent);

            // 若模型誤判為 explain，但句子像「品牌+料號+規格」
            if (intent.type === 'explain' && /(?:diodes|st|onsemi|vishay|infineon|nexperia|panjit)\b.*\b[0-9a-z-]{3,}\b.*(規格|datasheet|spec)/i.test(message)) {
                intent.type = 'list_parts';
                intent.parameters = { ...(intent.parameters||{}), inferred_from: 'heuristic' };
            }

            return intent;
            
        } catch (error) {
            console.error('解析意圖時發生錯誤:', error);
            
            // 更友好的錯誤訊息
            if (error.message.includes('Failed to fetch')) {
                throw new Error('無法連接到伺服器，請檢查網路連接');
            } else if (error.message.includes('API Key')) {
                throw new Error('系統配置錯誤，請聯繫管理員');
            } else {
                throw new Error(`AI 解析失敗：${error.message}`);
            }
        }
    }

    async sendMessage(message) {
        document.getElementById('suggestions')?.setAttribute('style', 'display:none');
        this.addUserMessage(message);
        this.showTyping();
        this.setInputEnabled(false);

        try {
            // ✅ 使用後端解析意圖
            const intent = await this.parseIntent(message);
            
            // ✅ 改進的防呆機制：信心度低於 0.5 時給出友善提示
            if (intent.confidence < 0.5) {
                const friendlyMessage = `
                    <div class="alert alert-info" style="background: linear-gradient(135deg, #0071c5 0%, #005a9e 100%); color: white; border: none; border-radius: 12px; padding: 20px; margin: 10px 0; box-shadow: 0 4px 15px rgba(0, 113, 197, 0.3);">
                        <div style="display: flex; align-items: start; gap: 15px;">
                            <i class="fas fa-robot" style="font-size: 2rem; margin-top: 5px;"></i>
                            <div>
                                <h5 style="margin: 0 0 10px 0; font-weight: 600;">🤖 MOSFET 專業查詢助手</h5>
                                <p style="margin: 0 0 15px 0; opacity: 0.95;">
                                    您好！我是專門用來協助查詢 <strong>MOSFET 元件規格</strong>的 AI 機器人。
                                </p>
                                <div style="background: rgba(255,255,255,0.15); padding: 12px; border-radius: 8px; margin-bottom: 12px;">
                                    <p style="margin: 0; font-size: 0.9rem; opacity: 0.9;">
                                        您的問題：「${this.esc(message)}」似乎不在我的專業範圍內。
                                    </p>
                                </div>
                                <p style="margin: 0 0 8px 0; font-weight: 600;">💡 我可以協助您：</p>
                                <ul style="margin: 0; padding-left: 20px; opacity: 0.95;">
                                    <li>查詢 MOSFET 料號規格（如：2N7002、IRF540）</li>
                                    <li>尋找替代料件</li>
                                    <li>比較不同料號的參數</li>
                                    <li>解釋 MOSFET 技術參數（Vds、Rds、Id、Vgs 等）</li>
                                    <li>根據應用需求篩選適合的元件</li>
                                </ul>
                                <p style="margin: 15px 0 0 0; font-size: 0.9rem; opacity: 0.9;">
                                    💬 請嘗試輸入 MOSFET 相關的查詢，或點擊下方的範例開始！
                                </p>
                            </div>
                        </div>
                    </div>
                `;
                throw new Error(friendlyMessage);
            }

            this.conversationHistory.push({ message, intent, timestamp: new Date() });

            // 查資料（保留原有）
            let results = await this.queryDatabase(intent);

            // ✅ 新增：檢查是否需要顯示廠商選單
            if (intent.type === 'find_similar' && results?.data?.length > 1 && !intent.parameters?.manufacturer) {
                // 檢查是否所有結果都是同一個料號
                const partNumbers = results.data.map(p => p.Partnumber?.toLowerCase());
                const uniquePartNumbers = [...new Set(partNumbers)];
                
                if (uniquePartNumbers.length === 1) {
                    // 所有結果都是同名料號，顯示廠商選單
                    this.hideTyping();
                    this.showManufacturerSelection(results.data, intent);
                    this.setInputEnabled(true);
                    return;
                }
            }

            // 若需要再做二次過濾（保留原有）
            if (intent.parameters?.needFilter && results?.data?.length) {
                results = this.filterResults({ parameters: { ...intent.parameters, sourceResults: results } });
            }

            const html = this.generateResponse(results, intent);
            this.addAssistantMessage(html);
        } catch (err) {
            console.error(err);
            // 如果錯誤訊息包含 HTML 標籤（友善提示），直接顯示；否則轉義後顯示
            const errorMessage = err.message || '發生未知錯誤';
            if (errorMessage.includes('<div') || errorMessage.includes('<p')) {
                this.addAssistantMessage(errorMessage);
            } else {
                this.addAssistantMessage(`<p class="text-danger">${this.esc(errorMessage)}</p>`);
            }
        } finally {
            this.hideTyping();
            this.setInputEnabled(true);
        }
    }

    // === ✨ 新增：智能判斷是否使用視覺化 ===
    shouldUseVisualization(intent, results) {
        if (intent.type === 'explain') return false;
        if (intent.type === 'compare') return true;
        
        // 3. 尋找替代料 → 根據數量決定
        if (intent.type === 'find_similar') {
            const count = results.data?.length || 0;
            return count >= 30; // 30 筆以上才用圖表
        }
        
        // 4. 規格篩選 → 根據數量和條件決定
        if (intent.type === 'list_parts') {
            const count = results.data?.length || 0;
            
            // 單一料號規格查詢 → 不需要圖表
            if (intent.parameters.partNumber && !intent.parameters.manufacturer) {
                return false;
            }
            
            // 大量資料 → 需要圖表
            return count >= 30;
        }
        
        return false;
    }

    // === 優化後的回應生成 ===
    generateResponse(results, intent) {
        // 判斷是否使用視覺化
        const useChart = this.shouldUseVisualization(intent, results);
        
        // 解釋概念（純文字）
        if (intent.type === 'explain') {
            return this.generateExplanation(intent.parameters.topic);
        }

        // 比較料號（必須用圖表）
        if (intent.type === 'compare') {
            return this.generateComparisonResponse(results);
        }

        // 尋找替代料
        if (intent.type === 'find_similar') {
            return this.generateSimilarResponse(results, intent, useChart);
        }

        // 一般查詢
        return this.generateListResponse(results, intent, useChart);
    }

    // === ✨ 新增：按廠商分組並限制筆數 ===
    groupByManufacturer(data, limitPerManufacturer = 20) {
        if (!data || data.length === 0) return [];
        
        // 按製造商分組
        const groupedByManufacturer = {};
        data.forEach(row => {
            const manufacturer = row.Manufacturer || '未知廠商';
            if (!groupedByManufacturer[manufacturer]) {
                groupedByManufacturer[manufacturer] = [];
            }
            groupedByManufacturer[manufacturer].push(row);
        });
        
        // 每個製造商取前 N 筆，並按製造商名稱排序
        const result = [];
        Object.keys(groupedByManufacturer).sort().forEach(manufacturer => {
            const items = groupedByManufacturer[manufacturer].slice(0, limitPerManufacturer);
            result.push(...items);
        });
        
        return result;
    }

    // === ✨ 新增：獲取廠商統計資訊 ===
    getManufacturerStats(data) {
        if (!data || data.length === 0) return [];
        
        const stats = {};
        data.forEach(row => {
            const manufacturer = row.Manufacturer || '未知廠商';
            stats[manufacturer] = (stats[manufacturer] || 0) + 1;
        });
        
        // 轉換為陣列並按數量排序
        return Object.entries(stats)
            .map(([manufacturer, count]) => ({ manufacturer, count }))
            .sort((a, b) => b.count - a.count);
    }

    // === 比較功能（帶視覺化）===
    generateComparisonResponse(results) {
        // ✅ 添加調試
        console.log('🔍 Compare results:', results);
        console.log('🔍 Parts data:', results?.data);
        
        if (!results?.data?.length || results.data.length < 2) {
            return `<div class="response-text"><p>無法進行比較，資料不足</p></div>`;
        }

        const parts = results.data.slice(0, 2);
        console.log('🔍 Selected parts:', parts);
        
        // ✅ 新增：比較前先檢查兼容性
        const compatibilityCheck = this.checkPartsCompatibility(parts[0], parts[1]);
        
        if (!compatibilityCheck.compatible) {
            this.currentDisplayData = { type: 'compare', data: parts };
            return `<div class="response-text">
                <div class="alert alert-warning" style="padding: 20px; background-color: #fff3cd; border-left: 4px solid #ffc107; border-radius: 8px; margin-bottom: 20px;">
                    <h4 style="color: #856404; margin-top: 0;">
                        <i class="fas fa-exclamation-triangle"></i> 規格差異過大，不建議比較
                    </h4>
                    <div style="margin-top: 15px; line-height: 1.8;">
                        ${compatibilityCheck.reasons.map(r => `<p><strong>• ${r}</strong></p>`).join('')}
                    </div>
                </div>
                
                <h4>📋 個別規格資訊</h4>
                ${this.genTable(parts)}
                
                <div style="margin-top: 20px; padding: 15px; background-color: #e7f3ff; border-radius: 8px;">
                    <p><strong>💡 建議：</strong>請選擇規格類型相近的料號進行比較，例如：</p>
                    <ul style="margin-top: 10px;">
                        <li>相同極性（都是 N-Channel 或都是 P-Channel）</li>
                        <li>相同通道數（都是單通道或都是雙通道）</li>
                    </ul>
                </div>
            </div>`;
        }
        
        // 兼容性通過，進行詳細比較
        this.currentDisplayData = { type: 'compare', data: parts };

        return `<div class="response-text">
            <h4>📊 料號比較分析</h4>
            ${this.generateComparisonChart(parts)}
            
            <h4>📋 詳細規格</h4>
            ${this.genTable(parts)}
            
            <h4>💡 選擇建議</h4>
            ${this.generateRecommendation(parts)}
        </div>`;
    }

    // === ✨ 新增：檢查料號兼容性 ===
    checkPartsCompatibility(part1, part2) {
        const reasons = [];
        
        // 檢查極性 (Transistor_Polarity)
        const polarity1 = String(part1.Transistor_Polarity || '').trim();
        const polarity2 = String(part2.Transistor_Polarity || '').trim();
        
        if (polarity1 && polarity2 && polarity1 !== polarity2) {
            reasons.push(`極性不同：<span style="color: #8b4513;">${part1.Partnumber}</span> 是 <strong>${polarity1}</strong>，<span style="color: #8b4513;">${part2.Partnumber}</span> 是 <strong>${polarity2}</strong>`);
        }
        
        // 檢查通道數 (Number_of_Channels)
        const channels1 = String(part1.Number_of_Channels || '').trim();
        const channels2 = String(part2.Number_of_Channels || '').trim();
        
        if (channels1 && channels2 && channels1 !== channels2) {
            const ch1Text = channels1 === '2' ? '雙通道 (Dual)' : '單通道 (Single)';
            const ch2Text = channels2 === '2' ? '雙通道 (Dual)' : '單通道 (Single)';
            reasons.push(`通道數不同：<span style="color: #8b4513;">${part1.Partnumber}</span> 是 <strong>${ch1Text}</strong>，<span style="color: #8b4513;">${part2.Partnumber}</span> 是 <strong>${ch2Text}</strong>`);
        }
        
        // 檢查通道配置（對於雙通道 MOSFET）
        if (channels1 === '2' && channels2 === '2') {
            const q1Polarity1 = this.getChannelPolarity(part1, 'Q1');
            const q2Polarity1 = this.getChannelPolarity(part1, 'Q2');
            const q1Polarity2 = this.getChannelPolarity(part2, 'Q1');
            const q2Polarity2 = this.getChannelPolarity(part2, 'Q2');
            
            const config1 = `${q1Polarity1}+${q2Polarity1}`;
            const config2 = `${q1Polarity2}+${q2Polarity2}`;
            
            if (config1 !== config2) {
                reasons.push(`雙通道配置不同：<span style="color: #8b4513;">${part1.Partnumber}</span> 是 <strong>${config1}</strong>，<span style="color: #8b4513;">${part2.Partnumber}</span> 是 <strong>${config2}</strong>`);
            }
        }
        
        return {
            compatible: reasons.length === 0,
            reasons: reasons
        };
    }

    // === ✨ 輔助方法：獲取通道極性 ===
    getChannelPolarity(part, channel) {
        const polarity = part.Transistor_Polarity || '';
        if (polarity.includes('N-Channel')) return 'N';
        if (polarity.includes('P-Channel')) return 'P';
        return 'N'; // 預設
    }

    // === 替代料回應 ===
    generateSimilarResponse(results, intent, useChart) {
        // 🔥 新增：處理「料號不存在」的情況
        if (results.reason === 'part_not_found') {
            this.currentDisplayData = null;
            return `<div class="response-text">
                <div class="alert alert-danger" style="padding: 20px; background: linear-gradient(135deg, #ff6b6b 0%, #ee5a6f 100%); color: white; border: none; border-radius: 12px; box-shadow: 0 4px 15px rgba(255, 107, 107, 0.3);">
                    <h4 style="margin-top: 0; color: white;">
                        <i class="fas fa-times-circle"></i> 資料庫中找不到此料號
                    </h4>
                    <p style="margin: 15px 0; font-size: 1.05rem;">
                        很抱歉，資料庫中沒有「<strong>${results.searched_part || intent.parameters?.partNumber}</strong>」這個料號的資料。
                    </p>
                    <div style="background: rgba(255,255,255,0.15); padding: 15px; border-radius: 8px; margin-top: 15px;">
                        <p style="margin: 0 0 10px 0; font-weight: 600;"><i class="fas fa-lightbulb"></i> 建議：</p>
                        <ul style="margin: 0; padding-left: 20px;">
                            <li>請確認料號是否正確（注意大小寫和特殊字元）</li>
                            <li>嘗試搜尋類似的料號或系列型號</li>
                            <li>聯繫管理員新增此料號到資料庫</li>
                        </ul>
                    </div>
                </div>
            </div>`;
        }
        
        // 🔥 新增：處理「沒有替代料號」的情況
        if (results.reason === 'no_alternatives') {
            this.currentDisplayData = null;
            const originalPart = results.data?.[0];
            if (!originalPart) {
                return `<div class="response-text"><p>發生錯誤：無法取得料號資訊</p></div>`;
            }
            
            return `<div class="response-text">
                <div class="alert alert-warning" style="padding: 20px; background: linear-gradient(135deg, #ffd93d 0%, #f4c430 100%); color: #856404; border: none; border-radius: 12px; box-shadow: 0 4px 15px rgba(255, 217, 61, 0.3);">
                    <h4 style="margin-top: 0; color: #856404;">
                        <i class="fas fa-info-circle"></i> 料號存在，但沒有找到替代料號
                    </h4>
                    <p style="margin: 15px 0; font-size: 1.05rem;">
                        我們在資料庫中找到了「<strong>${originalPart.Partnumber}</strong>」（製造商：${originalPart.Manufacturer}），但目前沒有符合條件的替代料號。
                    </p>
                    <div style="background: rgba(133,100,4,0.1); padding: 15px; border-radius: 8px; margin-top: 15px;">
                        <p style="margin: 0 0 10px 0; font-weight: 600;"><i class="fas fa-info-circle"></i> 可能原因：</p>
                        <ul style="margin: 0; padding-left: 20px;">
                            <li>這是特殊規格的料號，沒有完全相同封裝和規格的替代品</li>
                            <li>資料庫中其他料號的規格不符合替代條件（Vds、Id、Rds 等參數不匹配）</li>
                            <li>這可能是獨特或較新的產品型號</li>
                        </ul>
                    </div>
                </div>
                
                <h4 style="margin-top: 30px;"><i class="fas fa-microchip"></i> 原始料號資訊</h4>
                ${this.generateOriginalPartInfo(originalPart)}
                
                <div style="margin-top: 20px; padding: 15px; background-color: #e7f3ff; border-radius: 8px; border-left: 4px solid #0071c5;">
                    <p style="margin: 0;"><strong>💡 建議：</strong></p>
                    <ul style="margin: 10px 0 0 20px;">
                        <li>嘗試使用「列出」功能查找相似規格的料號（例如：「列出 ${originalPart.Package_Case || 'SOT-23'} 封裝的 ${originalPart.Transistor_Polarity || 'N-Channel'} MOSFET」）</li>
                        <li>放寬條件查詢，如只要求相同封裝和極性</li>
                        <li>查看原廠datasheet尋找官方推薦的替代料號</li>
                    </ul>
                </div>
            </div>`;
        }
        
        // 原有邏輯保持不變
        if (!results?.data?.length) {
            this.currentDisplayData = null;
            return `<div class="response-text"><p>找不到相似料號</p></div>`;
        }

            // === 正確辨識「原始料號」 ===
            const wantPN  = (intent.parameters?.partNumber || '').trim().toLowerCase();
            const wantMFG = (intent.parameters?.manufacturer || '').trim().toLowerCase();

            // 1) 後端若有提供原始料號，優先採用
            let orig = results.original_part || null;

            // 2) 精確比對：料號完全相等 (+ 製造商若有指定也要相等)
            if (!orig && wantPN) {
                orig = results.data.find(r =>
                    String(r.Partnumber || '').toLowerCase() === wantPN &&
                    (!wantMFG || String(r.Manufacturer || '').toLowerCase() === wantMFG)
                ) || null;
            }

            // 3) 次佳：料號包含（例如「BSS138W」包含「BSS138」）
            if (!orig && wantPN) {
                orig = results.data.find(r =>
                    String(r.Partnumber || '').toLowerCase().includes(wantPN)
                ) || null;
            }

            // 4) 萬一都找不到才退回第一筆（不建議、但保底）
            if (!orig) {
                orig = results.data[0];
            }

        // 2) 優化：快速過濾 + 分批計算
        const origPackage = this.normalizePackageName(orig.Package_Case || orig['Package/Case']);
        
        // ============================================================
        // ✅ 添加詳細 log - 替代料封裝過濾
        // ============================================================
        console.log('');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('📦 [替代料封裝過濾] generateSimilarResponse');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.warn(`🔍 原始料號: ${orig.Partnumber} (${orig.Manufacturer})`);
        console.warn(`🔍 原始封裝: ${orig.Package_Case || orig['Package/Case']}`);
        console.warn(`🔍 標準化後: ${origPackage}`);
        console.warn(`🔍 後端返回數量: ${results.data.length} 筆`);
        console.log('');
        console.log('🔄 開始封裝過濾...');
        
        // 快速過濾：封裝不符直接排除
        const candidates = results.data.filter((p, index) => {
            // 排除相同料號和製造商的記錄
            if (p.Partnumber === orig.Partnumber && 
                p.Manufacturer === orig.Manufacturer && 
                p.file_name === orig.file_name) {
                return false;
            }
            const pPkg = this.normalizePackageName(p.Package_Case || p['Package/Case']);
            const isMatch = pPkg && pPkg === origPackage;
            
            // 顯示前3筆匹配的
            if (isMatch && index < 3) {
                console.log(`   ✅ [${index + 1}] ${p.Partnumber} (${p.Manufacturer}) - 封裝: ${p.Package_Case} → ${pPkg}`);
            }
            
            return isMatch;
        });
        
        console.log('');
        console.error('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.error(`✅✅✅ 封裝過濾完成! ✅✅✅`);
        console.error(`   過濾前: ${results.data.length} 筆`);
        console.error(`   過濾後: ${candidates.length} 筆`);
        console.error(`   匹配封裝: ${origPackage}`);
        console.error('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('');

            // 分批計算相似度（每批 100 筆，避免阻塞）
            const alts = this.calculateSimilarityBatch(orig, candidates);
            
            // 過濾門檻 + 排序
            const filteredAlts = alts
                .filter(p => p._similarity >= this.similarityThreshold)
                .sort((a, b) => b._similarity - a._similarity);

            // 🔧 新增：按廠商分組，每個廠商最多 20 筆
            const groupedAlts = this.groupByManufacturer(filteredAlts, 20);
            const displayAlts = groupedAlts.slice(0, 100); // 總共最多 100 筆

            // 存儲當前數據供導出
            this.currentDisplayData = {
                type: 'find_similar',
                original: orig,
                alternatives: displayAlts,
                intent: intent
            };

        let html = `<div class="response-text">
            ${this.generateOriginalPartInfo(orig)}
            <p>✅ 找到 ${filteredAlts.length} 筆替代料 (相似度 ≥ ${this.similarityThreshold}%)`;
        
        // 顯示廠商資訊
        const manufacturerStats = this.getManufacturerStats(filteredAlts);
        if (manufacturerStats.length > 1) {
            html += ` - ${manufacturerStats.length} 個廠商，每廠商最多 20 筆`;
        }
        html += `</p>`;
        
        // 大量資料才用圖表
        if (useChart && filteredAlts.length > 0) {
            html += `<h4>📊 相似度分佈</h4>
                     ${this.generateSimilarityDistribution(filteredAlts)}`;
        }
        
        html += `<h4>📋 替代料列表</h4>
                 ${this.genTable(displayAlts)}`;
        
        if (filteredAlts.length > displayAlts.length) {
            html += `<p class="text-muted">顯示 ${displayAlts.length} / ${filteredAlts.length} 筆結果 (每個廠商最多 20 筆)</p>`;
        }
        
        return html + '</div>';
    }

    // === 一般列表回應 ===
    generateListResponse(results, intent, useChart) {
        // 🔥 新增：處理「料號不存在」的情況（和 find_similar 相同）
        if (results.reason === 'part_not_found') {
            this.currentDisplayData = null;
            return `<div class="response-text">
                <div class="alert alert-danger" style="padding: 20px; background: linear-gradient(135deg, #ff6b6b 0%, #ee5a6f 100%); color: white; border: none; border-radius: 12px; box-shadow: 0 4px 15px rgba(255, 107, 107, 0.3);">
                    <h4 style="margin-top: 0; color: white;">
                        <i class="fas fa-times-circle"></i> 資料庫中找不到此料號
                    </h4>
                    <p style="margin: 15px 0; font-size: 1.05rem;">
                        很抱歉，資料庫中沒有「<strong>${results.searched_part || intent.parameters?.partNumber}</strong>」這個料號的資料。
                    </p>
                    <div style="background: rgba(255,255,255,0.15); padding: 15px; border-radius: 8px; margin-top: 15px;">
                        <p style="margin: 0 0 10px 0; font-weight: 600;"><i class="fas fa-lightbulb"></i> 建議：</p>
                        <ul style="margin: 0; padding-left: 20px;">
                            <li>請確認料號是否正確（注意大小寫和特殊字元）</li>
                            <li>嘗試搜尋類似的料號或系列型號</li>
                            <li>聯繫管理員新增此料號到資料庫</li>
                        </ul>
                    </div>
                </div>
            </div>`;
        }
        
        // 🔥 新增：處理「沒有替代料號」的情況（當 list_parts 查詢特定料號時）
        if (results.reason === 'no_alternatives' && intent.parameters?.partNumber) {
            this.currentDisplayData = null;
            const originalPart = results.data?.[0];
            if (!originalPart) {
                return `<div class="response-text"><p>發生錯誤：無法取得料號資訊</p></div>`;
            }
            
            return `<div class="response-text">
                <div class="alert alert-warning" style="padding: 20px; background: linear-gradient(135deg, #ffd93d 0%, #f4c430 100%); color: #856404; border: none; border-radius: 12px; box-shadow: 0 4px 15px rgba(255, 217, 61, 0.3);">
                    <h4 style="margin-top: 0; color: #856404;">
                        <i class="fas fa-info-circle"></i> 料號存在，但沒有找到替代料號
                    </h4>
                    <p style="margin: 15px 0; font-size: 1.05rem;">
                        我們在資料庫中找到了「<strong>${originalPart.Partnumber}</strong>」（製造商：${originalPart.Manufacturer}），但目前沒有符合條件的替代料號。
                    </p>
                    <div style="background: rgba(133,100,4,0.1); padding: 15px; border-radius: 8px; margin-top: 15px;">
                        <p style="margin: 0 0 10px 0; font-weight: 600;"><i class="fas fa-info-circle"></i> 可能原因：</p>
                        <ul style="margin: 0; padding-left: 20px;">
                            <li>這是特殊規格的料號，沒有完全相同封裝和規格的替代品</li>
                            <li>資料庫中其他料號的規格不符合替代條件（Vds、Id、Rds 等參數不匹配）</li>
                            <li>這可能是獨特或較新的產品型號</li>
                        </ul>
                    </div>
                </div>
                
                <h4 style="margin-top: 30px;"><i class="fas fa-microchip"></i> 原始料號資訊</h4>
                ${this.generateOriginalPartInfo(originalPart)}
                
                <div style="margin-top: 20px; padding: 15px; background-color: #e7f3ff; border-radius: 8px; border-left: 4px solid #0071c5;">
                    <p style="margin: 0;"><strong>💡 建議：</strong></p>
                    <ul style="margin: 10px 0 0 20px;">
                        <li>嘗試使用「列出」功能查找相似規格的料號（例如：「列出 ${originalPart.Package_Case || 'SOT-23'} 封裝的 ${originalPart.Transistor_Polarity || 'N-Channel'} MOSFET」）</li>
                        <li>放寬條件查詢，如只要求相同封裝和極性</li>
                        <li>查看原廠datasheet尋找官方推薦的替代料號</li>
                    </ul>
                </div>
            </div>`;
        }
        
        // 原有邏輯：處理正常查詢結果
        const count = results.data?.length || 0;
        
        // 如果沒有資料且不是上述特殊情況，顯示一般的無資料訊息
        if (count === 0) {
            this.currentDisplayData = null;
            return `<div class="response-text">
                <div class="alert alert-info" style="padding: 20px; background-color: #e7f3ff; border-left: 4px solid #2196F3; border-radius: 8px;">
                    <h4><i class="fas fa-info-circle"></i> 查詢結果</h4>
                    <p>無資料</p>
                    <p style="margin-top: 10px; color: #666;">請嘗試調整查詢條件或使用不同的搜尋方式。</p>
                </div>
            </div>`;
        }
        
        // ============================================================
        // ✅ 新增：list_parts 封裝過濾 (與 find_similar 相同邏輯)
        // ============================================================
        let filteredData = results.data || [];
        
        if (intent.parameters?.package) {
            const requestedPackage = this.normalizePackageName(intent.parameters.package);
            
            console.log('');
            console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
            console.log('📦 [list_parts 封裝過濾] generateListResponse');
            console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
            console.warn(`🔍 查詢封裝: ${intent.parameters.package}`);
            console.warn(`🔍 標準化後: ${requestedPackage}`);
            console.warn(`🔍 後端返回數量: ${filteredData.length} 筆`);
            console.log('');
            console.log('🔄 開始封裝過濾...');
            
            filteredData = filteredData.filter((p, index) => {
                const pPkg = this.normalizePackageName(p.Package_Case || p['Package/Case']);
                const isMatch = pPkg && pPkg === requestedPackage;
                
                // 顯示前3筆匹配的
                if (isMatch && index < 3) {
                    console.log(`   ✅ [${index + 1}] ${p.Partnumber} (${p.Manufacturer}) - 封裝: ${p.Package_Case} → ${pPkg}`);
                } else if (!isMatch && index < 3) {
                    console.log(`   ❌ [${index + 1}] ${p.Partnumber} (${p.Manufacturer}) - 封裝: ${p.Package_Case} → ${pPkg} (不匹配 ${requestedPackage})`);
                }
                
                return isMatch;
            });
            
            console.log('');
            console.error('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
            console.error(`✅✅✅ 封裝過濾完成! ✅✅✅`);
            console.error(`   過濾前: ${results.data.length} 筆`);
            console.error(`   過濾後: ${filteredData.length} 筆`);
            console.error(`   匹配封裝: ${requestedPackage}`);
            console.error('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
            console.log('');
            
            // 如果封裝過濾後沒有資料
            if (filteredData.length === 0) {
                this.currentDisplayData = null;
                return `<div class="response-text">
                    <div class="alert alert-warning" style="padding: 20px; background: linear-gradient(135deg, #ffd93d 0%, #f4c430 100%); color: #856404; border: none; border-radius: 12px; box-shadow: 0 4px 15px rgba(255, 217, 61, 0.3);">
                        <h4 style="margin-top: 0; color: #856404;">
                            <i class="fas fa-exclamation-triangle"></i> 沒有符合封裝條件的料號
                        </h4>
                        <p style="margin: 15px 0; font-size: 1.05rem;">
                            找到 ${results.data.length} 筆符合其他條件的資料，但都不是「<strong>${intent.parameters.package}</strong>」封裝 (標準化: ${requestedPackage})。
                        </p>
                        <div style="background: rgba(133,100,4,0.1); padding: 15px; border-radius: 8px; margin-top: 15px;">
                            <p style="margin: 0 0 10px 0; font-weight: 600;"><i class="fas fa-lightbulb"></i> 建議：</p>
                            <ul style="margin: 0; padding-left: 20px;">
                                <li>檢查封裝名稱是否正確（例如：TO-220、SOT-23）</li>
                                <li>嘗試不指定封裝，先查看有哪些封裝可用</li>
                                <li>查看資料庫中是否有類似的封裝名稱</li>
                            </ul>
                        </div>
                    </div>
                </div>`;
            }
        }
        // ============================================================
        
        // 以下是原有的正常處理邏輯 (使用過濾後的 filteredData)
        const filteredCount = filteredData.length;
        const groupedData = this.groupByManufacturer(filteredData, 20);
        const displayData = groupedData.slice(0, 100); // 總共最多 100 筆
        
        this.currentDisplayData = {
            type: 'list_parts',
            data: displayData,
            intent: intent,
            totalCount: filteredCount,
            displayCount: displayData.length
        };

        let html = `<div class="response-text">
            <p>✅ 找到 ${filteredCount} 筆資料`;
        
        // 顯示廠商分佈資訊
        const manufacturerStats = this.getManufacturerStats(filteredData);
        if (manufacturerStats.length > 1) {
            html += ` (${manufacturerStats.length} 個廠商，每廠商顯示最多 20 筆)`;
        }
        html += `</p>`;
        
        // 顯示廠商統計
        if (manufacturerStats.length > 1 && filteredCount > displayData.length) {
            html += `<div class="alert alert-info" style="padding: 10px; background-color: #e7f3ff; border-left: 4px solid #2196F3; border-radius: 5px; margin: 10px 0;">
                <strong>💡 資料分佈：</strong>`;
            manufacturerStats.slice(0, 5).forEach(stat => {
                html += ` ${stat.manufacturer} (${stat.count}筆)`;
            });
            if (manufacturerStats.length > 5) {
                html += ` 及其他 ${manufacturerStats.length - 5} 個廠商`;
            }
            html += `</div>`;
        }
        
        // 大量資料才用圖表
        if (useChart && filteredCount > 0) {
            html += `<h4>📊 數據分析</h4>
                     ${this.generateDataDistribution(filteredData, intent)}`;
        }
        
        html += `<h4>📋 查詢結果</h4>
                 ${this.genTable(displayData)}`;
        
        if (filteredCount > displayData.length) {
            html += `<p class="text-muted">顯示 ${displayData.length} / ${filteredCount} 筆結果 (每個廠商最多 20 筆)</p>`;
        }
        
        return html + '</div>';
    }

    // === ✨ 修正版：智能欄位偵測的比較圖表（單位轉換修正）===
    generateComparisonChart(parts) {
        if (parts.length !== 2) return '';
        
        const [p1, p2] = parts;
        
        // ✅ 步驟 1：偵測可用的欄位
        const availableFields = Object.keys(p1);
        console.log('🔍 可用欄位:', availableFields);
        
        // ✅ 步驟 2：定義可能的欄位名稱變體（優先順序由高到低）
        const fieldVariants = {
            vds: ['Vds_Q1', 'Q1 Vds (V)', 'Q1_Vds', 'Vds', 'Q1 Vds(V)', 'Q1_Vds_V'],
            id: ['Id_TC_25_Q1', 'Q1 Id_TC_25 (A)', 'Q1_Id_TC_25', 'Id_Q1', 'Q1 Id(A)', 'Q1_Id'],
            rds: ['Rds_On_Max_Q1', 'Rds_On_Typ_Q1', 'Q1 Rds_On_Max (mΩ)', 'Q1_Rds_On_Max', 'Rds_Q1', 'Q1 Rds(mΩ)']
        };
        
        // ✅ 步驟 3：找出實際存在的欄位名稱
        const findField = (variants) => {
            for (const variant of variants) {
                if (availableFields.includes(variant)) {
                    return variant;
                }
            }
            return null;
        };
        
        const actualFields = {
            vds: findField(fieldVariants.vds),
            id: findField(fieldVariants.id),
            rds: findField(fieldVariants.rds)
        };
        
        console.log('✅ 實際使用的欄位:', actualFields);
        
        // ✅ 步驟 4：動態範圍計算輔助函數
        const calculateDynamicMax = (val1, val2, defaultMin = 10) => {
            const max1 = Math.abs(parseFloat(val1) || 0);
            const max2 = Math.abs(parseFloat(val2) || 0);
            const dynamicMax = Math.max(max1, max2) * 1.2; // 預留 20% 空間
            return Math.max(dynamicMax, defaultMin);
        };
        
        // ✅ 步驟 5：定義指標（只包含找到的欄位）
        const metrics = [];
        
        // ✅ Vds - 使用動態範圍
        if (actualFields.vds) {
            const vdsMax = calculateDynamicMax(p1[actualFields.vds], p2[actualFields.vds], 30);
            console.log('🔍 Vds 動態範圍:', { max: vdsMax });
            
            metrics.push({
                name: 'Vds (V)',
                key: actualFields.vds,
                max: vdsMax,
                unit: 'V',
                higherBetter: true,
                fieldName: actualFields.vds
            });
        }
        
        // ✅ Id 改進：同時支持 TC_25 和 TA_25，使用動態範圍
        const idFields = {
            tc: findField(['Id_TC_25_Q1', 'Q1 Id_TC_25 (A)', 'Q1_Id_TC_25']),
            ta: findField(['Id_TA_25_Q1', 'Q1 Id_TA_25 (A)', 'Q1_Id_TA_25'])
        };
        
        if (idFields.tc || idFields.ta) {
            const primaryIdField = idFields.tc || idFields.ta;
            const idMax = calculateDynamicMax(p1[primaryIdField], p2[primaryIdField], 10);
            console.log('🔍 Id 動態範圍:', { max: idMax });
            
            metrics.push({
                name: 'Id @TC=25°C (A)',
                key: primaryIdField,
                max: idMax,
                unit: 'A',
                higherBetter: true,
                fieldName: primaryIdField,
                alternativeKey: idFields.tc && idFields.ta ? idFields.ta : null,
                displayBoth: !!(idFields.tc && idFields.ta)
            });
            
            if (idFields.tc && idFields.ta) {
                const idTaMax = calculateDynamicMax(p1[idFields.ta], p2[idFields.ta], 10);
                metrics.push({
                    name: 'Id @TA=25°C (A)',
                    key: idFields.ta,
                    max: idTaMax,
                    unit: 'A',
                    higherBetter: true,
                    fieldName: idFields.ta
                });
            }
        }
        
        // ✅ Rds - 使用動態範圍
        if (actualFields.rds) {
            // ✅ 修正：根據欄位名稱或數值範圍判斷單位
            const fieldName = actualFields.rds;
            const isMilliOhmField = fieldName.includes('mΩ') || fieldName.includes('mOhm');
            
            // 取第一個料號的 Rds 值來判斷單位
            const sampleRds = parseFloat(p1[actualFields.rds]) || parseFloat(p2[actualFields.rds]) || 0;
            
            // 如果欄位名稱沒有明確標示單位，根據數值範圍判斷：
            // Rds > 1 通常表示 mΩ（因為大多數 MOSFET 的 Rds 用 Ω 表示都是小數）
            const isMilliOhm = isMilliOhmField || (sampleRds >= 1);
            
            // 動態計算 Rds 範圍
            const rdsMax = calculateDynamicMax(
                p1[actualFields.rds], 
                p2[actualFields.rds], 
                isMilliOhm ? 10 : 0.01
            );
            
            console.log('🔍 Rds 單位判斷:', { fieldName, sampleRds, isMilliOhmField, isMilliOhm, max: rdsMax });
            
            metrics.push({
                name: 'Rds',
                key: actualFields.rds,
                max: rdsMax,
                unit: isMilliOhm ? 'mΩ' : 'Ω',
                higherBetter: false,
                isMilliOhm: isMilliOhm,
                fieldName: actualFields.rds
            });
        }
        
        // ✅ 如果沒有找到任何可比較的欄位
        if (metrics.length === 0) {
            return `<div class="alert alert-warning" style="padding: 15px; background-color: #fff3cd; border-left: 4px solid #ffc107; border-radius: 5px;">
                <i class="fas fa-exclamation-triangle"></i>
                <strong>無法找到可比較的規格欄位</strong>
                <details style="margin-top:10px;">
                    <summary style="cursor: pointer; color: #856404;">查看可用欄位清單</summary>
                    <pre style="margin-top: 10px; padding: 10px; background: white; border-radius: 5px; font-size: 0.85rem;">${availableFields.join(', ')}</pre>
                </details>
            </div>`;
        }
        
        // ✅ 步驟 5：生成圖表 HTML
        let html = '<div class="comparison-chart">';
        
        metrics.forEach(m => {
            let v1 = parseFloat(p1[m.key]);
            let v2 = parseFloat(p2[m.key]);
            
            // ✅ 修正：檢查是否為有效數值（支持負值）
            const hasV1 = !isNaN(v1) && v1 !== 0 && p1[m.key] !== null && p1[m.key] !== '' && p1[m.key] !== '-' && p1[m.key] !== 'NULL';
            const hasV2 = !isNaN(v2) && v2 !== 0 && p2[m.key] !== null && p2[m.key] !== '' && p2[m.key] !== '-' && p2[m.key] !== 'NULL';
            
            if (!hasV1) v1 = 0;
            if (!hasV2) v2 = 0;
            
            console.log(`📊 ${m.name} - 原始值:`, { v1, v2, hasV1, hasV2, unit: m.unit, isMilliOhm: m.isMilliOhm });
            
            // ✅ 處理單位顯示（使用絕對值計算百分比）
            let displayV1 = v1;
            let displayV2 = v2;
            let displayUnit = m.unit;
            
            let percent1 = 0;
            let percent2 = 0;
            
            // 🔧 使用絕對值計算百分比（P-Channel 的負值也能正確顯示）
            if (hasV1) percent1 = Math.min((Math.abs(displayV1) / m.max) * 100, 100);
            if (hasV2) percent2 = Math.min((Math.abs(displayV2) / m.max) * 100, 100);
            
            if (!m.higherBetter) {
                if (hasV1) percent1 = 100 - percent1;
                if (hasV2) percent2 = 100 - percent2;
            }
            
            console.log(`📊 ${m.name} - 百分比:`, { percent1, percent2 });
            
            let winner1 = false;
            let winner2 = false;
            
            if (hasV1 && hasV2) {
                // 🔧 修正：使用絕對值比較（P-Channel 負值也能正確判斷）
                const absV1 = Math.abs(displayV1);
                const absV2 = Math.abs(displayV2);
                winner1 = m.higherBetter ? (absV1 > absV2) : (absV1 < absV2);
                winner2 = m.higherBetter ? (absV2 > absV1) : (absV2 < absV1);
            }
            
            const formatValue = (val, hasValue) => {
                if (!hasValue) return '<span style="color: #999;">無資料</span>';
                if (val === 0) return '0';
                if (val < 0.01) return val.toFixed(4);
                if (val < 1) return val.toFixed(3);
                if (val < 10) return val.toFixed(2);
                return val.toFixed(1);
            };
            
            html += `
                <div class="metric-comparison">
                    <div class="metric-name">${m.name}</div>
                    <div class="metric-bars">
                        <div class="bar-row">
                            <span class="part-label">${p1.Partnumber} ${winner1 ? '⭐' : ''}</span>
                            <div class="bar-container">
                                <div class="bar bar-primary" style="width: ${hasV1 ? percent1 : 0}%; opacity: ${hasV1 ? 1 : 0.3}"></div>
                            </div>
                            <span class="part-value">${formatValue(displayV1, hasV1)}${hasV1 ? displayUnit : ''}</span>
                        </div>
                        <div class="bar-row">
                            <span class="part-label">${p2.Partnumber} ${winner2 ? '⭐' : ''}</span>
                            <div class="bar-container">
                                <div class="bar bar-secondary" style="width: ${hasV2 ? percent2 : 0}%; opacity: ${hasV2 ? 1 : 0.3}"></div>
                            </div>
                            <span class="part-value">${formatValue(displayV2, hasV2)}${hasV2 ? displayUnit : ''}</span>
                        </div>
                    </div>
                </div>`;
        });
        
        return html + '</div>';
    }

    // === ✨ 新增：相似度分佈圖 ===
    generateSimilarityDistribution(parts) {
        const ranges = [
            { min: 90, max: 100, label: '90-100%', class: 'high' },
            { min: 75, max: 89, label: '75-89%', class: 'medium' },
            { min: 60, max: 74, label: '60-74%', class: 'low' }
        ];
        
        const distribution = ranges.map(r => ({
            ...r,
            count: parts.filter(p => p._similarity >= r.min && p._similarity <= r.max).length
        }));
        
        const maxCount = Math.max(...distribution.map(d => d.count));
        
        let html = '<div class="distribution-chart">';
        
        distribution.forEach(d => {
            const percent = maxCount > 0 ? (d.count / maxCount) * 100 : 0;
            html += `
                <div class="distribution-row">
                    <span class="range-label">${d.label}</span>
                    <div class="bar-container">
                        <div class="bar bar-${d.class}" style="width: ${percent}%"></div>
                    </div>
                    <span class="count-label">${d.count} 筆</span>
                </div>`;
        });
        
        html += '</div>';
        
        // 添加建議
        const highQuality = distribution[0].count;
        if (highQuality > 0) {
            html += `<p class="chart-tip">💡 建議優先選擇相似度 90% 以上的 ${highQuality} 個料號</p>`;
        }
        
        return html;
    }

    // === ✨ 新增：數據分佈分析 ===
    generateDataDistribution(data, intent) {
        // 分析 Vds 分佈（優先使用 Vds_Q1）
        const vdsValues = data.map(p => {
            const vds = parseFloat(p.Vds_Q1 || p['Q1 Vds (V)']);
            return vds;
        }).filter(v => !isNaN(v) && v > 0);
        
        if (vdsValues.length === 0) {
            return '<p class="text-muted">數據不足以進行分析</p>';
        }
        
        // ✅ 動態計算範圍 - 根據實際資料調整
        const maxVds = Math.max(...vdsValues);
        const minVds = Math.min(...vdsValues);
        
        let ranges = [];
        if (maxVds <= 200) {
            // 標準範圍（適用於大多數低壓應用）
            ranges = [
                { min: 0, max: 30, label: '< 30V' },
                { min: 30, max: 60, label: '30-60V' },
                { min: 60, max: 100, label: '60-100V' },
                { min: 100, max: 200, label: '100-200V' }
            ];
        } else if (maxVds <= 1000) {
            // 中高壓範圍
            ranges = [
                { min: 0, max: 100, label: '< 100V' },
                { min: 100, max: 200, label: '100-200V' },
                { min: 200, max: 500, label: '200-500V' },
                { min: 500, max: 1000, label: '500-1000V' }
            ];
        } else {
            // 超高壓範圍（包含 1200V 以上）
            ranges = [
                { min: 0, max: 200, label: '< 200V' },
                { min: 200, max: 600, label: '200-600V' },
                { min: 600, max: 1200, label: '600-1200V' },
                { min: 1200, max: 10000, label: '> 1200V' }
            ];
        }
        
        const distribution = ranges.map(r => ({
            ...r,
            count: vdsValues.filter(v => v > r.min && v <= r.max).length
        })).filter(d => d.count > 0);
        
        // ✅ 修復：檢查 distribution 是否為空
        if (distribution.length === 0) {
            return `<p class="text-muted">數據範圍: ${minVds.toFixed(0)}V - ${maxVds.toFixed(0)}V (無法顯示分佈圖)</p>`;
        }
        
        const maxCount = Math.max(...distribution.map(d => d.count));
        
        let html = '<div class="distribution-chart"><h5>耐壓 (Vds) 分佈</h5>';
        
        distribution.forEach(d => {
            const percent = (d.count / maxCount) * 100;
            html += `
                <div class="distribution-row">
                    <span class="range-label">${d.label}</span>
                    <div class="bar-container">
                        <div class="bar bar-info" style="width: ${percent}%"></div>
                    </div>
                    <span class="count-label">${d.count} 筆</span>
                </div>`;
        });
        
        html += '</div>';
        
        // ✅ 修復：增加錯誤檢查
        if (distribution.length > 0) {
            const mostCommon = distribution.reduce((a, b) => a.count > b.count ? a : b);
            html += `<p class="chart-tip">💡 大部分料號集中在 ${mostCommon.label} 範圍</p>`;
        }
        
        return html;
    }

    // === ✨ 新增：智能推薦 ===
    generateRecommendation(parts) {
        if (parts.length !== 2) return '<p>無法提供建議</p>';
        
        const [p1, p2] = parts;
        let suggestions = [];
        
        // ✅ 輔助函數：安全解析數值
        const safeParseFloat = (val) => {
            if (val === null || val === undefined || val === '' || val === '-' || val === 'NULL') {
                return null;
            }
            const num = parseFloat(val);
            return (isNaN(num) || num === 0) ? null : num;
        };
        
        const vds1 = safeParseFloat(p1.Vds_Q1 || p1['Q1 Vds (V)']);
        const vds2 = safeParseFloat(p2.Vds_Q1 || p2['Q1 Vds (V)']);
        const rds1 = safeParseFloat(p1.Rds_On_Max_Q1 || p1['Q1 Rds_On_Max (mΩ)']);
        const rds2 = safeParseFloat(p2.Rds_On_Max_Q1 || p2['Q1 Rds_On_Max (mΩ)']);
        
        // Id 改進：優先使用 TC，如果沒有則使用 TA
        const id1 = safeParseFloat(p1.Id_TC_25_Q1 || p1['Q1 Id_TC_25 (A)'] || p1.Id_TA_25_Q1 || p1['Q1 Id_TA_25 (A)']);
        const id2 = safeParseFloat(p2.Id_TC_25_Q1 || p2['Q1 Id_TC_25 (A)'] || p2.Id_TA_25_Q1 || p2['Q1 Id_TA_25 (A)']);
        
        // Vds 比較（使用絕對值）
        if (vds1 && vds2) {
            const absVds1 = Math.abs(vds1);
            const absVds2 = Math.abs(vds2);
            if (absVds1 > absVds2 * 1.3) {
                suggestions.push(`<div class="recommendation-item">
                    <span class="rec-icon">🔋</span>
                    <span><strong>${p1.Partnumber}</strong> 耐壓更高 (${vds1}V vs ${vds2}V)，適合高壓應用</span>
                </div>`);
            } else if (absVds2 > absVds1 * 1.3) {
                suggestions.push(`<div class="recommendation-item">
                    <span class="rec-icon">🔋</span>
                    <span><strong>${p2.Partnumber}</strong> 耐壓更高 (${vds2}V vs ${vds1}V)，適合高壓應用</span>
                </div>`);
            }
        } else if (vds1 && !vds2) {
            suggestions.push(`<div class="recommendation-item">
                <span class="rec-icon">⚠️</span>
                <span><strong>${p2.Partnumber}</strong> 缺少 Vds 規格資料</span>
            </div>`);
        } else if (!vds1 && vds2) {
            suggestions.push(`<div class="recommendation-item">
                <span class="rec-icon">⚠️</span>
                <span><strong>${p1.Partnumber}</strong> 缺少 Vds 規格資料</span>
            </div>`);
        }
        
        // Rds 比較（越小越好）
        if (rds1 && rds2) {
            if (rds1 < rds2 * 0.7) {
                suggestions.push(`<div class="recommendation-item">
                    <span class="rec-icon">⚡</span>
                    <span><strong>${p1.Partnumber}</strong> 導通電阻更低 (${rds1}mΩ vs ${rds2}mΩ)，效率更高，發熱更少</span>
                </div>`);
            } else if (rds2 < rds1 * 0.7) {
                suggestions.push(`<div class="recommendation-item">
                    <span class="rec-icon">⚡</span>
                    <span><strong>${p2.Partnumber}</strong> 導通電阻更低 (${rds2}mΩ vs ${rds1}mΩ)，效率更高，發熱更少</span>
                </div>`);
            }
        } else if (rds1 && !rds2) {
            suggestions.push(`<div class="recommendation-item">
                <span class="rec-icon">⚠️</span>
                <span><strong>${p2.Partnumber}</strong> 缺少 Rds 規格資料</span>
            </div>`);
        } else if (!rds1 && rds2) {
            suggestions.push(`<div class="recommendation-item">
                <span class="rec-icon">⚠️</span>
                <span><strong>${p1.Partnumber}</strong> 缺少 Rds 規格資料</span>
            </div>`);
        }
        
        // Id 比較（使用絕對值）
        if (id1 && id2) {
            const absId1 = Math.abs(id1);
            const absId2 = Math.abs(id2);
            if (absId1 > absId2 * 1.3) {
                suggestions.push(`<div class="recommendation-item">
                    <span class="rec-icon">💪</span>
                    <span><strong>${p1.Partnumber}</strong> 電流能力更強 (${id1}A vs ${id2}A)，適合大功率應用</span>
                </div>`);
            } else if (absId2 > absId1 * 1.3) {
                suggestions.push(`<div class="recommendation-item">
                    <span class="rec-icon">💪</span>
                    <span><strong>${p2.Partnumber}</strong> 電流能力更強 (${id2}A vs ${id1}A)，適合大功率應用</span>
                </div>`);
            }
        } else if (id1 && !id2) {
            suggestions.push(`<div class="recommendation-item">
                <span class="rec-icon">⚠️</span>
                <span><strong>${p2.Partnumber}</strong> 缺少 Id 規格資料</span>
            </div>`);
        } else if (!id1 && id2) {
            suggestions.push(`<div class="recommendation-item">
                <span class="rec-icon">⚠️</span>
                <span><strong>${p1.Partnumber}</strong> 缺少 Id 規格資料</span>
            </div>`);
        }
        
        if (suggestions.length === 0) {
            return '<div class="recommendation-card"><p>兩個料號規格相近，可根據價格和供應情況選擇</p></div>';
        }
        
        return `<div class="recommendation-card">${suggestions.join('')}</div>`;
    }

    // === ✨ 新增：解釋概念 ===
    generateExplanation(topic) {
        // 正規化 topic：統一轉換為小寫
        const normalizedTopic = topic.toLowerCase();
        
        const explanations = {
            'vds': {
                title: 'Vds (Drain-Source Voltage)',
                definition: 'MOSFET 的漏極-源極耐壓值，表示元件能承受的最大電壓。',
                importance: [
                    '選擇時需留 20-30% 安全餘量',
                    '超過額定值會導致元件擊穿損壞',
                    '高壓應用需選擇更高 Vds 的元件'
                ],
                examples: [
                    '12V 應用 → 選擇 Vds ≥ 20V',
                    '24V 應用 → 選擇 Vds ≥ 40V',
                    '48V 應用 → 選擇 Vds ≥ 80V'
                ]
            },
            'rds(on)': {
                title: 'Rds (On-Resistance)',
                definition: 'MOSFET 導通時的電阻值，直接影響功耗和效率。',
                importance: [
                    'Rds 越小，導通損耗越小',
                    '功耗 = I² × Rds，大電流時影響更明顯',
                    '影響元件發熱和整體效率'
                ],
                examples: [
                    '10A 電流，Rds=0.1Ω → 功耗 10W',
                    '10A 電流，Rds=0.01Ω → 功耗 1W',
                    '低 Rds 元件通常價格更高'
                ]
            },
            'id': {
                title: 'Id (Drain Current)',
                definition: 'MOSFET 能承受的最大漏極電流。',
                importance: [
                    '需留 20-30% 電流餘量',
                    '溫度升高時電流能力會下降',
                    '脈衝電流可能超過額定值'
                ],
                examples: [
                    '5A 負載 → 選擇 Id ≥ 7A',
                    '10A 負載 → 選擇 Id ≥ 13A'
                ]
            },
            'pd': {
                title: 'Pd (Power Dissipation)',
                definition: 'MOSFET 的最大功率耗散能力，表示元件能安全散發的熱功率。',
                importance: [
                    '功率耗散 = Rds × Id² + 切換損耗',
                    '超過額定值會導致過熱損壞',
                    '需考慮散熱條件和環境溫度',
                    '實際可用功率會隨溫度上升而降低'
                ],
                examples: [
                    'Pd=1W，Rds=0.1Ω → 最大電流約 3.16A',
                    'Pd=50W，需搭配散熱片使用',
                    'TO-220 封裝通常有較高的 Pd 值',
                    '環境溫度每升高 10°C，Pd 約降低 20-30%'
                ]
            },
            'qg': {
                title: 'Qg (Total Gate Charge)',
                definition: 'MOSFET 閘極總電荷量，表示完全開啟 MOSFET 所需的電荷。',
                importance: [
                    'Qg 越小，切換速度越快',
                    '直接影響切換損耗和效率',
                    '高頻應用需選擇低 Qg 的元件',
                    '驅動 IC 的驅動能力需大於 Qg'
                ],
                examples: [
                    'Qg=10nC，適合高頻切換（>100kHz）',
                    'Qg=100nC，適合低頻應用（<50kHz）',
                    '切換損耗 ∝ Qg × Vgs × 頻率',
                    '驅動功率 = Qg × Vgs × 切換頻率'
                ]
            },
            'vgs': {
                title: 'Vgs (Gate-Source Voltage)',
                definition: 'MOSFET 的閘極-源極電壓，表示元件能承受的最大閘極電壓。',
                importance: [
                    '避免時需留 20-30% 安全餘量',
                    '超過額定值會導致閘極氧化層損壞',
                    '高壓應用需選擇更高 Vgs 的元件'
                ],
                examples: [
                    '12V 應用 → 選擇 Vgs ≥ 20V',
                    '24V 應用 → 選擇 Vgs ≥ 40V',
                    '48V 應用 → 選擇 Vgs ≥ 80V'
                ]
            },
            'vgs_th': {
                title: 'Vgs(th) (Gate Threshold Voltage)',
                definition: 'MOSFET 的閘極臨界電壓，表示 MOSFET 開始導通所需的最小閘極電壓。',
                importance: [
                    '選擇時需符合驅動電壓等級',
                    '超過額定值會導致元件導通不完全',
                    '低壓應用需選擇較低 Vgs(th) 的元件'
                ],
                examples: [
                    '12V 應用 → 選擇 Vgs(th) ≥ 2V',
                    '24V 應用 → 選擇 Vgs(th) ≥ 4V',
                    '48V 應用 → 選擇 Vgs(th) ≥ 8V'
                ]
            }
        };
        
        const exp = explanations[normalizedTopic] || explanations['vds'];
        
        let html = `<div class="explanation-content">
            <h4>📖 ${exp.title}</h4>
            
            <div class="exp-section">
                <h5>定義</h5>
                <p>${exp.definition}</p>
            </div>
            
            <div class="exp-section">
                <h5>重要性</h5>
                <ul>
                    ${exp.importance.map(i => `<li>${i}</li>`).join('')}
                </ul>
            </div>
            
            <div class="exp-section">
                <h5>範例</h5>
                <ul>
                    ${exp.examples.map(e => `<li>${e}</li>`).join('')}
                </ul>
            </div>
        </div>`;
        
        this.currentDisplayData = null; // 解釋不需要導出
        return html;
    }

    // === 優化：分批計算相似度（避免阻塞） ===
    calculateSimilarityBatch(original, candidates, batchSize = 100) {
        const results = [];
        
        for (let i = 0; i < candidates.length; i += batchSize) {
            const batch = candidates.slice(i, i + batchSize);
            
            batch.forEach(p => {
                p._similarity = this.calcSim(original, p);
                results.push(p);
            });
        }
        
        return results;
    }

    // === ✨ 改進：表格顯示（含詳細資訊展開功能）===
    genTable(data) {
        if (!data?.length) return '<p>無資料</p>';
        
        let html = '<div class="table-responsive"><table class="result-table"><thead><tr><th>製造商</th><th>料號</th><th>封裝</th><th>Vds (V)</th><th>Rds (mΩ)</th><th>Id @TC=25°C (A)</th>';
        if (data[0]._similarity != null) html += '<th>相似度</th>';
        html += '<th>操作</th></tr></thead><tbody>';

        data.forEach((r, index) => {
            const vds = r.Vds_Q1 || r['Q1 Vds (V)'] || null;
            const rds = r.Rds_On_Max_Q1 || r['Q1 Rds_On_Max (mΩ)'] || null;
            const pkg = r.Package_Case || r['Package/Case'] || null;
            
            // ✅ Id 改進：只顯示 TC 值，沒有就顯示無資料
            const idTc = r.Id_TC_25_Q1 || r['Q1 Id_TC_25 (A)'] || null;
            const id = idTc;
            
            // ✅ 格式化函數：無效值顯示"無資料"
            const formatValue = (val) => {
                if (val === null || val === undefined || val === '' || val === '-' || val === 'NULL') {
                    return '<span style="color: #999;">無資料</span>';
                }
                const numVal = parseFloat(val);
                if (isNaN(numVal) || numVal === 0) {
                    return '<span style="color: #999;">無資料</span>';
                }
                return val;
            };
            
            // 🔧 修正 Bug 2：使用唯一的 ID（時間戳 + index）
            const uniqueId = `${Date.now()}-${index}`;
            
            // 主要行
            html += `<tr class="main-row">
                <td>${r.Manufacturer || '-'}</td>
                <td><strong>${r.Partnumber || '-'}</strong></td>
                <td>${pkg ? pkg : '<span style="color: #999;">無資料</span>'}</td>
                <td>${formatValue(vds)}</td>
                <td>${formatValue(rds)}</td>
                <td>${formatValue(id)}</td>`;
            if (r._similarity != null) {
                const badge = r._similarity >= 90 ? 'high' : r._similarity >= 75 ? 'medium' : 'low';
                const text = `${r._similarity}%`;
                html += `<td><span class="similarity-badge similarity-${badge}">${text}</span></td>`;
            }
            html += `<td>
                <button class="btn btn-sm btn-outline-primary detail-toggle-btn" 
                        onclick="window.chatApp.toggleDetailRow('${uniqueId}')" 
                        data-row-id="${uniqueId}">
                    <i class="fas fa-chevron-down"></i> 詳細
                </button>
            </td></tr>`;
            
            // 詳細資訊行（預設隱藏）
            html += `<tr class="detail-row" id="detail-row-${uniqueId}" style="display: none;">
                <td colspan="${data[0]._similarity != null ? '8' : '7'}">
                    ${this.generateDetailContent(r)}
                </td>
            </tr>`;
        });

        return html + '</tbody></table></div>';
    }

// === ✨ 新增：生成詳細資訊內容（改進版 - Q1 和 Q2 並排）===
    generateDetailContent(part) {
        const isDual = part.Number_of_Channels == 2;
        
        // 格式化函數
        const formatValue = (val) => {
            if (val === null || val === undefined || val === '' || val === '-' || val === 'NULL') {
                return '<span style="color: #999;">無資料</span>';
            }
            return val;
        };
        
        let html = `<div class="detail-content">`;
        
        if (isDual) {
            // 🎨 改進布局：基本資訊單獨一行，Q1 和 Q2 並排顯示
            html += `
            <div class="row mb-3">
                <div class="col-12">
                    <h6 class="detail-section-title"><i class="fas fa-info-circle"></i> 基本資訊</h6>
                    <table class="detail-info-table">
                        <tr>
                            <td class="detail-label">極性</td>
                            <td class="detail-value">${formatValue(part.Transistor_Polarity)}</td>
                            <td class="detail-label">通道數</td>
                            <td class="detail-value">${formatValue(part.Number_of_Channels)}</td>
                            <td class="detail-label">ESD保護</td>
                            <td class="detail-value">${formatValue(part.ESD_Diodes)}</td>
                        </tr>
                    </table>
                </div>
            </div>
            <div class="row">
                <div class="col-md-6">
                    <h6 class="detail-section-title"><i class="fas fa-microchip"></i> Q1 規格</h6>
                    <table class="detail-info-table">
                        <tr>
                            <td class="detail-label">Vds (V)</td>
                            <td class="detail-value">${formatValue(part.Vds_Q1)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Id TC=25°C (A)</td>
                            <td class="detail-value">${formatValue(part.Id_TC_25_Q1)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Id TA=25°C (A)</td>
                            <td class="detail-value">${formatValue(part.Id_TA_25_Q1)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Rds Max (mΩ)</td>
                            <td class="detail-value">${formatValue(part.Rds_On_Max_Q1)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Vgs Max (V)</td>
                            <td class="detail-value">${formatValue(part.Vgs_Max_Q1)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Qg Typ (nC)</td>
                            <td class="detail-value">${formatValue(part.Qg_Typ_Q1)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Pd TC=25°C (W)</td>
                            <td class="detail-value">${formatValue(part.Pd_TC_25_Q1)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Pd TA=25°C (W)</td>
                            <td class="detail-value">${formatValue(part.Pd_TA_25_Q1)}</td>
                        </tr>
                    </table>
                </div>
                <div class="col-md-6">
                    <h6 class="detail-section-title"><i class="fas fa-microchip"></i> Q2 規格</h6>
                    <table class="detail-info-table">
                        <tr>
                            <td class="detail-label">Vds (V)</td>
                            <td class="detail-value">${formatValue(part.Vds_Q2)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Id TC=25°C (A)</td>
                            <td class="detail-value">${formatValue(part.Id_TC_25_Q2)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Id TA=25°C (A)</td>
                            <td class="detail-value">${formatValue(part.Id_TA_25_Q2)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Rds Max (mΩ)</td>
                            <td class="detail-value">${formatValue(part.Rds_On_Max_Q2)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Vgs Max (V)</td>
                            <td class="detail-value">${formatValue(part.Vgs_Max_Q2)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Qg Typ (nC)</td>
                            <td class="detail-value">${formatValue(part.Qg_Typ_Q2)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Pd TC=25°C (W)</td>
                            <td class="detail-value">${formatValue(part.Pd_TC_25_Q2)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Pd TA=25°C (W)</td>
                            <td class="detail-value">${formatValue(part.Pd_TA_25_Q2)}</td>
                        </tr>
                    </table>
                </div>
            </div>`;
        } else {
            // 單通道 MOSFET
            html += `
            <div class="row">
                <div class="col-md-6">
                    <h6 class="detail-section-title"><i class="fas fa-info-circle"></i> 基本資訊</h6>
                    <table class="detail-info-table">
                        <tr>
                            <td class="detail-label">極性</td>
                            <td class="detail-value">${formatValue(part.Transistor_Polarity)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">通道數</td>
                            <td class="detail-value">${formatValue(part.Number_of_Channels)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">ESD保護</td>
                            <td class="detail-value">${formatValue(part.ESD_Diodes)}</td>
                        </tr>
                    </table>
                </div>
                <div class="col-md-6">
                    <h6 class="detail-section-title"><i class="fas fa-microchip"></i> Q1 規格</h6>
                    <table class="detail-info-table">
                        <tr>
                            <td class="detail-label">Vds (V)</td>
                            <td class="detail-value">${formatValue(part.Vds_Q1)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Id TC=25°C (A)</td>
                            <td class="detail-value">${formatValue(part.Id_TC_25_Q1)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Id TA=25°C (A)</td>
                            <td class="detail-value">${formatValue(part.Id_TA_25_Q1)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Rds Max (mΩ)</td>
                            <td class="detail-value">${formatValue(part.Rds_On_Max_Q1)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Vgs Max (V)</td>
                            <td class="detail-value">${formatValue(part.Vgs_Max_Q1)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Qg Typ (nC)</td>
                            <td class="detail-value">${formatValue(part.Qg_Typ_Q1)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Pd TC=25°C (W)</td>
                            <td class="detail-value">${formatValue(part.Pd_TC_25_Q1)}</td>
                        </tr>
                        <tr>
                            <td class="detail-label">Pd TA=25°C (W)</td>
                            <td class="detail-value">${formatValue(part.Pd_TA_25_Q1)}</td>
                        </tr>
                    </table>
                </div>
            </div>`;
        }
        
        html += `</div>`;
        return html;
    }

    // === ✨ 新增：切換詳細資訊顯示 ===
    toggleDetailRow(uniqueId) {
        const detailRow = document.getElementById(`detail-row-${uniqueId}`);
        const button = document.querySelector(`button[data-row-id="${uniqueId}"]`);
        
        if (!detailRow || !button) {
            console.error('找不到元素:', uniqueId);
            return;
        }
        
        if (detailRow.style.display === 'none') {
            detailRow.style.display = 'table-row';
            button.innerHTML = '<i class="fas fa-chevron-up"></i> 收起';
            button.classList.remove('btn-outline-primary');
            button.classList.add('btn-primary');
        } else {
            detailRow.style.display = 'none';
            button.innerHTML = '<i class="fas fa-chevron-down"></i> 詳細';
            button.classList.remove('btn-primary');
            button.classList.add('btn-outline-primary');
        }
    }

    // === 新增：Excel 導出功能 ===
    exportToExcel() {
        if (!this.currentDisplayData || !this.currentDisplayData.data && !this.currentDisplayData.alternatives) {
            alert('沒有可導出的數據！');
            return;
        }

        try {
            // 準備數據
            let exportData = [];
            let filename = 'MOSFET_查詢結果';

            if (this.currentDisplayData.type === 'find_similar') {
                // 替代料導出
                const orig = this.currentDisplayData.original;
                const alts = this.currentDisplayData.alternatives;

                filename = `MOSFET_替代料_${orig.Partnumber}_${new Date().toISOString().split('T')[0]}.xlsx`;

                // 添加標題行
                exportData.push({
                    '類型': '原始料號',
                    '製造商': orig.Manufacturer,
                    '料號': orig.Partnumber,
                    '封裝': orig.Package_Case || orig['Package/Case'],
                    'Vds (V)': orig.Vds_Q1 || orig['Q1 Vds (V)'],
                    'Rds (mΩ)': orig.Rds_On_Max_Q1 || orig['Q1 Rds_On_Max (mΩ)'],
                    '相似度': '100%'
                });

                // 添加替代料
                alts.forEach(p => {
                    exportData.push({
                        '類型': '替代料',
                        '製造商': p.Manufacturer,
                        '料號': p.Partnumber,
                        '封裝': p.Package_Case || p['Package/Case'],
                        'Vds (V)': p.Vds_Q1 || p['Q1 Vds (V)'],
                        'Rds (mΩ)': p.Rds_On_Max_Q1 || p['Q1 Rds_On_Max (mΩ)'],
                        '相似度': `${p._similarity}%`
                    });
                });
            } else {
                // 一般查詢導出
                filename = `MOSFET_查詢結果_${new Date().toISOString().split('T')[0]}.xlsx`;

                this.currentDisplayData.data.forEach(p => {
                    exportData.push({
                        '製造商': p.Manufacturer,
                        '料號': p.Partnumber,
                        '封裝': p.Package_Case || p['Package/Case'],
                        'Vds (V)': p.Vds_Q1 || p['Q1 Vds (V)'],
                        'Rds (mΩ)': p.Rds_On_Max_Q1 || p['Q1 Rds_On_Max (mΩ)'],
                        '極性': p.Transistor_Polarity || p['Transistor Polarity'],
                        '通道數': p.Number_of_Channels
                    });
                });
            }

            // 使用 SheetJS 導出
            if (typeof XLSX === 'undefined') {
                alert('Excel 導出功能尚未載入，請稍後再試！');
                return;
            }

            const ws = XLSX.utils.json_to_sheet(exportData);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "查詢結果");

            // 自動調整欄寬
            const colWidths = Object.keys(exportData[0] || {}).map(key => ({
                wch: Math.max(key.length, 15)
            }));
            ws['!cols'] = colWidths;

            // 下載文件
            XLSX.writeFile(wb, filename);

            // 顯示成功訊息
            this.showExportSuccess();

        } catch (error) {
            console.error('導出 Excel 失敗:', error);
            alert('導出失敗：' + error.message);
        }
    }

    showExportSuccess() {
        const toast = document.createElement('div');
        toast.className = 'export-toast';
        toast.innerHTML = '<i class="fas fa-check-circle"></i> Excel 導出成功！';
        document.body.appendChild(toast);

        setTimeout(() => {
            toast.style.opacity = '0';
            setTimeout(() => toast.remove(), 300);
        }, 2000);
    }

    // === 相似度評分（保持原有邏輯） ===
    calcSim(originalPart, alternativePart) {
        if (!originalPart || !alternativePart) return 0;

        // 1) 硬性條件：封裝需標準化後完全一致
        const originalPackage = this.normalizePackageName(originalPart.Package_Case);
        const alternativePackage = this.normalizePackageName(alternativePart.Package_Case);
        if (!originalPackage || !alternativePackage || originalPackage !== alternativePackage) {
            return 0;
        }

        const isDualMos = String(originalPart.Number_of_Channels || '').trim() === '2';

        // 2) 通過硬條件 → 基礎 60 分
        let score = 60;

        if (isDualMos) {
            // 雙通道：Q1/Q2 各自打分後取較低者，再加到基礎分
            const q1Score = this.calculateChannelSimilarity(originalPart, alternativePart, 'Q1');
            const q2Score = this.calculateChannelSimilarity(originalPart, alternativePart, 'Q2');
            const channelScore = Math.min(q1Score, q2Score);
            return score + channelScore; // 最終分
        } else {
            // 單通道：依 app.js 的加分項（Rds、Vgs_Max、Qg、ESD）
            // Rds_On_Max_Q1（越小越好，滿分 10）
            score += this._scoreRds(originalPart.Rds_On_Max_Q1, alternativePart.Rds_On_Max_Q1);

            // Vgs_Max_Q1（在原值±20% ≈ ratio>=0.8 給滿分，否則 0~10 線性）
            score += this._scoreVgsMax(originalPart.Vgs_Max_Q1, alternativePart.Vgs_Max_Q1);

            // Qg_Typ_Q1（越小越好，滿分 10；若原件無值直接給滿分）
            score += this._scoreQg(originalPart.Qg_Typ_Q1, alternativePart.Qg_Typ_Q1);

            // ESD_Diodes（相同或替代更好給 10）
            score += this._scoreEsd(originalPart.ESD_Diodes, alternativePart.ESD_Diodes);

            return score;
        }
    }

    // === 單通道加分：與 app.js 的 calculateChannelSimilarity 完全一致 ===
    calculateChannelSimilarity(originalPart, alternativePart, channel /* 'Q1' | 'Q2' */) {
        let channelScore = 0;

        // 1. Rds_On_Max（越小越好）- 10分
        channelScore += this._scoreRds(
            originalPart[`Rds_On_Max_${channel}`],
            alternativePart[`Rds_On_Max_${channel}`]
        );

        // 2. Vgs_Max（±20% 以內給滿分）- 10分
        channelScore += this._scoreVgsMax(
            originalPart[`Vgs_Max_${channel}`],
            alternativePart[`Vgs_Max_${channel}`]
        );

        // 3. Qg_Typ（越小越好）- 10分
        channelScore += this._scoreQg(
            originalPart[`Qg_Typ_${channel}`],
            alternativePart[`Qg_Typ_${channel}`]
        );

        // 4. ESD_Diodes（相同或更好給滿分）- 10分
        // 注意：ESD_Diodes 是整個 MOSFET 的屬性，不區分 Q1/Q2
        channelScore += this._scoreEsd(
            originalPart.ESD_Diodes,
            alternativePart.ESD_Diodes
        );

        return channelScore; // 單通道最高 40 分（與 app.js 一致）
    }

    // === 各項加分子函式（對齊 app.js） ===
    _scoreRds(orig, alt) {
        if (!orig || orig === '-' || orig === '' || orig === 'NULL') return 10;
        if (!(orig && alt) || isNaN(parseFloat(orig)) || isNaN(parseFloat(alt))) return 0;
        const o = parseFloat(orig), a = parseFloat(alt);
        if (o <= 0 || a <= 0) return 0;
        if (a <= o) return 10;
        const ratio = o / a;                     // 允許差到 2 倍（ratio >= 0.5）
        if (ratio >= 0.5) return Math.max(0, Math.round(10 * (ratio - 0.5) / 0.5));
        return 0;
    }

    _scoreVgsMax(orig, alt) {
        if (!orig || orig === '-' || orig === '' || orig === 'NULL') return 10;
        if (!(orig && alt) || isNaN(parseFloat(orig)) || isNaN(parseFloat(alt))) return 0;
        const o = parseFloat(orig), a = parseFloat(alt);
        if (o <= 0 || a <= 0) return 0;
        const ratio = Math.min(o, a) / Math.max(o, a); // 兩者接近給高分
        if (ratio >= 0.8) return 10;
        if (ratio >= 0.6) return Math.max(0, Math.round(10 * (ratio - 0.6) / 0.2));
        return 0;
    }

    _scoreQg(orig, alt) {
        if (!orig || orig === '-' || orig === '' || orig === 'NULL') return 10;
        if (!(orig && alt) || isNaN(parseFloat(orig)) || isNaN(parseFloat(alt))) return 0;
        const o = parseFloat(orig), a = parseFloat(alt);
        if (o <= 0 || a <= 0) return 0;
        if (a <= o) return 10;
        const ratio = o / a;                     // 容許到 2 倍（ratio >= 0.5）
        if (ratio >= 0.5) return Math.max(0, Math.round(10 * (ratio - 0.5) / 0.5));
        return 0;
    }

    _scoreEsd(orig, alt) {
        if (!orig || !alt) return 0;
        if (orig === alt) return 10;
        if (alt === 'Yes' && orig !== 'Yes') return 10;
        return 0;
    }

    // === 封裝標準化：與 app.js 保持完全一致的邏輯 ===
    normalizePackageName(packageName) {
        if (!packageName || packageName === '-' || packageName === '' || packageName === 'NULL') {
            return null;
        }

        // 清理封裝名稱（與 app.js 一致）
        const cleanPackage = packageName.trim()
            .replace(/[™®]/g, '')
            .replace(/\s+/g, ' ');

        // 建立快速查找的 Map（優化效能）
        if (!this._packageLookupMap) {
            this._packageLookupMap = new Map();
            for (const [standardName, variants] of Object.entries(this.packageNormalizationMap)) {
                for (const variant of variants) {
                    this._packageLookupMap.set(variant.toLowerCase(), standardName);
                }
            }
        }

        // 完全匹配查找
        const lowerPackage = cleanPackage.toLowerCase();
        if (this._packageLookupMap.has(lowerPackage)) {
            return this._packageLookupMap.get(lowerPackage);
        }

        // 如果找不到匹配，返回原始封裝名稱
        return packageName;
    }




    // === 舊版封裝正規化（已棄用，保留供向後兼容） ===
    normalizePackage(pkg) {
        if (!pkg || pkg === '-' || pkg === 'NULL') return null;
        return this.normalizePackageName(pkg);
    }


    // === 你原本的封裝對照（保留；可逐步擴充） ===
    createPackageNormalizationMap() {
        return {
            'SOT-23': [
                'SOT-23', 'SOT23', 'TO-236AB', 'TO-236AB (SOT23)', 'SOT-23 (TO-236)', 
                'SOT23 (TO-236AB)', 'PG-SOT-23', 'PG-SOT23', 'SOT-23-3', 'SC59', 
                'SC-59', 'SOT-23/SUPERSOT-23', 'SUPERSOT-23', 'TO-236 (SOT-23)',
                'SOT-23 (TO-236)', 'TO-236', 'SOT-23-3L', 'SOT-23 6L', 'SOT-23 6L-1',
                'Micro3 (SOT-23)', 'Micro3™ (SOT-23)', 'Micro3TM (SOT-23)', 
                'SOT23F', 'SOT-23 (Type DN)', 'SOT23 (Type DN)', 'PG-SOT23-3'
            ],
        
            'SO-8': [
                'SO-8', 'SO8', 'SOIC8', 'SOIC-8', 'SOP-8', 'SOP8', 'SOIC8 (SO-8)', 
                'PG-DSO-8', 'SM-8', 'SO-8 FL', 'SO-8FL', 'SO8FL', 'SOIC8 CASE 751EB', 
                'SOT96-1', 'SO8 (SOT96-1)', 'PG-SO 8', 'SOP-8L', 'DUAL SO8FL', 
                'SO8FL Dual', 'DUAL SO8-FL', 'SM-8 (8 LEAD SOT223)'
            ],
            
            'PowerPAK SO-8': [
                'PowerPAK SO-8', 'PowerPAK SO-8L', 'PowerPAK SO-8S', 'PowerPAK SO-8SW',
                'PowerPAK SO-8 Single', 'PowerPAK SO-8 Dual'
            ],
            
            'DFN5/DFNW5': [
                'DFN5', 'DFNW5', 'DFN5 (SO-8FL)', 'DFNW5 (SO-8FL)', 'DFN5 (SO8FL)', 
                'DFN5 (SO-8 FL)', 'DFNW5 (SO8FL)', 'DFN5 5x6', 'DFN5 5x6, 1.27P (SO-8FL)',
                'DFN5 / DFNW5', 'DFN5/DFNW5', 'DFN5, CASE 506EZ', 'DFN5 (SO8FL WF) CASE 507BA',
                'DFNW5 SO8-FL', 'DFNW5 (SO-8FL)', 'DFNW5 (SO8FL) CASE 507BA',
                'DFNW5 (SO8-FL, CASE 507BD)', 'DFNW5 (SO8FL)'
            ],
			
			'TO-220': [
                'TO-220', 'TO-220AB', 'TO-220-3LD', 'TO-220-3',
                'PG-TO220-3', 'PG-TO 220', 'PG-TO 220-3', 'TO-220AB-L',
                'TO-220-3L', 'PG-TO220', 'PG-TO 220', 'TO-220-3-LD',
                'TO-220 3-Lead', 'TO-220AB CASE 340AT', 'TO-220-3LD CASE 340AT',
                'TO220', 'TO220AB', 'TO-220 AB', 'TO220-3', 'TO-220-3 LEAD',
                'TO-220-3F', 'TO-220Pak', 'SOT78 (TO220AB)', 'SOT78 (TO-220AB)',
                'TO-220AB (SOT78)', 'PG-TO220-3-1', 'TO-220-3L'
            ],

            'TO-220FP': [
                'TO-220 Fullpack', 'TO-220 FULLPAK', 'TO-220 Full-Pak',
                'Thin-Lead TO-220 FULLPAK', 'TO-220 FULLPAK Thin Lead',
                'TO-220FP ultra narrow leads', 'TO-220F-3SG',
                'TO-220 Fullpack, 3-Lead', 'PG-TO220 FullPAK', 'PG-TO220-FP',
                'TO-220FP', 'TO-220-FP', 'Overmolded TO-220',
                'Isolated TO-220', 'ISOLATED TO-220', 'ITO-220AB-F',
				'Thin-lead TO-220 FULLPAK', 'TO-220F', 'TO-220 Fullpack / TO-220F-3SG CASE 221AT'
            ],
        
            'DPAK/TO-252': [
                'DPAK', 'D-PAK', 'TO-252', 'TO-252AA', 'TO-252-3',
                'DPAK (TO-252)', 'TO-252 (DPAK)', 'DPAK3', 'D-Pak',
                'DPAK3 (TO-252 3 LD)', 'PG-TO252', 'PG-TO252-3',
                'TO252', 'TO252AA', 'D-PAK (TO-252AA)', 'DPAK (SOT428)',
                'TO-252-3L', 'TO-252 3 LD', 'STO-252', 'GSTO-252',
                'PG-TO252-3-11', 'PG-TO252-3-313', 'PG-TO-252-3',
                'DPAK3 (TO-252 3LD)', 'TO-252 (D-PAK)', 'D-PAK (TO-252)',
                'TO252-3L', 'TO252 (DPAK)', 'TO252-4L', 'TO-252AA',
                'DPAK/IPAK', 'P-TO252-3', 'PG-TO 252-3', 'PG-TO 252 (DPAK)',
                'TO-252-3', 'DPAK (TO-252) / IPAK (TO-251)', 'TO-252-5'
            ],
        
            'D2PAK/TO-263': [
                'D2PAK', 'D2-PAK', 'D²PAK', 'TO-263', 'TO-263AB', 'TO-263AA',
                'D2PAK (TO-263)', 'TO-263 (D2PAK)', 'D2PAK-3', 'TO-263-3',
                'PG-TO263', 'PG-TO263-3', 'PG-TO 263', 'PG-TO 263-3',
                'D2Pak', 'D2-Pak', 'TO263', 'TO263AB', 'D2PAK (SOT404)',
                'SOT404', 'SOT404 (D2PAK)', 'SOT-404', 'D2PAK (TO-263AB)',
                'TO-263AB (D2PAK)', 'TO-263-3-2', 'PG-TO263-3-2',
                'D2PAK-7', 'TO-263-7', 'TO-263-7L', 'D2PAK-7PIN',
                'D2PAK-7Pin', 'TO-263-7XL', 'TO-263-7L XL', 'PG-TO263-7',
                'PG-TO263-7-U01', 'PG-TO263-7-3', 'PG-TO263-7-11',
                'D²PAK (TO-263)', 'TO-263 (D²PAK)', 'TO-263HV',
                'TO-263 (7-lead)', 'TO263AB-L', 'D2PAK-3 (TO-263, 3-LEAD)',
                'D2PAK-3 (TO-263)', 'PG-TO 263-3 (D²PAK)', 'PG-TO263-3 (D²PAK)',
                'TO263AB (D2PAK)', 'D2PAK (TO-263-7L)', 'TO-263-7L'
            ],
        
            'TO-247': [
                'TO-247', 'TO-247-3', 'TO-247-4', 'TO-247-3L', 
                'TO-247-4L', 'PG-TO247-3', 'PG-TO 247', 'TO-247AD-3LD', 'TO-247AD-4L',
                'TO247', 'TO247-4', 'TO-247 AD', 'TO-247-3LD', 'TO-247-4L Plus',
                'TO-247-4L LP', 'TO-247AC CASE 340E', 'TO247-4 Standard',
                'PG-TO247-3-U06', 'PG-TO247-4', 'PG-TO247-4-U02', 'PG-TO247-4-U07',
                'PG-TO 247-3', 'PG-TO 247-4', 'TO-247 long leads', 'ISO TO-247',
                'ISOPLUS247', 'TO-247HV', 'TO-247PLUS-HV', 'ISO247-3L',
                'TO-247-4L LP', 'PG-TO247-4-3', 'PG-TO247-4-PLUS-NT14',
                'TO-247AD 4L', 'TO-247-4L', 'TO-247AC', 'TO-247AD'
            ],
        
            'Super-247': [
                'Super-247', 'Max247', 'Super247', 'MAX247'
            ],
        
            'SOT-223': [
                'SOT-223', 'SOT223', 'PG-SOT223', 'SOT-223 (TO-261)', 'SC-73', 
                'SC-73 (SOT223)', 'TO-261', 'PG-SOT223-4', 'PG-SOT223-4-1',
                'SOT-223-2L', 'SOT223 (Type DN)', 'SOT-223 (TO-261)', 
                'SOT-223, DFN6'
            ],
        
            'PG-TDSON-8': [
                'PG-TDSON-8', 'PG-TDSON-8-33', 'PG-TDSON-8-34', 'PG-TDSON-8-43',
                'PG-TDSON-8-53', 'PG-TDSON-8-60', 'PG-TDSON-8-61',
                'TDSON-8', 'TSON-8', 'PG-TSON-8', 'SSO8 dual (TDSON-8-4)',
                'PG-TDSON-8 FL', 'TDSON-8 FL', 'PG-TDSON-8-4', 'PG-TDSON-8-10',
                'PG-WSON-8', 'PG-WSON-8-2', 'TSON-8-3', 'PG-TSON-8-3',
                'PG-TISON-8', 'PG-TISON8-4'
            ],
        
            'PG-TSDSON-8': [
                'PG-TSDSON-8', 'PG-TSDSON-8 FL', 'PG-TSDSON-8-32', 
                'PG-TSDSON-8-33', 'PG-TSDSON-8-44', 'PG-TSDSON-8-39',
                'PG-TSDSON-8LTI'
            ],
        
            'SOT-323/SC-70': [
                'SOT-323', 'SOT323', 'SC-70', 'SC70', 'SOT323 (SC-70)', 'SC-70 (SOT323)', 
                'PG-SOT-323', 'SC-70 (6 leads)', 'SOT-323', 'PowerPAK SC-70',
                'PowerPAK SC-70-6L', 'Thin PowerPAK SC-70', 'SOT323 (SC70)',
                'SC-70 (SOT-323)', 'SC-70 (6-LEADS)'
            ],
        
            'SOT-363/SC-88': [
                'SOT-363', 'SOT363', 'SC-88', 'SC88', 'TSSOP6', 'SOT363 (SC-88)', 
                'SC-88/SC70-6/SOT-363', 'PG-SOT-363', 'SC-88 (SOT-363)', 'TSSOP6 (SOT363)',
                'SC-88 (SC-70 6 Lead)',
                'SC-88/SC-70 6 Lead', 'SC88FL / MCPH6', 'MCPH6 SC-88, SOT-363',
                'SOT363 (TSSOP6)', 'TSSOP6 (SOT363)', 'SC70-6',
                'SC-88 (6-LEADS)', 'SOT363 (Standard)', 'PG-SOT363', 'SC-88/SC70-6'
            ],
            
            'SOT-353': [
                'SOT-353', 'SOT353', 'SC-74A'
            ],
        
            'DirectFET': [
                'DirectFET', 'DirectFET Medium Can', 'DirectFET Large Can',
                'DirectFET Large Can (L8)', 'DirectFET™ Large Can (LA)',
                'DirectFET2 Large Can (L8)', 'DirectFET MX', 'DirectFET MZ',
                'DirectFET MT', 'DirectFET ME', 'DirectFET MN Outline',
                'DirectFET® ME', 'DirectFET MZ Outline', 'Direct FET Large Can (L8)'
            ],
        
            'WLCSP': [
                'WLCSP4', 'WLCSP6', 'WLCSP9', 'CSP4', 'MICRO FOOT CSP',
                'MICRO FOOT® 1.5 x 1 SMD', 'MICRO FOOT 1 x 1',
                'MICRO FOOT® 0.8 x 0.8 mm', 'WL-CSP', 'MICRO FOOT (WL-CSP)',
                'MICRO FOOT® 1.6 x 1.6', 'MICRO FOOT', 'MICRO FOOT 1x1',
                'MICRO FOOT® 6-Bump', 'MICRO FOOT 4-Bump', 'MICRO FOOT 0.8 x 0.8',
                'MICRO FOOT® 2.4 x 2 mm (30 Bumps)', 'MicroFOOT® 2x2NB'
            ],
        
            'TSOP-6': [
                'TSOP-6', 'TSOP6', 'P-TSOP6-6', 'PG-TSOP-6', 'PG-TSOP6',
                'SC-74', 'SC-74; TSOP6 (SOT457)', 'SOT457', 'SOT457 (TSOP6)',
                'TSOP6 (SOT457)', 'TSOP6 (SC-74)', 'PG-TSOP-6-1', 
                'SC-74 (TSOP6)', 'SOT457 (SC-74)', 'SOT457; TSOP6 (SC-74)'
            ],
            
            'TSSOP': [
                'TSSOP-8', 'TSSOP-8L', 'TSSOP8', 'TSSOP-16', 'TSSOP16'
            ],
            
            'TSOT-23-6': [
                'TSOT-23-6', 'TSOT23-6', 'TSOT23 6-Lead', 'TSOT-23-6 (SUPERSOT-6)',
                'TSOT-23-6 (SUPERSOT™-6)', 'TSOT23 6-Lead SUPERSOT-6',
                'SSOT-6', 'SUPERSOT-6', 'TSOT23', 'TSOT23 6-Lead (SUPERSOT-6)'
            ],
        
            'PowerPAK': [
                'PowerPAK 1212-8', 'PowerPAK 8 x 8', 'PowerPAK 10 x 12', 
                'PowerPAK SC-70', 'PowerPAK ChipFET', 'PowerPAK 1212-8S', 
                'PowerPAK 8 x 8L', 'PowerPAIR 3 x 3', 'PowerPAIR 6 x 5',
                'PowerPAK 1212-8PT', 'PowerPAK 1212-8T', 'PowerPAK 1212-F',
                'PowerPAK 1212-8SCD', 'PowerPAK 1212-8SH', 'PowerPAK 1212-Single',
                'PowerPAK 0806', 'PowerPAK 8 x 8FL', 'PowerPAK 8 x 8LR',
                'PowerPAIR 3 x 3S', 'PowerPAIR 3 x 3F', 'PowerPAIR 3 x 3FDC',
                'PowerPAIR 3 x 3FS', 'PowerPAIR 6 x 5FS', 'PowerPAIR 6 x 5F',
                'PowerPAIR 6 x 3.7', 'Power Clip 56', '1206-8 ChipFET',
                'PowerPAK® ChipFET®', 'PowerPAK ChipFET Single', 'PowerPAK® ChipFET® Dual',
                'Thin PowerPAK 1212-8'
            ],
        
            'LFPAK': [
                'LFPAK', 'LFPAK33', 'LFPAK56', 'LFPAK88', 'LFPAK (SOT669)', 
                'LFPAK56D', 'LFPAK56E', 'CCPAK1212', 'MLPAK33', 'MLPAK56', 
                'LFPAK8', 'LFPAK4', 'LFPAK2', 'LFPAK56-UL 2595', 
                'LFPAK56-UL 2595 (SOT1023A)', 'LFPAK33 (SOT1210)', 
                'LFPAK88 (SOT1235)', 'CCPAK1212i', 'MLPAK33 (SOT8002-1)', 
                'MLPAK33 (SOT8002-2)', 'MLPAK33 (SOT8002)', 
                'MLPAK56-WF (SOT8038-2)', 'LFPAK8 3.3x3.3', 
                'LFPAK8 (CASE 760AD)', 'LFPAK8 3.3x3.3 CASE 760AD'
            ],
        
            'Power-SO8': [
                'Power-SO8', 'LFPAK56; Power-SO8', 'LFPAK (Power-SO8)', 
                'LFPAK56 (Power-SO8)', 'LFPAK56E; Power-SO8 (SOT1023)'
            ],
        
            'PowerDI': [
                'PowerDI3333-8', 'PowerDI5060-8', 'PowerDI8080-5', 'PowerDI1015-16', 
                'POWERDI3333-8', 'POWERDI5060-8', 'PowerDI3333-8 (Type UX)',
                'PowerDI5060-8/SWP', 'POWERDI1012-8', 'PowerDI3333-8 (Type UXB)',
                'PowerDI3333-8 (Type UXC)', 'PowerDI3333-8 (Type UXD)',
                'PowerDI5060-8/SWP (Type UX)', 'PowerDI5060-8/SWP (Type UXD)',
                'PowerDI5060-8 (Type C)', 'PowerDI5060-8 (Type E)', 'PowerDI5060-8 (Type K)',
                'PowerDI5060-8 (Type S)', 'PowerDI5060-8 (Type R)', 'PowerDI5060-8 (Type Q)',
                'PowerDI3333-8 (Type D)', 'PowerDI3333-8 (Type F)', 'PowerDI3333-8/SWP',
                'PowerDI3333-8/SWP (Type UX)', 'PowerDI3333-8/SWP (Type UXD)',
                'PowerDI5060-8/SWP (Type UXC)', 'PowerDI5060-8 (SWP)',
                'PowerDI5060-8 (SWP) (Type UX)', 'PowerDI5060-8 (SWP) (Type Q)',
                'PowerDI5060-8 (SWP) (Type R)', 'POWERDI®3333-8', 'POWERDI®5060-8',
                'POWERDI®3333-8/SWP (Type UXD)', 'POWERDI 3333-8', 'POWERDI 5060-8',
                'PowerDI3333-8 (SWP) (Type UX)', 'PowerDI3333', 'PowerDI®3333-8 (Type UX)',
                'PowerDI®3333-8 (Type UXB)', 'PowerDI®3333-8/SWP (Type UXD)', 'POWERDI3333-8/SWP (Type UXD)'
            ],
        
            'DFN': [
                'DFN1006-3', 'DFN1010-6', 'DFN2020-6', 'DFN3333-8', 'DFN5060-8', 
                'DFN0606-3', 'DFN0603-3', 'U-DFN2020-6', 'X2-DFN1006-3', 'DFN2020MD-6',
                'DFN1006B-3', 'DFN1010D-3', 'DFN1412-6', 'DFN8', 'DFN3030-8', 
                'DFN3020B-8', 'DFN2020M-6', 'DFN2020MD-6 (SOT1220)',
                'DFN1010B-6', 'DFN1010B-6 (SOT1216)', 'DFN2020-6 (SOT1118)',
                'DFN0606-3 (SOT8001)', 'DFN1006-3 (SOT883)', 'DFN1006B-3 (SOT883B)',
                'DFN1010D-3 (SOT1215)', 'DFN1010D-3 (SOT8015)', 'DFN1412-6 (SOT1268)',
                'DFN0603-3 (SOT8013)', 'DFN1006-3L', 'DFN1010-6L', 'DFN2020B-6L',
                'DFN3333-8L', 'DFN3030B-8L', 'DFN3333B-8L', 'DFN5060-8L', 'DFN5060X-8L',
                'DFN5060B-8L', 'DFN3333S-8L', 'DFN5060S-8L', 'DFN2020MD-6',
                'DFN2020M-6 (SOT1220-2)', 'DFN2020MD-6 (SOT1220)', 'DFN2020M-6 (SOT1220-4)',
                'DFN2020D-6 (SOT1118D)', 'SOT1118', 'DSN1010-3 (SOT8007)', 'DSN1006-3 (SOT8026)',
                'DSN1006 (SOT8026)', 'DFN8 5x6', 'DFN8 5x6.15', 'DFN8 5x6.15 (Dual Cool)',
                'DFN8 5x6.15 CASE 506EG', 'DUAL COOL 33 (PQFN8)', 'DFN8 (SO-8FL Dual)',
                'TDFN9'
            ],
        
            'WDFN': [
                'WDFN6', 'WDFN8', 'WDFN9', 'WDFN12', 'WDFN6 2x2', 'WDFN8 3.3x3.3', 
                'MicroFET 2x2', 'WDFN6 (MicroFET 2x2)', 'µ8FL', 'WDFN8 (µ8FL)',
                'WDFN-6', 'WDFN6 2X2, 0.65P', 'WDFN6 2x2, 0.65P (MicroFET 2x2)',
                'WDFN6 2x3, 0.65P', 'WDFN8 3x1.9, 0.65P', 'WDFN8 3x3',
                'WDFN8 3.30x3.30x0.75, 0.65P', 'WDFN8 3.3x3.3, 0.65P',
                'WDFN8 3.3x3.3, 0.65P MLP', 'WDFN8 3.3x3.3, 0.65P CASE 511DR',
                'WDFN8 3.3x3.3, 0.65P (MLP 3.3x3.3)', 'WDFN8 3.3x3.3, 0.65P, Case 511DH',
                'WDFN8 3x3, 0.65P, Power 33', 'WDFN8 3x3, 0.65P (Power 33)',
                'WDFN8 3.3x3.3, 0.65P CASE 483AW', 'WDFN8 3.3x3.3, 0.65P CASE 511DQ',
                'WDFN8 3.3x3.3, 0.65P CASE 511AB', 'WDFN8 (3.3x3.3)', 'µ8FL (WDFN8)',
                'µ8FL (WDFN8 3.3x3.3 mm)', 'WDFN8 (µ8FL)', 'WDFN8 (CASE 511AB)',
                'WDFN8 3.30x3.30x0.75', 'WDFNW8', 'WDFNW8 (µ8FL)', 'Power33 (PQFN8)',
                'WQFN12', 'UDFN-6', 'UDFN6 1.6x1.6', 'UDFN6', 'MicroFET 1.6x1.6 Thin (UDFN6)'
            ],
        
            'TO-92': [
                'TO-92', 'TO-92 Compatible', 'E-Line', 'E-Line (TO-92 Compatible)', 
                'TO-226AA (TO-92)', 'TO-92-18RM', 'TO-92-18RM (TO-18 Lead Form)',
                'E-Line TO92 Compatible', 'E-Line TO92', 'E-Line TO-92',
                'TO92', 'E-Line TO-92 Compatible'
            ],
        
            'SOT-89': [
                'SOT-89', 'SOT89', 'SC-89', 'P-SOT89-4-2', 'PG-SOT89', 'PG-SOT-89',
                'SC-89 (3 leads)', 'SC-89 (Pb-Free)', 'SC-89 Dual (SOT-563F)',
                'SC-89 Dual (6 leads)', 'SC-89 (6-LEADS)', 'SC-89 (6 leads)'
            ],
        
            'ChipFET': [
                'ChipFET', '1206-8 ChipFET', 'PowerPAK ChipFET', 'ChipFET CASE 1206A',
                'ChipFET CASE 1206A STYLE 1'
            ],
        
            'I2PAK/TO-262': [
                'I2PAK', 'I²PAK', 'TO-262', 'TO-262AA',
                'I2PAK (TO-262)', 'TO-262 (I2PAK)', 'PG-TO262',
                'PG-TO262-3', 'I2PAK (SOT226)', 'SOT226', 'TO262',
                'PG-TO 262-3', 'PG-TO262-3-1', 'D2Pak TO-262',
                'D2Pak (TO-262)', 'I²PAK (TO-262)', 'I2PAK (TO-262, SOT226)',
                'I2PAK (SOT226, TO-262)', 'TO-262 (through-hole version)'
            ],
			
			'I2PAKFP/TO-281': [
                'I2PAKFP (TO-281)', 'I2PAKFP', 'I²PAKFP (TO-281)',
                'TO-281'
            ],
        
            'IPAK/TO-251': [
                'IPAK', 'I-PAK', 'TO-251', 'TO-251AA', 'IPAK (TO-251)',
                'TO-251 (IPAK)', 'PG-TO251', 'PG-TO251-3', 'TO251',
                'PG-TO 251 (IPAK)', 'I²PAK (TO-251AA)', 'I-Pak (TO-251AA)',
                'TO-251AA (I-PAK)', 'I-PAK (TO-251AA)', 'I-Pak',
                'I-Pak Leadform 701', 'DPAK3 (IPAK) CASE 369AR'
            ],
        
            'PowerFLAT': [
                'PowerFLAT 5x6', 'PowerFLAT™ 5x6', 'PowerFLAT 5x6 HV',
                'PowerFLAT™ 5x6 HV', 'PowerFLAT 5x6 VHV', 'PowerFLAT™ 5x6 VHV',
                'PowerFLAT 5x6 double island', 'PowerFLAT 8x8 HV',
                'PowerFLAT™ 8x8 HV', 'PowerFLAT 3.3x3.3', 'PowerFLAT™ 3.3x3.3',
                'PowerFLAT 2x2', 'PowerFLAT™ 2x2'
            ],
        
            'TOLL': [
                'TOLL', 'H-PSOF8L', 'H-PSOF8L 11.68x9.80', 'MO-299A',
                'MO-299A (TOLL)', 'TOLL CASE 100CU', 'POWERDI1012-8 (TOLL)',
                'POWERDI1012-8', 'sTOLL', 'TOLLK'
            ],
        
            'H-PSOF': [
                'H-PSOF8L', 'MO-299A', 'PG-HSOF-5-1', 'PG-HSOF-5-2',
                'PG-HSOF-5-4', 'PG-HSOF-5-5', 'PG-HSOF-8', 'PG-HSOF-8-1',
                'PG-HSOF-8-2', 'PG‑HSOF‑8', 'PG-LHSOF-4'
            ],
        
            'PG-VSON': [
                'PG-VSON-4', 'PG-VSON-6'
            ],
        
            'PG-HSOG': [
                'PG-HSOG-4', 'PG-HSOG-4-1', 'PG-HSOG-8', 'PG-HSOG-8-1'
            ],
        
            'PG-HDSOP': [
                'PG-HDSOP-10', 'PG-HDSOP-16', 'PG-HDSOP-16-1', 'PG-HDSOP-16-2',
                'PG-HDSOP-16-U03', 'PG-HDSOP-22', 'PG-HDSOP-22-3', 'PG-HDSOP-22-U03',
                'PG‑HDSOP‑16', 'PG‑HDSOP‑22', 'PG-HDSOP-22 (QDPAK)'
            ],
        
            'PG-LHDSO': [
                'PG-LHDSO-10-1', 'PG-LHDSO-10-2', 'PG-LHDSO-10-3'
            ],
        
            'SOT-26': [
                'SOT26', 'SOT-26', 'TSOT26', 'TSOT-26', 'U-DFN2020-6 (Type B)',
                'U-DFN2020-6 Type B', 'U-DFN2020-6'
            ],
        
            'PQFN': [
                'PQFN8', 'PQFN-8', 'PQFN8 3.3X3.3', 'PQFN8 3.3X3.3, 0.65P',
                'PQFN8 3.3 x 3.3, 0.65P', 'PQFN8 3.3 x 3.3, 0.65P (Power 33)',
                'PQFN8 5X6', 'PQFN8 5X6, 1.27P', 'PQFN8 5x6', 'PQFN8 5x6, 1.27P CASE 483AJ',
                'PQFN8 Power 56', 'Power 56 (PQFN8)', 'Power 56', 'Power56',
                'WDFN8 5 x 6, 1.27P (CASE 506DP)', 'WDFN8 5 x 6, 1.27P (Power 56) CASE 506DP',
                'PQFN8 5x6 CASE 483AF', 'PQFN8 5x6 (Power 56)', 'DFN8 5x6.15, 1.27P, DUAL COOL 56',
                'DUAL COOL 56', 'UDFN8 Dual Cool 56', 'PQFN-8 (CASE 483AE)',
                'PQFN8 8X8, 2P, DUAL COOL 88', 'Dual Cool® 88 PQFN8 8X8, 2P CASE 483AQG',
                'Power Clip 56 (PQFN8 5x6) CASE 483AR', 'Power Clip 56 (PQFN8 5x6)',
                'PQFN 5x6 mm', 'PQFN 5X6 mm', 'PQFN 5mm x 6mm', 'Dual PQFN 5x6 mm',
                'PQFN 3.3mm x 3.3mm', 'PQFN 2mm x 2mm', 'PQFN Dual 2mm x 2mm',
                'Dual PQFN 2mm x 2mm', 'WDFN8 3x3', 'WDFN8', 'DFNW8', 'TDFNW8',
                'Power 88', 'POWER 88', 'POWER 88 (CASE 507AP)', 'Power 88 (CASE 507AP)',
                'POWER 88 CASE 507AP', 'POWER 88 Dual Cool (TDFNW8)', 'Power 88 Dual Cool',
                'DFNW8 (CASE 507AP)', 'POWER 88 (DFNW8)', 'DFNW8 PQFN88',
                'TDFNW8 (Case 507AP)', 'TDFNW8 8.3x8.4, 2P, DUAL COOL',
                'TDFNW8 8.3x8.4, 2P, DUAL COOL, OPTION 2'
            ],
        
            'SOT-523': ['SOT-523', 'SOT523', 'SOT-523'],
            'SOT-563': ['SOT-563', 'SOT563', 'SOT-563'],
            'SOT-666': ['SOT-666', 'SOT666'],
            'SOT-416': ['SOT-416', 'SOT416', 'SOT416 (SC-75)', 'SC-75', 'SC-75 / SOT-416', 'SC-75 / SOT-416 (Pb-Free)', 'SC-75A'],
            'SOT-723': ['SOT-723', 'SOT723'],
            'SOT-883': ['SOT-883', 'SOT883', 'SOT883 (SC-101)', 'SOT-883 (XDFN3)', 'DFN1006-3 (SOT883)', 'DFN1006B-3 (SOT883B)', 'SOT883B'],
            'SOT-963': ['SOT-963', 'SOT963'],
            'SOT-426': ['SOT-426', 'SOT426'],
        
            'TO-3P': [
                'TO-3P', 'TO-3P-3LD', 'TO-3P-3L', 'TO-3PN', 'TO-3P-3LD CASE 340BZ',
                'TO-3PF', 'TO-3PF 3L', 'TO-3P / TO-247 / TO-268', 'TO-268HV / TO-247 / TO-264K',
                'TO-220 / TO-263 / TO-247 / TO-268HV', 'TO-263, TO-220, TO-3P',
                'TO-263 / TO-220 / TO-3P / TO-247', 'TO-247 / TO-3P', 'TO-247 / TO-268',
                'TO-3P / PLUS220 / PLUS220SMD', 'TO-3P (IXTQ), TO-268 (IXTT)'
            ],
        
            'TO-264': [
                'TO-264', 'TO-264 AA', 'TO-264P', 'TO-264K', 'PLUS 247 / TO-264',
                'PLUS-264', 'PLUS264', 'PLUS264TM', 'PLUS264TM (IXFB)', 'Plus264',
                'PLUS TO-264', 'PLUS 247', 'PLUS247', 'TO-264 PLUS', 'TO-247PLUS-HV'
            ],
        
            'TO-268': [
                'TO-268', 'TO-268HV', 'TO-268 (D3)', 'TO-268 (D3 PAK)', 'TO-268 AA',
                'TO-268S', 'TO-268-2L', 'TO-268 / TO-247', 'TO-268 / TO-3P / TO-247',
                'TO-268 (IXTT)', 'TO-268HV / TO-247 / TO-264K'
            ],
        
            'ISOPLUS': [
                'ISOPLUS247', 'ISOPLUS247 (IXFR)', 'ISOPLUS247 (Isolated Tab)',
                'ISOPLUS 247TM', 'ISOPLUS 247', 'ISOPLUS247 (isolated tab)',
                'ISOPLUS264', 'ISOPLUS264 (Electrically Isolated Tab)', 
                'ISOPLUS i5-Pak', 'ISOPLUS I5-Pak', 'ISOPLUS i4-Pak',
                'ISOPLUS i4-Pak (5-lead)', 'ISOPLUS i4™', 'ISOPLUS i4-PAC',
                'ISOPLUS220', 'ISOPLUS220SMD', 'ISOTOP', 'ISO247-3L', 'ISO TO-247',
                'Isolated Tab', 'Electrically Isolated Tab', 'PowerSMD',
                'Electrically Isolated Surface to Heatsink'
            ],
        
            'PLUS220': ['PLUS220', 'PLUS220SMD', 'TO-247 / PLUS220 / TO-268'],
        
            'miniBLOC': [
                'miniBLOC', 'miniBLOC, SOT-227 B', 'miniBLOC, SOT-227', 'miniBLOC SOT-227B',
                'miniBLOC (SOT-227)', 'miniBLOC (SOT-227B)', 'MiniBLOC SOT-227 B',
                'miniBLOC, SOT-227 B (IXFN)', 'miniBLOC (SOT-227 B)', 
                'miniBLOC (SOT-227B Outline)', 'SOT-227B (minibloc)'
            ],
            
            'SOT-227': [
                'SOT-227', 'SOT-227B', 'SOT-227 B', 'SOT227', 'SOT227B',
                'SOT-227 B (miniBLOC)', 'SOT-227B (miniBLOC)', 'SOT-227B (IXFN)',
                'SOT-227 miniBLOC', 'SOT-227B miniBLOC'
            ],
        
            'TO-204': ['TO-204 AA', 'TO-204 AE'],
        
            'EasyPACK': [
                'EasyPACK module', 'EasyPACK™ module', 'EasyPACK 2B module',
                'EasyPACK™ 2B module', 'EasyPACK 1B module', 'EasyPACK™',
                'EasyPACK', 'EasyDUAL module', '62 mm C-Series module',
                'EconoDUAL™3 module', 'XHP™2 module'
            ],
        
            'SMPD': ['SMPD', 'SMPD Package', 'SMPD (electrically isolated surface to heatsink)'],
            'H²PAK': ['H²PAK-2', 'H2PAK-2', 'H²PAK-6', 'H2PAK-6', 'H²PAK-7'],
            'HiP247': ['HiP247'],
            'ACEPACK': ['ACEPACK SMIT'],
            'TO-LL': ['TO-LL type A', 'TO-LL type A2'],
            'SOT-28FL': ['SOT-28FL', 'SOT-28FL / ECH8', 'ECH8'],
            'GPLUS264': ['GPLUS264'],
            'TCPAK': ['TCPAK57', 'TCPAK10', 'TCPAK10 5.1x7.5'],
            'ThinPAK': ['ThinPAK 5x6 SMD'],
            'XLLGA': ['XLLGA6', 'XLLGA3'],
            'XDFN': ['XDFNW3', 'XDFN3', 'SOT-883 (XDFN3)'],
            'CFD': ['CFD'],
            'EFCP': ['EFCP'],
            'Wafer': ['Wafer Sawn on Foil', 'Wafer Unsawn on Foil'],
            'MSOP': ['MSOP8', 'MSOP-8', 'MSOP-10', 'MSOP10'],
        
            'U-DFN': [
                'U-DFN2020-6', 'U-DFN2020-6 (Type B)', 'U-DFN2020-6 (Type E)',
                'U-DFN2020-6 (Type F)', 'U-DFN2020-6 Type E', 'U-DFN2020-6 Type F',
                'U-DFN2020-6 (Type G)', 'U-DFN2020-6 (SWP)', 'U-DFN2020-6 (SWP) (Type F)',
                'U-DFN2020-6/SWP', 'U-DFN2020-6/SWP (Type UXG)', 'U-DFN1616-6',
                'U-DFN1616-6 (Type F)', 'U-DFN1616-6 (Type K)', 'U-DFN1212-3',
                'U-DFN1212-3 (Type C)', 'U-DFN1006-3', 'U-DFN1006-3/SWP (Type UX)',
                'U-DFN3030-8', 'U-DFN3020-8 Type B', 'U-DFN2030-6', 'U-DFN2030-6 (Type B)',
                'U-DFN2523-6', 'U-QFN1515-12', 'U-WLB1515-9', 'U-WLB1515-9 (Type B)',
                'U-WLB1515-9 (Type C)', 'U-WLB1515-9 (Type F)', 'U-WLB1010-4',
                'U-WLB1010-4 (Type B)'
            ],
        
            'V-DFN': [
                'V-DFN2050-4', 'V-DFN3020-8', 'V-DFN3020-8 (Type N)', 'V-DFN3030-8',
                'V-DFN3030-8 (Type H)', 'V-DFN3030-8 (Type K)', 'V-DFN3030-8 (Type Q)',
                'V-DFN3333-8', 'V-DFN3333-8 (Type B)', 'V-DFN5045-12', 'V-DFN5045-12 (Type B)',
                'V-DFN5045-12 (Type C)'
            ],
        
            'W-DFN': ['W-DFN5020-6'],
        
            'X-DFN': [
                'X1-DFN1006-3', 'X1-DFN1212-3', 'X1-DFN1616-6', 'X1-DSN1010-4',
                'X1-DSN1010-4 (Type B)', 'X1-DSN1010-4 (Type C)', 'X1-WLB1818-4',
                'X1-WLB0808-4', 'X2-DFN0604-3', 'X2-DFN0606-3', 'X2-DFN0806-3',
                'X2-DFN0806-6', 'X2-DFN1006-3', 'X2-DFN1010-3', 'X2-DFN1010-4',
                'X2-DFN1010-6', 'X2-DFN1010-6 (Type UXC)', 'X2-DFN1310-6',
                'X2-DFN1310-6 (Type B)', 'X2-DFN2015-3', 'X2-DFN2020-6',
                'X2-DFN2020-6 (Type W)', 'X2-DSN1010-3', 'X2-DSN1212-4',
                'X2-DSN1515-9', 'X2-DSN1515-9 (Type B)', 'X2-TSN0808-4',
                'X2-TSN1510-6', 'X2-TSN1820-10', 'X2-WLB0808-4', 'X2-WLB0808-4 (Type B)',
                'X2-WLB1616-4', 'X3-DSN0808-4', 'X3-DSN2718-6', 'X3-DSN2718-6 (Type B)',
                'X3-DSN3518-6', 'X3-DSN3518-6 (Type B)', 'X4-DSN0607-3', 'X4-DSN0808-4',
                'X4-DSN1006-3', 'X4-DSN1006-3 (Type B)', 'X4-DSN1006-3 (Type C)',
                'X4-DSN1111-4', 'X4-DSN1111-4 (Type B)', 'X4-DSN1313-4', 'X4-DSN1515-9',
                'X4-DSN1717-4', 'X4-DSN1815-4', 'X4-DSN1818-6', 'X4-DSN2112-6',
                'X4-DSN2117-6', 'X4-DSN2718-6', 'X4-DSN3015-10', 'X4-DSN3027-14',
                'X4-DSN3118-6', 'X4-DSN3221-10', 'X4-DSN3415-10', 'X4-DSN3519-6',
                'X4-DSN6025-8'
            ],
        
            'PG-VITFN': ['PG-VITFN-10'],
            'PG-WHITFN': ['PG-WHITFN-10-1'],
            'PG-TTFN': ['PG-TTFN-9', 'PG-TTFN-9-1', 'PG-TTFN-9-3', 'PG‑TTFN‑9'],
            'PG-WHTFN': ['PG-WHTFN-9', 'PG‑WHTFN‑9'],
            'PG-WHSON': ['PG-WHSON-8'],
            'DFN-Special': ['DFN1411-3'],
            'SOT-Special': ['SOT23-6L', 'SOT23-6L-1', 'SOT-23 6L', 'SOT-23 6L-1'],
            'TO-227': ['TO-227']
        };
    }

    // ===== 以下代碼保持不變 =====
    
    async queryDatabase(intent) {

        if (intent.type === 'explain') {
            return this.getKnowledge?.(intent.parameters.topic);
        }

        let requestBody = {};

        if (intent.type === 'find_similar') {
            requestBody = {
                manufacturer_keyword: intent.parameters.partNumber || '',
                selected_manufacturer: intent.parameters.manufacturer || '',
                filter_manufacturer: intent.parameters.filterManufacturer || ''  // ✅ 正確：使用新的參數
            };
        } else if (intent.type === 'list_parts') {
            // ✅ 新增：優先處理料號查詢
            if (intent.parameters.partNumber) {
                requestBody.manufacturer_keyword = intent.parameters.partNumber;
				
				// ✅ 關鍵修正：明確告訴後端這不是尋找替代料
                requestBody.is_find_similar = false;
            }
            if (intent.parameters.application) requestBody.application_keyword = intent.parameters.application;
            if (intent.parameters.manufacturer) requestBody.manufacturer_combo = intent.parameters.manufacturer;
            if (intent.parameters.polarity) requestBody.polarity_combo = intent.parameters.polarity;
            if (intent.parameters.package) {
				requestBody.package_combo = intent.parameters.package;
				requestBody.skip_package_filter = true;  // ✅ 保留!告訴後端不要過濾封裝,前端會自己處理
			}
            if (intent.parameters.vds) {
                requestBody.Vds_Q1_operator = intent.parameters.vds.operator || '>=';
                requestBody.Vds_Q1_value = intent.parameters.vds.value;
            }
            if (intent.parameters.rds) {
                requestBody.Rds_On_Max_Q1_operator = intent.parameters.rds.operator || '<=';
                requestBody.Rds_On_Max_Q1_value = intent.parameters.rds.value;
            }
            // 🔧 新增：處理 Id 參數（Drain 電流）
            if (intent.parameters.id) {
                requestBody.Id_TC_25_Q1_operator = intent.parameters.id.operator || '>=';
                requestBody.Id_TC_25_Q1_value = intent.parameters.id.value;
            }
            // 🔧 新增：處理 Qg 參數（閘極電荷）
            if (intent.parameters.qg) {
                requestBody.Qg_Typ_Q1_operator = intent.parameters.qg.operator || '<=';
                requestBody.Qg_Typ_Q1_value = intent.parameters.qg.value;
            }
            // 🔧 新增：處理 Pd 參數（功率耗散）
            if (intent.parameters.pd) {
                requestBody.Pd_TC_25_Q1_operator = intent.parameters.pd.operator || '>=';
                requestBody.Pd_TC_25_Q1_value = intent.parameters.pd.value;
            }
            // 🔧 新增：處理 Vgs 參數（閘極電壓）
            if (intent.parameters.vgs) {
                requestBody.Vgs_Max_Q1_operator = intent.parameters.vgs.operator || '>=';
                requestBody.Vgs_Max_Q1_value = intent.parameters.vgs.value;
            }
            // 🔧 新增：處理 Vgs_th 參數（閘極閾值電壓）
            if (intent.parameters.vgs_th) {
                requestBody.Vgs_th_Typ_Q1_operator = intent.parameters.vgs_th.operator || '<=';
                requestBody.Vgs_th_Typ_Q1_value = intent.parameters.vgs_th.value;
            }
            // 🔧 新增：處理 ESD 參數（ESD 保護）
            if (intent.parameters.esd_diodes) {
                requestBody.esd_diodes_combo = intent.parameters.esd_diodes;
            }
        } else if (intent.type === 'compare') {
            if (intent.parameters.partNumbers?.length >= 2) {
                const results = await Promise.all(
                    intent.parameters.partNumbers.slice(0, 2).map(part =>
                        fetch(`${this.apiUrl}/search`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ manufacturer_keyword: part })
                        }).then(r => r.json())
                    )
                );
                
                // ✅ 修正：提取每個搜尋結果的第一筆數據
                const parts = results
                    .map(result => {
                        if (Array.isArray(result)) {
                            return result[0];
                        }
                        return result.data?.[0];
                    })
                    .filter(part => part !== undefined && part !== null);
                
                if (parts.length < 2) {
                    throw new Error(`無法找到足夠的料號進行比較。找到 ${parts.length} 筆資料，需要至少 2 筆。`);
                }
                
                return { type: 'compare', data: parts, partNumbers: intent.parameters.partNumbers };
            }
        }

        const response = await fetch(`${this.apiUrl}/search`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestBody)
        });

        let results = await response.json();
		
		// ============================================================
        // 🔧 優化說明：已移除前端封裝預過濾邏輯
        // ============================================================
        // 原因：
        // 1. 前端預過濾基於 AI 推測的封裝參數（intent.parameters.package）
        //    而非原始料號的實際封裝，容易造成大量誤判過濾
        // 2. calcSim() 函數已經正確處理封裝匹配（基於實際資料）
        //    封裝不匹配的替代料會自動得到 0 分，無需提前過濾
        // 3. 雙重過濾導致有效替代料被誤殺（50筆 → 1筆 → 最終1筆）
        //    移除後可正確處理（50筆 → calcSim過濾 → 最終11筆）
        // ============================================================
        
        console.log(`📊 [Chatbot] 後端返回 ${results?.data?.length || 0} 筆資料`);
        console.log(`✅ [Chatbot] 直接傳送到相似度計算，由 calcSim() 統一處理封裝匹配`);

        return results;
    }

    filterResults(intent) {
        let filtered = [...intent.parameters.sourceResults.data];
        
        if (intent.parameters.manufacturer) {
            filtered = filtered.filter(p => 
                p.Manufacturer?.toLowerCase() === intent.parameters.manufacturer.toLowerCase()
            );
        }
        
        if (intent.parameters.package) {
            const target = this.normalizePackage(intent.parameters.package);
            filtered = filtered.filter(p => this.normalizePackage(p.Package_Case) === target);
        }
        
        return {
            data: filtered,
            count: filtered.length,
            filtered: true,
            filterType: intent.parameters.manufacturer ? 'manufacturer' : 'package',
            filterValue: intent.parameters.manufacturer || intent.parameters.package
        };
    }

    // ===== UI helpers（保留） =====
    sendSuggestion(text) {
        document.getElementById('chatInput').value = text;
        this.sendMessage(text);
    }

    clearMessages() {
        if (!confirm('確定清除對話？')) return;
        
        document.getElementById('chatMessages').innerHTML = `
            <div class="welcome-message" id="welcomeMessage">
                <img src="/static/aichatbot.png" alt="AI Chatbot" style="width: 100px; height: 100px; margin-bottom: 20px;">
                <h2 style="font-size: 1.8rem; font-weight: 700; margin-bottom: 15px;">👋 您好！我是 MOSFET AI 助手</h2>
                <p style="font-size: 1.1rem; color: #6c757d; margin-bottom: 25px;">
                    我可以幫您查詢 MOSFET 替代料號、規格比較、參數篩選等資訊
                </p>
                <div style="background: linear-gradient(135deg, #667eea15 0%, #764ba215 100%); padding: 20px; border-radius: 12px; margin-bottom: 20px;">
                    <h4 style="color: #667eea; font-weight: 700; margin-bottom: 15px;">
                        <i class="fas fa-lightbulb" style="margin-right: 8px;"></i>
                        快速入門 - 點擊下方範例立即體驗
                    </h4>
                    <p style="font-size: 0.95rem; color: #6c757d; margin-bottom: 0;">
                        載入範例中... <i class="fas fa-spinner fa-spin"></i>
                    </p>
                </div>
            </div>
            <div class="suggestions" id="suggestions" style="display: none;">
                <!-- 動態載入的範例將顯示在這裡 -->
            </div>
        `;
        
        this.conversationHistory = [];
        this.lastQuery = null;
        this.lastResults = null;
        this.currentDisplayData = null;
        
        // 重新載入建議
        this.loadSuggestions();
        
        setTimeout(() => {
            this.addAssistantMessage('對話已清除 🔄');
        }, 300);
    }

    addUserMessage(msg) {
        const div = document.createElement('div');
        div.className = 'message user';
        div.innerHTML = `<div class="message-content">${this.esc(msg)}</div><div class="message-avatar"><i class="fas fa-user"></i></div>`;
        document.getElementById('chatMessages').appendChild(div);
        this.scroll();
    }

    addAssistantMessage(msg) {
        const div = document.createElement('div');
        div.className = 'message assistant';
        div.innerHTML = `<div class="message-avatar"><i class="fas fa-robot"></i></div><div class="message-content">${msg}</div>`;
        document.getElementById('chatMessages').appendChild(div);
        this.scroll();
        
        // 如果有數據，顯示導出按鈕
        if (this.currentDisplayData) {
            this.showExportButton();
        }
    }

    showExportButton() {
        // 移除舊按鈕
        const oldBtn = document.getElementById('exportExcelBtn');
        if (oldBtn) oldBtn.remove();

        // 創建新按鈕
        const btn = document.createElement('button');
        btn.id = 'exportExcelBtn';
        btn.className = 'export-excel-btn';
        btn.innerHTML = '<i class="fas fa-file-excel"></i> 導出 Excel';
        btn.onclick = () => this.exportToExcel();

        // 插入到最後一條助手訊息
        const messages = document.querySelectorAll('.message.assistant');
        const lastMessage = messages[messages.length - 1];
        if (lastMessage) {
            const content = lastMessage.querySelector('.message-content');
            content.appendChild(btn);
        }
    }

    showTyping() {
        const div = document.createElement('div');
        div.className = 'message assistant';
        div.id = 'typingIndicator';
        div.innerHTML = '<div class="message-avatar"><i class="fas fa-robot"></i></div><div class="typing-indicator show"><span></span><span></span><span></span></div>';
        document.getElementById('chatMessages').appendChild(div);
        this.scroll();
    }

    hideTyping() {
        document.getElementById('typingIndicator')?.remove();
    }

    // ✅ 新增：顯示廠商選單
    showManufacturerSelection(parts, originalIntent) {
        const partNumber = parts[0].Partnumber;
        
        // 建立廠商列表
        const manufacturers = [...new Set(parts.map(p => p.Manufacturer))];
        
        let html = `<div class="manufacturer-selection">
            <h4 style="color: #4a90e2; margin-bottom: 15px;">
                <i class="fas fa-question-circle"></i> 找到多個廠商的 ${partNumber}
            </h4>
            <p style="margin-bottom: 20px;">請選擇要作為原始料號的廠商：</p>
            <div class="manufacturer-buttons">`;
        
        manufacturers.forEach(mfg => {
            html += `<button class="manufacturer-btn" data-manufacturer="${mfg}">
                <i class="fas fa-industry"></i> ${mfg}
            </button>`;
        });
        
        html += `</div>
            <div style="margin-top: 15px; padding: 12px; background-color: #f8f9fa; border-radius: 8px;">
                <p style="margin: 0; color: #6c757d; font-size: 0.9em;">
                    <i class="fas fa-info-circle"></i> 
                    選擇後將以該廠商的 ${partNumber} 為基準搜尋替代料號
                </p>
            </div>
        </div>`;
        
        this.addAssistantMessage(html);
        
        // 綁定按鈕事件
        document.querySelectorAll('.manufacturer-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const selectedMfg = btn.getAttribute('data-manufacturer');
                this.handleManufacturerSelection(selectedMfg, originalIntent);
            });
        });
    }

    // ✅ 新增：處理廠商選擇
    async handleManufacturerSelection(manufacturer, originalIntent) {
        // 禁用所有按鈕
        document.querySelectorAll('.manufacturer-btn').forEach(btn => {
            btn.disabled = true;
            btn.style.opacity = '0.5';
        });
        
        // 顯示選擇結果
        this.addUserMessage(`選擇 ${manufacturer}`);
        this.showTyping();
        
        try {
            // 更新 intent 並重新查詢
            const updatedIntent = {
                ...originalIntent,
                parameters: {
                    ...originalIntent.parameters,
                    manufacturer: manufacturer
                }
            };
            
            // 重新查詢
            let results = await this.queryDatabase(updatedIntent);
            
            this.hideTyping();
            
            if (!results || !results.data || results.data.length === 0) {
                this.addAssistantMessage('<p class="text-muted">找不到替代料號</p>');
                return;
            }
            
            // 顯示結果
            const response = this.generateSimilarResponse(results, updatedIntent, true);
            this.addAssistantMessage(response);
            this.lastQuery = { intent: updatedIntent, results };
            
        } catch (error) {
            this.hideTyping();
            this.addAssistantMessage(`<p class="error-text">❌ 查詢失敗：${error.message}</p>`);
        }
    }

    setInputEnabled(enabled) {
        document.getElementById('chatInput').disabled = !enabled;
        document.getElementById('sendBtn').disabled = !enabled;
        document.getElementById('clearBtn').disabled = !enabled;
    }

    scroll() {
        const c = document.getElementById('chatMessages');
        c.scrollTop = c.scrollHeight;
    }

    esc(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // 動態載入建議範例
    async loadSuggestions() {
        try {
            const response = await fetch(`${this.apiUrl}/suggestions`);
            if (!response.ok) {
                throw new Error('無法載入建議');
            }
            
            const data = await response.json();
            this.renderSuggestions(data);
            
        } catch (error) {
            console.error('載入建議失敗:', error);
            // 如果載入失敗，顯示預設建議
            this.renderDefaultSuggestions();
        }
    }
    
    // 渲染建議範例
    renderSuggestions(data) {
        const suggestionsContainer = document.getElementById('suggestions');
        const welcomeMessage = document.getElementById('welcomeMessage');
        
        if (!data || !data.example_queries || data.example_queries.length === 0) {
            this.renderDefaultSuggestions();
            return;
        }
        
        // 儲存完整範例資料供浮動選單使用
        this.allExamples = data.example_queries;
        
        // 更新歡迎訊息中的載入提示
        const loadingText = welcomeMessage.querySelector('p:last-child');
        if (loadingText) {
            loadingText.innerHTML = `
                <strong style="color: #0071c5;">共 ${data.example_queries.length} 個範例</strong> - 點擊任一範例立即開始
            `;
        }
        
        // 分類範例
        const categories = {
            '基礎查詢': [],
            '進階參數': [],
            '應用場景': [],
            '廠商品牌': [],
            '封裝規格': [],
            '技術諮詢': []
        };
        
        data.example_queries.forEach((query, index) => {
            if (index < 2) categories['基礎查詢'].push(query);
            else if (index < 5) categories['進階參數'].push(query);
            else if (index < 8) categories['應用場景'].push(query);
            else if (index < 10) categories['廠商品牌'].push(query);
            else if (index < 12) categories['封裝規格'].push(query);
            else categories['技術諮詢'].push(query);
        });
        
        // 圖標映射
        const categoryIcons = {
            '基礎查詢': 'fa-search',
            '進階參數': 'fa-sliders-h',
            '應用場景': 'fa-microchip',
            '廠商品牌': 'fa-building',
            '封裝規格': 'fa-box',
            '技術諮詢': 'fa-question-circle'
        };
        
        let html = '';
        
        for (const [category, queries] of Object.entries(categories)) {
            if (queries.length === 0) continue;
            
            html += `
                <div class="suggestion-category-compact">
                    <div class="suggestion-category-title-compact">
                        <i class="fas ${categoryIcons[category]}"></i>
                        <span>${category}</span>
                    </div>
                    <div class="suggestion-chips-compact">
            `;
            
            queries.forEach(query => {
                const escapedQuery = this.esc(query).replace(/'/g, "\\'");
                html += `
                    <div class="suggestion-chip-compact" onclick="window.chatApp.sendSuggestion('${escapedQuery}')" title="${this.esc(query)}">
                        ${this.esc(query)}
                    </div>
                `;
            });
            
            html += `
                    </div>
                </div>
            `;
        }
        
        suggestionsContainer.innerHTML = html;
        suggestionsContainer.style.display = 'block';
        
        // 載入浮動選單的完整範例
        this.renderModalExamples(data);
    }
    
    // 預設建議（備用）
    renderDefaultSuggestions() {
        const suggestionsContainer = document.getElementById('suggestions');
        const welcomeMessage = document.getElementById('welcomeMessage');
        
        const loadingText = welcomeMessage.querySelector('p:last-child');
        if (loadingText) {
            loadingText.innerHTML = `
                <strong style="color: #0071c5;">點擊下方範例開始</strong>
            `;
        }
        
        const defaultQueries = [
            '找 2N7002 的替代料',
            '比較 IRF540 和 IRF640',
            '找 RDS 阻值小的, VGS 小的, ID>100A, N MOSFET',
            '找 6A 馬達控制用的 MOSFET'
        ];
        
        this.allExamples = defaultQueries;
        
        let html = `
            <div class="suggestion-category-compact">
                <div class="suggestion-category-title-compact">
                    <i class="fas fa-search"></i>
                    <span>快速範例</span>
                </div>
                <div class="suggestion-chips-compact">
        `;
        
        defaultQueries.forEach(query => {
            const escapedQuery = this.esc(query).replace(/'/g, "\\'");
            html += `
                <div class="suggestion-chip-compact" onclick="window.chatApp.sendSuggestion('${escapedQuery}')" title="${this.esc(query)}">
                    ${this.esc(query)}
                </div>
            `;
        });
        
        html += `
                </div>
            </div>
        `;
        
        suggestionsContainer.innerHTML = html;
        suggestionsContainer.style.display = 'block';
        
        // 載入浮動選單
        this.renderModalExamples({ example_queries: defaultQueries });
    }
    
    // 渲染浮動選單的完整範例
    renderModalExamples(data) {
        const modalBody = document.getElementById('examplesModalBody');
        
        if (!data || !data.example_queries || data.example_queries.length === 0) {
            modalBody.innerHTML = `
                <div style="text-align: center; padding: 40px; color: #6c757d;">
                    <i class="fas fa-exclamation-circle" style="font-size: 2rem; margin-bottom: 10px;"></i>
                    <p>無法載入範例</p>
                </div>
            `;
            return;
        }
        
        // 分類範例
        const categories = {
            '🔍 基礎查詢': [],
            '⚙️ 進階參數': [],
            '🔧 應用場景': [],
            '🏢 廠商品牌': [],
            '📦 封裝規格': [],
            '❓ 技術諮詢': []
        };
        
        data.example_queries.forEach((query, index) => {
            if (index < 2) categories['🔍 基礎查詢'].push(query);
            else if (index < 5) categories['⚙️ 進階參數'].push(query);
            else if (index < 8) categories['🔧 應用場景'].push(query);
            else if (index < 10) categories['🏢 廠商品牌'].push(query);
            else if (index < 12) categories['📦 封裝規格'].push(query);
            else categories['❓ 技術諮詢'].push(query);
        });
        
        let html = '';
        
        for (const [category, queries] of Object.entries(categories)) {
            if (queries.length === 0) continue;
            
            html += `
                <div class="suggestion-category">
                    <div class="suggestion-category-title">
                        ${category}
                    </div>
                    <div class="suggestion-category-grid">
            `;
            
            queries.forEach(query => {
                const escapedQuery = this.esc(query).replace(/'/g, "\\'");
                html += `
                    <div class="suggestion-chip" onclick="window.chatApp.sendSuggestionFromModal('${escapedQuery}')">
                        ${this.esc(query)}
                    </div>
                `;
            });
            
            html += `
                    </div>
                </div>
            `;
        }
        
        modalBody.innerHTML = html;
    }
    
    // 從浮動選單發送查詢（會關閉選單）
    sendSuggestionFromModal(text) {
        this.closeExamplesModal();
        setTimeout(() => {
            document.getElementById('chatInput').value = text;
            this.sendMessage(text);
        }, 300); // 等待選單關閉動畫完成
    }
    
    // 顯示範例選單
    showExamplesModal() {
        const modal = document.getElementById('examplesModal');
        modal.classList.add('show');
    }
    
    // 關閉範例選單
    closeExamplesModal() {
        const modal = document.getElementById('examplesModal');
        modal.classList.remove('show');
    }

    // ===== 新增：生成原料號資訊卡片 =====
    generateOriginalPartInfo(part) {
        if (!part) return '';
        
        // 判斷是單通道還是雙通道
        const isDualChannel = part.Number_of_Channels === '2';
        
        // 智能判斷要顯示 TC 還是 TA
        const idTCQ1 = part.Id_TC_25_Q1;
        const idTAQ1 = part.Id_TA_25_Q1;
        const pdTCQ1 = part.Pd_TC_25_Q1;
        const pdTAQ1 = part.Pd_TA_25_Q1;
        
        // 判斷 Q1 使用哪種 Id
        let idQ1 = '-';
        let idQ1Label = 'Id(TC = 25°C)';
        if (idTCQ1 && idTCQ1 !== '-' && idTCQ1 !== '' && idTCQ1 !== 'NULL') {
            idQ1 = idTCQ1 + ' A';
            idQ1Label = 'Id(TC = 25°C)';
        } else if (idTAQ1 && idTAQ1 !== '-' && idTAQ1 !== '' && idTAQ1 !== 'NULL') {
            idQ1 = idTAQ1 + ' A';
            idQ1Label = 'Id(TA = 25°C)';
        }
        
        // 判斷 Q1 使用哪種 Pd
        let pdQ1 = '-';
        let pdQ1Label = 'Pd(TC = 25°C)';
        if (pdTCQ1 && pdTCQ1 !== '-' && pdTCQ1 !== '' && pdTCQ1 !== 'NULL') {
            pdQ1 = pdTCQ1 + ' W';
            pdQ1Label = 'Pd(TC = 25°C)';
        } else if (pdTAQ1 && pdTAQ1 !== '-' && pdTAQ1 !== '' && pdTAQ1 !== 'NULL') {
            pdQ1 = pdTAQ1 + ' W';
            pdQ1Label = 'Pd(TA = 25°C)';
        }
        
        let html = `
        <div class="original-part-card">
            <div class="card-title">
                <i class="fas fa-microchip"></i>
                原始料號詳細資訊
            </div>
            
            <div class="original-part-info-grid">
                <div class="original-part-info-item">
                    <strong>料號:</strong>
                    <span>${part.Partnumber || '-'}</span>
                </div>
                <div class="original-part-info-item">
                    <strong>製造商:</strong>
                    <span>${part.Manufacturer || '-'}</span>
                </div>
                <div class="original-part-info-item">
                    <strong>封裝:</strong>
                    <span>${part.Package_Case || '-'}</span>
                </div>
                <div class="original-part-info-item">
                    <strong>晶體管極性:</strong>
                    <span>${part.Transistor_Polarity || '-'}</span>
                </div>
                <div class="original-part-info-item">
                    <strong>通道數:</strong>
                    <span>${part.Number_of_Channels || '-'}</span>
                </div>
                <div class="original-part-info-item">
                    <strong>技術:</strong>
                    <span>${part.Technology || '-'}</span>
                </div>
            </div>`;
        
        // 電氣特性
        if (isDualChannel) {
            // 雙通道
            const idTCQ2 = part.Id_TC_25_Q2;
            const idTAQ2 = part.Id_TA_25_Q2;
            const pdTCQ2 = part.Pd_TC_25_Q2;
            const pdTAQ2 = part.Pd_TA_25_Q2;
            
            let idQ2 = '-';
            let idQ2Label = 'Id(TC = 25°C)';
            if (idTCQ2 && idTCQ2 !== '-' && idTCQ2 !== '' && idTCQ2 !== 'NULL') {
                idQ2 = idTCQ2 + ' A';
                idQ2Label = 'Id(TC = 25°C)';
            } else if (idTAQ2 && idTAQ2 !== '-' && idTAQ2 !== '' && idTAQ2 !== 'NULL') {
                idQ2 = idTAQ2 + ' A';
                idQ2Label = 'Id(TA = 25°C)';
            }
            
            let pdQ2 = '-';
            let pdQ2Label = 'Pd(TC = 25°C)';
            if (pdTCQ2 && pdTCQ2 !== '-' && pdTCQ2 !== '' && pdTCQ2 !== 'NULL') {
                pdQ2 = pdTCQ2 + ' W';
                pdQ2Label = 'Pd(TC = 25°C)';
            } else if (pdTAQ2 && pdTAQ2 !== '-' && pdTAQ2 !== '' && pdTAQ2 !== 'NULL') {
                pdQ2 = pdTAQ2 + ' W';
                pdQ2Label = 'Pd(TA = 25°C)';
            }
            
            html += `
            <div class="original-part-specs">
                <div class="row">
                    <div class="col-md-6">
                        <div class="specs-header">Q1 特性</div>
                        <div class="specs-body">
                            <div class="specs-grid">
                                <div class="spec-item"><strong>Vds:</strong> ${part.Vds_Q1 || '-'} ${part.Vds_Q1 && part.Vds_Q1 !== '-' ? 'V' : ''}</div>
                                <div class="spec-item"><strong>${idQ1Label}:</strong> ${idQ1}</div>
                                <div class="spec-item"><strong>${pdQ1Label}:</strong> ${pdQ1}</div>
                                <div class="spec-item"><strong>Rds(on)_Max:</strong> ${part.Rds_On_Max_Q1 || '-'} ${part.Rds_On_Max_Q1 && part.Rds_On_Max_Q1 !== '-' ? 'Ω' : ''}</div>
                                <div class="spec-item"><strong>Vgs_Max:</strong> ${part.Vgs_Max_Q1 || '-'} ${part.Vgs_Max_Q1 && part.Vgs_Max_Q1 !== '-' ? 'V' : ''}</div>
                                <div class="spec-item"><strong>Qg_Typ:</strong> ${part.Qg_Typ_Q1 || '-'}</div>
                            </div>
                        </div>
                    </div>
                    <div class="col-md-6">
                        <div class="specs-header">Q2 特性</div>
                        <div class="specs-body">
                            <div class="specs-grid">
                                <div class="spec-item"><strong>Vds:</strong> ${part.Vds_Q2 || '-'} ${part.Vds_Q2 && part.Vds_Q2 !== '-' ? 'V' : ''}</div>
                                <div class="spec-item"><strong>${idQ2Label}:</strong> ${idQ2}</div>
                                <div class="spec-item"><strong>${pdQ2Label}:</strong> ${pdQ2}</div>
                                <div class="spec-item"><strong>Rds(on)_Max:</strong> ${part.Rds_On_Max_Q2 || '-'} ${part.Rds_On_Max_Q2 && part.Rds_On_Max_Q2 !== '-' ? 'Ω' : ''}</div>
                                <div class="spec-item"><strong>Vgs_Max:</strong> ${part.Vgs_Max_Q2 || '-'} ${part.Vgs_Max_Q2 && part.Vgs_Max_Q2 !== '-' ? 'V' : ''}</div>
                                <div class="spec-item"><strong>Qg_Typ:</strong> ${part.Qg_Typ_Q2 || '-'}</div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>`;
        } else {
            // 單通道
            html += `
            <div class="original-part-specs">
                <div class="specs-header">主要電氣特性</div>
                <div class="specs-body">
                    <div class="specs-grid">
                        <div class="spec-item"><strong>Vds:</strong> ${part.Vds_Q1 || '-'} ${part.Vds_Q1 && part.Vds_Q1 !== '-' ? 'V' : ''}</div>
                        <div class="spec-item"><strong>${idQ1Label}:</strong> ${idQ1}</div>
                        <div class="spec-item"><strong>${pdQ1Label}:</strong> ${pdQ1}</div>
                        <div class="spec-item"><strong>Rds(on)_Max:</strong> ${part.Rds_On_Max_Q1 || '-'} ${part.Rds_On_Max_Q1 && part.Rds_On_Max_Q1 !== '-' ? 'Ω' : ''}</div>
                        <div class="spec-item"><strong>Vgs_Max:</strong> ${part.Vgs_Max_Q1 || '-'} ${part.Vgs_Max_Q1 && part.Vgs_Max_Q1 !== '-' ? 'V' : ''}</div>
                        <div class="spec-item"><strong>Qg_Typ:</strong> ${part.Qg_Typ_Q1 || '-'}</div>
                        <div class="spec-item"><strong>ESD保護:</strong> ${part.ESD_Diodes || '-'}</div>
                    </div>
                </div>
            </div>`;
        }
        
        html += `</div>`;
        
        return html;
    }

    initializeApp() {
        document.getElementById('chatForm').addEventListener('submit', (e) => {
            e.preventDefault();
            const msg = document.getElementById('chatInput').value.trim();
            if (msg) {
                this.sendMessage(msg);
                document.getElementById('chatInput').value = '';
            }
        });
        
        // 綁定範例選單按鈕
        document.getElementById('examplesMenuBtn').addEventListener('click', () => {
            this.showExamplesModal();
        });
        
        // 綁定關閉按鈕
        document.getElementById('examplesModalClose').addEventListener('click', () => {
            this.closeExamplesModal();
        });
        
        // 點擊背景關閉
        document.getElementById('examplesModal').addEventListener('click', (e) => {
            if (e.target.id === 'examplesModal') {
                this.closeExamplesModal();
            }
        });
        
        // ESC 鍵關閉
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeExamplesModal();
            }
        });
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.chatApp = new MOSFETChatbot();
});
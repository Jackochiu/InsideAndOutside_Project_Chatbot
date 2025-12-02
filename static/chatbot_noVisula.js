// static/chatbot.js  — 移植 app.js 相似度評分到前端（最小改動）
// 主要變更：新增 normalizePackageName / fallbackNormalization / calculateChannelSimilarity，
// 並將 find_similar 分支使用新的 calcSim（= app.js: calculateSimilarity 移植版）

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
    }

    // ✅ 改為調用自己的後端，而不是直接調用 OpenAI
    async parseIntent(message) {
        let requestBody = { message: message };
        
        // 包含上次查詢的上下文
        if (this.lastQuery) {
            requestBody.conversationHistory = { lastQuery: this.lastQuery };
        }

        try {
            console.log('發送到後端解析:', requestBody);
            
            // ✅ 調用自己的後端 API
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
            
            if (intent.confidence < 0.3) {
                throw new Error(`${intent.reasoning || '無法理解您的查詢'}\n\n💡 建議：\n• 請提供更具體的料號或規格\n• 試試範例查詢`);
            }

            this.conversationHistory.push({ message, intent, timestamp: new Date() });

            // 查資料（保留原有）
            let results = await this.queryDatabase(intent);

            // 若需要再做二次過濾（保留原有）
            if (intent.parameters?.needFilter && results?.data?.length) {
                results = this.filterResults({ parameters: { ...intent.parameters, sourceResults: results } });
            }

            const html = this.generateResponse(results, intent);
            this.addAssistantMessage(html);
        } catch (err) {
            console.error(err);
            this.addAssistantMessage(`<p class="text-danger">${this.esc(err.message || '發生未知錯誤')}</p>`);
        } finally {
            this.hideTyping();
            this.setInputEnabled(true);
        }
    }

    // === 回應渲染（只在 find_similar 分支改用新的 calcSim；其他維持） ===
    generateResponse(results, intent) {
        if (intent?.type === 'compare' && Array.isArray(results?.data)) {
            // 略：保留你原有比較呈現（如有）
        }

        if (intent.type === 'find_similar') {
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
            const origPackage = this.normalizePackageName(orig.Package_Case);
            
            // 快速過濾：封裝不符直接排除
            const candidates = results.data.filter(p => {
                if (p.Partnumber === orig.Partnumber && p.Manufacturer === orig.Manufacturer) {
                    return false; // 排除自己
                }
                const pPkg = this.normalizePackageName(p.Package_Case);
                return pPkg && pPkg === origPackage; // 封裝必須一致
            });

            // 分批計算相似度（每批 100 筆，避免阻塞）
            const alts = this.calculateSimilarityBatch(orig, candidates);
            
            // 過濾門檻 + 排序
            const filteredAlts = alts
                .filter(p => p._similarity >= this.similarityThreshold)
                .sort((a, b) => b._similarity - a._similarity);

            // 存儲當前數據供導出
            this.currentDisplayData = {
                type: 'find_similar',
                original: orig,
                alternatives: filteredAlts.slice(0, 20),
                intent: intent
            };

            return `<div class="response-text">
                <p>✅ 原始料號: <strong>${orig.Partnumber}</strong> (${orig.Manufacturer})</p>
                <p>✅ 找到 ${filteredAlts.length} 筆替代料 (相似度 ≥ ${this.similarityThreshold}%)</p>
                ${this.genTable(filteredAlts.slice(0, 20))}
                ${filteredAlts.length > 20 ? '<p class="text-muted">僅顯示前 20 筆最相似的結果</p>' : ''}
            </div>`;
        }

        // 一般查詢
        this.currentDisplayData = {
            type: 'list_parts',
            data: (results.data || []).slice(0, 20),
            intent: intent
        };

        return `<div class="response-text">
            <p>✅ 找到 ${results.data?.length || 0} 筆資料</p>
            ${this.genTable((results.data || []).slice(0, 20))}
            ${(results.data?.length || 0) > 20 ? '<p class="text-muted">僅顯示前 20 筆結果</p>' : ''}
        </div>`;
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
            
            // 每批計算後讓出控制權（避免凍結 UI）
            if (i + batchSize < candidates.length) {
                // 在實際應用中可用 setTimeout 或 requestIdleCallback
                // 但這裡資料量不大，直接同步執行即可
            }
        }
        
        return results;
    }

    genTable(data) {
        if (!data?.length) return '<p>無資料</p>';
        let html = '<div class="table-responsive"><table class="result-table"><thead><tr><th>製造商</th><th>料號</th><th>封裝</th><th>Vds (V)</th><th>Rds (Ω)</th>';
        if (data[0]._similarity != null) html += '<th>相似度</th>';
        html += '</tr></thead><tbody>';

        data.forEach(r => {
            html += `<tr>
                <td>${r.Manufacturer||'-'}</td>
                <td><strong>${r.Partnumber||'-'}</strong></td>
                <td>${r.Package_Case||'-'}</td>
                <td>${r.Vds_Q1||'-'}</td>
                <td>${r.Rds_On_Max_Q1||'-'}</td>`;
            if (r._similarity != null) {
                const badge = r._similarity >= 90 ? 'high' : r._similarity >= 75 ? 'medium' : 'low';
                const text = `${r._similarity}%`;
                html += `<td><span class="similarity-badge similarity-${badge}">${text}</span></td>`;
            }
            html += '</tr>';
        });

        return html + '</tbody></table></div>';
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
                    '封裝': orig.Package_Case,
                    'Vds (V)': orig.Vds_Q1,
                    'Rds (Ω)': orig.Rds_On_Max_Q1,
                    '相似度': '100%'
                });

                // 添加替代料
                alts.forEach(p => {
                    exportData.push({
                        '類型': '替代料',
                        '製造商': p.Manufacturer,
                        '料號': p.Partnumber,
                        '封裝': p.Package_Case,
                        'Vds (V)': p.Vds_Q1,
                        'Rds (Ω)': p.Rds_On_Max_Q1,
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
                        '封裝': p.Package_Case,
                        'Vds (V)': p.Vds_Q1,
                        'Rds (Ω)': p.Rds_On_Max_Q1,
                        '極性': p.Transistor_Polarity,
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

    // === 單通道加分：與 app.js 的 calculateChannelSimilarity 一致 ===
    calculateChannelSimilarity(originalPart, alternativePart, channel /* 'Q1' | 'Q2' */) {
        let channelScore = 0;

        // Rds_On_Max（越小越好）
        channelScore += this._scoreRds(
            originalPart[`Rds_On_Max_${channel}`],
            alternativePart[`Rds_On_Max_${channel}`]
        );

        // Vgs_Max（±20% 以內給滿分）
        channelScore += this._scoreVgsMax(
            originalPart[`Vgs_Max_${channel}`],
            alternativePart[`Vgs_Max_${channel}`]
        );

        return channelScore; // 單通道最高 20 分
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

    // === 封裝標準化：移植 app.js 的 normalizePackageName 與簡化後備規則 ===
    normalizePackageName(packageName) {
        if (!packageName || packageName === '-' || packageName === '' || packageName === 'NULL') {
            return null;
        }
        const clean = packageName.trim().replace(/[™®]/g, '').replace(/\s+/g, ' ');
        // 建立快取表
        if (!this._packageLookupMap) {
            this._packageLookupMap = new Map();
            for (const [standardName, variants] of Object.entries(this.packageNormalizationMap)) {
                for (const variant of variants) {
                    this._packageLookupMap.set(variant.toLowerCase(), standardName);
                }
            }
        }
        const key = clean.toLowerCase();
        if (this._packageLookupMap.has(key)) return this._packageLookupMap.get(key);

        // 後備關鍵字匹配（常見族群）
        return this.fallbackNormalization(clean);
    }

    fallbackNormalization(packageName) {
        const key = (packageName || '').toLowerCase();
        const rules = [
            { keywords: ['sot23', 'sot-23', 'to-236', 'to-236ab', 'sc59', 'sc-59'], standard: 'SOT-23' },
            { keywords: ['so-8', 'so8', 'soic-8', 'soic8', 'sop-8', 'sop8'], standard: 'SO-8' },
            { keywords: ['to-220'], standard: 'TO-220' },
            { keywords: ['dpak', 'd-pak', 'to-252'], standard: 'DPAK/TO-252' },
            { keywords: ['d2pak', 'd²pak', 'to-263'], standard: 'D2PAK/TO-263' },
            { keywords: ['to-247'], standard: 'TO-247' },
        ];
        for (const r of rules) {
            if (r.keywords.some(k => key.includes(k))) return r.standard;
        }
        return packageName; // 找不到就回原字串（與 app.js 一致）
    }

    // === （保留原有）另一套封裝正規化，供舊邏輯使用 ===
    normalizePackage(pkg) {
        if (!pkg || pkg === '-' || pkg === 'NULL') return null;
        if (!this._packageLookupMap) {
            this._packageLookupMap = new Map();
            for (const [std, vars] of Object.entries(this.packageNormalizationMap)) {
                vars.forEach(v => this._packageLookupMap.set(v.toLowerCase(), std));
            }
        }
        return this._packageLookupMap.get(pkg.trim().toLowerCase()) || pkg;
    }

    // === 你原本的封裝對照（保留；可逐步擴充） ===
    createPackageNormalizationMap() {
        return {
            'SOT-23': ['SOT-23', 'SOT23', 'TO-236AB', 'PG-SOT-23', 'SC59', 'SC-59'],
            'SO-8': ['SO-8', 'SO8', 'SOIC8', 'SOIC-8', 'SOP-8', 'SOP8'],
            'TO-220': ['TO-220', 'TO-220AB', 'TO-220-3', 'PG-TO220-3', 'TO220'],
            'DPAK/TO-252': ['DPAK', 'D-PAK', 'TO-252', 'TO-252AA', 'TO-252-3'],
            'D2PAK/TO-263': ['D2PAK', 'TO-263', 'TO-263AB', 'TO263'],
            'TO-247': ['TO-247', 'TO-247-3', 'PG-TO247-3', 'TO247'],
            'SOT-323/SC-70': ['SOT-323', 'SOT323', 'SC-70', 'SC70'],
            'SOT-363/SC-88': ['SOT-363', 'SOT363', 'SC-88', 'SC88'],
            'TSOP-6': ['TSOP-6', 'TSOP6', 'SOT457', 'SC-74'],
            'TSOT-23-6': ['TSOT-23-6', 'TSOT23-6', 'SUPERSOT-6']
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
                selected_manufacturer: intent.parameters.manufacturer || ''
            };
        } else if (intent.type === 'list_parts') {
            if (intent.parameters.application) requestBody.application_keyword = intent.parameters.application;
            if (intent.parameters.manufacturer) requestBody.manufacturer_combo = intent.parameters.manufacturer;
            if (intent.parameters.polarity) requestBody.polarity_combo = intent.parameters.polarity;
            if (intent.parameters.package) requestBody.package_combo = intent.parameters.package;
            if (intent.parameters.vds) {
                requestBody.Vds_Q1_operator = intent.parameters.vds.operator || '>=';
                requestBody.Vds_Q1_value = intent.parameters.vds.value;
            }
            if (intent.parameters.rds) {
                requestBody.Rds_On_Max_Q1_operator = intent.parameters.rds.operator || '<=';
                requestBody.Rds_On_Max_Q1_value = intent.parameters.rds.value;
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
                return { type: 'compare', data: results, partNumbers: intent.parameters.partNumbers };
            }
        }

        const response = await fetch(`${this.apiUrl}/search`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestBody)
        });

        return await response.json();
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
            <div class="welcome-message">
                <i class="fas fa-robot"></i>
                <h3>您好!我是 MOSFET AI 助手</h3>
                <p>試試以下問題:</p>
            </div>
            <div class="suggestions" id="suggestions">
                <div class="suggestion-chip" onclick="chatApp.sendSuggestion('找 2N7002 的替代料')">找 2N7002 替代料</div>
                <div class="suggestion-chip" onclick="chatApp.sendSuggestion('馬達控制用 MOSFET')">馬達控制</div>
                <div class="suggestion-chip" onclick="chatApp.sendSuggestion('找耐壓 60V 以上的')">高壓 MOSFET</div>
            </div>
        `;
        
        this.conversationHistory = [];
        this.lastQuery = null;
        this.lastResults = null;
        this.currentDisplayData = null;
        
        this.addAssistantMessage('對話已清除 🔄');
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

    initializeApp() {
        document.getElementById('chatForm').addEventListener('submit', (e) => {
            e.preventDefault();
            const msg = document.getElementById('chatInput').value.trim();
            if (msg) {
                this.sendMessage(msg);
                document.getElementById('chatInput').value = '';
            }
        });

this.addAssistantMessage(`<div style="line-height: 1.8;">
    <div style="margin-bottom: 15px;"><strong>您好！我是 MOSFET AI 助手 🤖</strong></div>
    
    <div style="margin-bottom: 10px;"><strong>📌 查替代料：</strong>"找 2N7002 的替代料"</div>
    <div style="margin-bottom: 10px;"><strong>📌 依規格找：</strong>"找耐壓 60V、小封裝的 N-Channel"</div>
    <div style="margin-bottom: 10px;"><strong>📌 依應用找：</strong>"馬達控制用的 MOSFET"</div>
    <div style="margin-bottom: 10px;"><strong>📌 比較料號：</strong>"比較 IRF540 和 IRF640"</div>
    
    <div style="margin-top: 15px; padding: 10px; background-color: #fff3cd; border-radius: 8px; color: #856404;">
        💡 <strong>提示：</strong>我會根據您的查詢自動判斷意圖並提供最相關的結果！
    </div>
</div>`);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.chatApp = new MOSFETChatbot();
});
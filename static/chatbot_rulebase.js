class MOSFETChatbot {
    constructor() {
        this.apiUrl = '/api';
        this.messages = [];
        this.conversationHistory = [];
        this.lastQuery = null;
        this.lastResults = null; // 【新增】保存上次查詢的完整結果
        this.similarityThreshold = 60;
        
        // 新增：封裝標準化映射表
        this.packageNormalizationMap = this.createPackageNormalizationMap();
        this._packageLookupMap = null;
        
        this.initializeApp();
    }

    // 【新增】從 app.js 複製：創建封裝標準化映射表
    createPackageNormalizationMap() {
        return {
            // SOT-23 系列
            'SOT-23': [
                'SOT-23', 'SOT23', 'TO-236AB', 'TO-236AB (SOT23)', 'SOT-23 (TO-236)', 
                'SOT23 (TO-236AB)', 'PG-SOT-23', 'PG-SOT23', 'SOT-23-3', 'SC59', 
                'SC-59', 'SOT-23/SUPERSOT-23', 'SUPERSOT-23', 'TO-236 (SOT-23)',
                'SOT-23 (TO-236)', 'TO-236', 'SOT-23-3L', 'SOT-23 6L', 'SOT-23 6L-1',
                'Micro3 (SOT-23)', 'Micro3™ (SOT-23)', 'Micro3TM (SOT-23)', 
                'SOT23F', 'SOT-23 (Type DN)', 'SOT23 (Type DN)', 'PG-SOT23-3'
            ],
            
            // SO-8 系列
            'SO-8': [
                'SO-8', 'SO8', 'SOIC8', 'SOIC-8', 'SOP-8', 'SOP8', 'SOIC8 (SO-8)', 
                'PG-DSO-8', 'SM-8', 'SO-8 FL', 'SO-8FL', 'SO8FL', 'SOIC8 CASE 751EB', 
                'SOT96-1', 'SO8 (SOT96-1)', 'PG-SO 8', 'SOP-8L', 'DUAL SO8FL', 
                'SO8FL Dual', 'DUAL SO8-FL', 'SM-8 (8 LEAD SOT223)'
            ],
            
            // PowerPAK SO-8 系列
            'PowerPAK SO-8': [
                'PowerPAK SO-8', 'PowerPAK SO-8L', 'PowerPAK SO-8S', 'PowerPAK SO-8SW',
                'PowerPAK SO-8 Single', 'PowerPAK SO-8 Dual'
            ],
            
            // DFN5/DFNW5 系列
            'DFN5/DFNW5': [
                'DFN5', 'DFNW5', 'DFN5 (SO-8FL)', 'DFNW5 (SO-8FL)', 'DFN5 (SO8FL)', 
                'DFN5 (SO-8 FL)', 'DFNW5 (SO8FL)', 'DFN5 5x6', 'DFN5 5x6, 1.27P (SO-8FL)',
                'DFN5 / DFNW5', 'DFN5/DFNW5', 'DFN5, CASE 506EZ', 'DFN5 (SO8FL WF) CASE 507BA',
                'DFNW5 SO8-FL', 'DFNW5 (SO-8FL)', 'DFNW5 (SO8FL) CASE 507BA',
                'DFNW5 (SO8-FL, CASE 507BD)', 'DFNW5 (SO8FL)'
            ],
            
            // TO-220 系列
            'TO-220': [
                'TO-220', 'TO-220AB', 'TO-220-3LD', 'TO-220-3',
                'PG-TO220-3', 'PG-TO 220', 'PG-TO 220-3', 'TO-220AB-L',
                'TO-220-3L', 'PG-TO220', 'TO-220-3-LD',
                'TO-220 3-Lead', 'TO-220AB CASE 340AT', 'TO-220-3LD CASE 340AT',
                'TO220', 'TO220AB', 'TO-220 AB', 'TO220-3', 'TO-220-3 LEAD',
                'TO-220-3F', 'TO-220Pak', 'SOT78 (TO220AB)', 'SOT78 (TO-220AB)',
                'TO-220AB (SOT78)', 'PG-TO220-3-1', 'TO-220-3L'
            ],

            // TO-220FP 系列
            'TO-220FP': [
                'TO-220 Fullpack', 'TO-220 FULLPAK', 'TO-220 Full-Pak',
                'Thin-Lead TO-220 FULLPAK', 'TO-220 FULLPAK Thin Lead',
                'TO-220FP ultra narrow leads', 'TO-220F-3SG',
                'TO-220 Fullpack, 3-Lead', 'PG-TO220 FullPAK', 'PG-TO220-FP',
                'TO-220FP', 'TO-220-FP', 'Overmolded TO-220',
                'Isolated TO-220', 'ISOLATED TO-220', 'ITO-220AB-F',
                'Thin-lead TO-220 FULLPAK', 'TO-220F', 'TO-220 Fullpack / TO-220F-3SG CASE 221AT'
            ],
            
            // DPAK/TO-252 系列
            'DPAK/TO-252': [
                'DPAK', 'D-PAK', 'TO-252', 'TO-252AA', 'TO-252-3',
                'DPAK (TO-252)', 'TO-252 (DPAK)', 'DPAK3', 'D-Pak',
                'DPAK3 (TO-252 3 LD)', 'PG-TO252', 'PG-TO252-3',
                'TO252', 'TO252AA', 'D-PAK (TO-252AA)', 'DPAK (SOT428)',
                'TO-252-3L', 'TO-252 3 LD', 'STO-252', 'GSTO-252'
            ],
            
            // D2PAK/TO-263 系列
            'D2PAK/TO-263': [
                'D2PAK', 'D2-PAK', 'D²PAK', 'TO-263', 'TO-263AB', 'TO-263AA',
                'D2PAK (TO-263)', 'TO-263 (D2PAK)', 'D2PAK-3', 'TO-263-3',
                'PG-TO263', 'PG-TO263-3', 'D2Pak', 'TO263', 'TO263AB'
            ],
            
            // TO-247 系列
            'TO-247': [
                'TO-247', 'TO-247-3', 'TO-247-4', 'TO-247-3L', 
                'TO-247-4L', 'PG-TO247-3', 'TO-247AD-3LD', 'TO-247AD-4L',
                'TO247', 'TO247-4', 'TO-247 AD', 'TO-247-3LD', 'TO-247AC'
            ],
            
            // 更多封裝類型...（為了節省篇幅，這裡省略了部分內容）
            // 可以根據需要從 app.js 複製完整的映射表
        };
    }

    // 【新增】標準化封裝名稱
    normalizePackageName(packageName) {
        if (!packageName || packageName === '-' || packageName === '' || packageName === 'NULL') {
            return null;
        }

        // 清理封裝名稱
        const cleanPackage = packageName.trim()
            .replace(/[™®]/g, '')
            .replace(/\s+/g, ' ');

        // 建立快速查找的 Map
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

        // 使用 fallback 規則
        return this.fallbackNormalization(packageName);
    }

    // 【新增】後備標準化規則
    fallbackNormalization(packageName) {
        const packageLower = packageName.toLowerCase();
        
        const keywordMappings = [
            { keywords: ['sot23', 'sot-23', 'to-236'], standard: 'SOT-23' },
            { keywords: ['so-8', 'so8', 'soic-8', 'soic8'], standard: 'SO-8' },
            { keywords: ['to-220'], standard: 'TO-220' },
            { keywords: ['dpak', 'to-252'], standard: 'DPAK/TO-252' },
            { keywords: ['d2pak', 'd²pak', 'to-263'], standard: 'D2PAK/TO-263' },
            { keywords: ['to-247'], standard: 'TO-247' },
            { keywords: ['powerpak'], standard: 'PowerPAK' },
            { keywords: ['dfn'], standard: 'DFN' },
            { keywords: ['wdfn'], standard: 'WDFN' }
        ];
        
        for (const mapping of keywordMappings) {
            if (mapping.keywords.some(keyword => packageLower.includes(keyword))) {
                return mapping.standard;
            }
        }
        
        return packageName;
    }

    initializeApp() {
        const chatForm = document.getElementById('chatForm');
        const chatInput = document.getElementById('chatInput');
        
        chatForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const message = chatInput.value.trim();
            if (message) {
                this.sendMessage(message);
                chatInput.value = '';
            }
        });

        // 顯示歡迎訊息和常見問題
        this.addAssistantMessage(this.getWelcomeMessage());
    }

    getWelcomeMessage() {
        return `您好！我是 MOSFET 智能查詢助手，我可以幫您：
        
📌 **查詢替代料號**
   • "幫我找 2N7002 的替代料"
   • "IRF540 有什麼可以替換的？"
   
📌 **依規格篩選**
   • "找耐壓 60V 以上的 N-Channel MOSFET"
   • "推薦導通電阻小於 0.1Ω 的料號"
   • "我要 SOT-23 封裝的 P-Channel"
   
📌 **依應用查詢**
   • "馬達控制用的 MOSFET 有哪些？"
   • "電源供應器適合用什麼料號？"
   
📌 **比較料號**
   • "比較 IRF540 和 IRF640"
   • "這兩個料號有什麼差別？"

💡 試試看問我問題吧！`;
    }

    sendSuggestion(text) {
        document.getElementById('chatInput').value = text;
        this.sendMessage(text);
    }

    clearMessages() {
        // 確認是否要清除
        if (confirm('確定要清除所有對話記錄嗎?')) {
            const chatMessages = document.getElementById('chatMessages');
            chatMessages.innerHTML = '';
            
            // 重新顯示歡迎訊息
            const welcomeDiv = document.createElement('div');
            welcomeDiv.className = 'welcome-message';
            welcomeDiv.innerHTML = `
                <i class="fas fa-robot"></i>
                <h3>您好!我是 MOSFET 查詢助手</h3>
                <p>我可以幫您查詢 MOSFET 替代料號、規格比較等資訊</p>
                <p>試試以下問題:</p>
            `;
            chatMessages.appendChild(welcomeDiv);
            
            // 重新顯示建議
            const suggestionsDiv = document.createElement('div');
            suggestionsDiv.className = 'suggestions';
            suggestionsDiv.id = 'suggestions';
            suggestionsDiv.innerHTML = `
                <div class="suggestion-chip" onclick="window.chatApp.sendSuggestion('請幫我找跟 Diodes 2N7002 相似的料號')">
                    找 2N7002 的替代料
                </div>
                <div class="suggestion-chip" onclick="window.chatApp.sendSuggestion('請列出應用是 Motor control 的料號')">
                    Motor control 應用
                </div>
                <div class="suggestion-chip" onclick="window.chatApp.sendSuggestion('請找 Vds 大於 60V 的 N-Channel MOSFET')">
                    高壓 MOSFET
                </div>
                <div class="suggestion-chip" onclick="window.chatApp.sendSuggestion('請找 SOT-23 封裝的 P-Channel MOSFET')">
                    SOT-23 封裝
                </div>
            `;
            chatMessages.appendChild(suggestionsDiv);
            
            // 清空訊息記錄
            this.messages = [];
            this.conversationHistory = [];
            this.lastQuery = null;
            this.lastResults = null; // 【新增】清空保存的結果
            
            this.addAssistantMessage('對話已清除。' + this.getWelcomeMessage());
            
            // 清空輸入框
            document.getElementById('chatInput').value = '';
        }
    }

    async sendMessage(message) {
        // 隱藏建議
        const suggestionsEl = document.getElementById('suggestions');
        if (suggestionsEl) {
            suggestionsEl.style.display = 'none';
        }
        
        // 添加用戶消息
        this.addUserMessage(message);
        
        // 顯示打字指示器
        this.showTyping();
        
        // 禁用輸入
        this.setInputEnabled(false);

        try {
            // 解析用戶意圖（增強版）
            const intent = this.parseIntentEnhanced(message);
            console.log('解析意圖:', intent);

            // 儲存到對話歷史
            this.conversationHistory.push({
                message: message,
                intent: intent,
                timestamp: new Date()
            });

            // 根據意圖查詢
            const results = await this.queryDatabase(intent);
            
            // 記住這次查詢
            this.lastQuery = {
                intent: intent,
                results: results
            };
            
            // 【新增】保存非篩選的結果供後續使用
            if (results.data && results.data.length > 0 && !results.filtered) {
                this.lastResults = results;
            }
            
            const response = this.generateResponse(intent, results);
            
            // 隱藏打字指示器
            this.hideTyping();
            
            // 添加助手回覆
            this.addAssistantMessage(response);
            
        } catch (error) {
            console.error('處理訊息時發生錯誤:', error);
            this.hideTyping();
            this.addAssistantMessage(this.getErrorMessage(error));
        } finally {
            this.setInputEnabled(true);
        }
    }

    // 新增：增強版意圖解析
    parseIntentEnhanced(message) {
        const intent = {
            type: 'unknown',
            parameters: {},
            confidence: 0
        };

        // 轉換為小寫以便匹配
        const lowerMessage = message.toLowerCase();

        // 1. 檢查是否引用上一次查詢（新增功能）
        if (this.isReferringToPrevious(lowerMessage)) {
            return this.refinePreviousQuery(lowerMessage);
        }

        // 2. 增強的查詢類型檢測
        const findSimilarKeywords = [
            '相似', '替代', '代替', '類似', '推薦替代', '有什麼替代', 
            '找替代', '換成什麼', '可以換', '替換', '取代'
        ];
        const listPartsKeywords = [
            '列出', '顯示', '查詢', '找', '幫我找', '有哪些', 
            '列一些', '推薦', '搜尋', '搜索', '給我', '要'
        ];
        const compareKeywords = [
            '比較', '對比', '差異', '哪個好', '比一比', '不同', 
            '區別', '比', '和...比'
        ];
        const explainKeywords = [
            '是什麼', '什麼是', '解釋', '說明', '介紹', '告訴我'
        ];

        // 知識問答類型
        if (explainKeywords.some(kw => lowerMessage.includes(kw))) {
            intent.type = 'explain';
            intent.confidence = 0.8;
            // 提取要解釋的內容
            const specs = ['vds', 'rds', 'vgs', 'id', 'qg', 'pd', 'mosfet', '封裝', '極性'];
            for (const spec of specs) {
                if (lowerMessage.includes(spec)) {
                    intent.parameters.topic = spec;
                    break;
                }
            }
            return intent;
        }

        // 其他類型判斷
        if (findSimilarKeywords.some(kw => lowerMessage.includes(kw))) {
            intent.type = 'find_similar';
            intent.confidence = 0.9;
        } else if (compareKeywords.some(kw => lowerMessage.includes(kw))) {
            intent.type = 'compare';
            intent.confidence = 0.85;
        } else if (listPartsKeywords.some(kw => lowerMessage.includes(kw))) {
            intent.type = 'list_parts';
            intent.confidence = 0.7;
        } else {
            intent.type = 'list_parts'; // 默認
            intent.confidence = 0.5;
        }

        // 3. 增強的參數提取
        this.extractParameters(message, lowerMessage, intent);

        return intent;
    }

    // 新增：檢查是否引用上一次查詢
    isReferringToPrevious(lowerMessage) {
        const referenceWords = [
            '剛剛', '剛才', '上面', '這些', '那些', '它們', 
            '只要', '只顯示', '只看', '篩選', '過濾'
        ];
        return this.lastResults && referenceWords.some(word => lowerMessage.includes(word));
    }

    // 【大幅修改】支援前端篩選
    refinePreviousQuery(lowerMessage) {
        // 如果上次有結果，且只是要篩選製造商或封裝
        if (this.lastResults && this.lastResults.data && this.lastResults.data.length > 0) {
            // 提取製造商
            const manufacturers = [
                'Diodes', 'Infineon', 'IXYS', 'Nexperia', 'ONSemi', 
                'ON Semiconductor', 'Panjit', 'STMicroelectronics', 
                'ST', 'Vishay', 'Wolfspeed'
            ];
            
            for (const mfr of manufacturers) {
                if (lowerMessage.includes(mfr.toLowerCase())) {
                    // 【關鍵】直接在前端篩選，不發送新請求
                    return {
                        type: 'filter_results',
                        parameters: {
                            manufacturer: mfr,
                            sourceResults: this.lastResults
                        },
                        confidence: 0.95
                    };
                }
            }
            
            // 提取封裝
            const packages = ['SOT-23', 'SO-8', 'TO-220', 'DPAK', 'D2PAK', 'TO-247'];
            for (const pkg of packages) {
                if (lowerMessage.includes(pkg.toLowerCase())) {
                    return {
                        type: 'filter_results',
                        parameters: {
                            package: pkg,
                            sourceResults: this.lastResults
                        },
                        confidence: 0.95
                    };
                }
            }
        }
        
        // 如果無法前端篩選，使用原有邏輯（重新查詢）
        const refinedIntent = JSON.parse(JSON.stringify(this.lastQuery.intent));
        
        // 提取新的篩選條件
        const manufacturers = [
            'Diodes', 'Infineon', 'IXYS', 'Nexperia', 'ONSemi', 
            'ON Semiconductor', 'Panjit', 'STMicroelectronics', 
            'ST', 'Vishay', 'Wolfspeed'
        ];
        
        for (const mfr of manufacturers) {
            if (lowerMessage.includes(mfr.toLowerCase())) {
                refinedIntent.parameters.manufacturer = mfr;
                break;
            }
        }
        
        // 提取封裝
        const packages = ['SOT-23', 'SO-8', 'TO-220', 'DPAK', 'D2PAK'];
        for (const pkg of packages) {
            if (lowerMessage.includes(pkg.toLowerCase())) {
                refinedIntent.parameters.package = pkg;
                break;
            }
        }
        
        return refinedIntent;
    }

    // 新增：增強的參數提取
    extractParameters(message, lowerMessage, intent) {
        // 提取料號（支持多種格式）
        const partNumberPattern = /([A-Z0-9]{4,})/gi;
        const partMatches = message.match(partNumberPattern);
        if (partMatches) {
            intent.parameters.partNumbers = partMatches; // 支持多個
            intent.parameters.partNumber = partMatches[0]; // 默認第一個
        }

        // 提取製造商
        const manufacturers = [
            'Diodes', 'Infineon', 'IXYS', 'Nexperia', 'ONSemi', 
            'ON Semiconductor', 'Panjit', 'STMicroelectronics', 
            'ST', 'Vishay', 'Wolfspeed'
        ];
        for (const mfr of manufacturers) {
            if (lowerMessage.includes(mfr.toLowerCase())) {
                intent.parameters.manufacturer = mfr;
                break;
            }
        }

        // 4. 提取應用 - 擴充常見應用，從 app.js 建議
        const applications = {
            'motor control': ['motor', '馬達', '電機', 'motor control'],
            'power supply': ['power supply', '電源', 'psu', '供電'],
            'automotive': ['automotive', '汽車', '車用', '車載'],
            'led lighting': ['led', '燈', '照明', 'lighting'],
            'battery protection': ['battery', '電池', 'protection', '保護']
        };
        for (const [app, aliases] of Object.entries(applications)) {
            if (aliases.some(alias => lowerMessage.includes(alias))) {
                intent.parameters.application = app;
                break;
            }
        }

        // 增強的數值提取（支持更多口語化表達）
        this.extractNumericParametersEnhanced(message, lowerMessage, intent);

        // 提取極性
        const polarityMap = {
            'N-Channel': ['n-channel', 'n channel', 'nch', 'n通道', 'n型', 'n-type'],
            'P-Channel': ['p-channel', 'p channel', 'pch', 'p通道', 'p型', 'p-type']
        };
        for (const [pol, aliases] of Object.entries(polarityMap)) {
            if (aliases.some(alias => lowerMessage.includes(alias))) {
                intent.parameters.polarity = pol;
                break;
            }
        }

        // 7. 提取封裝 - 從 app.js packageNormalizationMap keys 擴充
        const packages = [
            'SOT-23', 'SO-8', 'PowerPAK SO-8', 'DFN5/DFNW5', 'TO-220', 'TO-220FP',
            'DPAK/TO-252', 'D2PAK/TO-263', 'TO-247', 'Super-247', 'SOT-223',
            'PG-TDSON-8', 'PG-TSDSON-8', 'SOT-323/SC-70', 'SOT-363/SC-88',
            'SOT-353', 'DirectFET', 'WLCSP', 'TSOP-6', 'TSSOP', 'TSOT-23-6'
        ];
        for (const pkg of packages) {
            if (lowerMessage.includes(pkg.toLowerCase())) {
                intent.parameters.package = pkg;
                break;
            }
        }
    }

    // 新增：增強的數值參數提取
    extractNumericParametersEnhanced(message, lowerMessage, intent) {
        // Vds 提取（支持多種表達方式）
        const vdsPatterns = [
            /vds\s*[>>=≥]\s*(\d+\.?\d*)\s*v?/i,
            /耐壓\s*[>>=≥超過至少]\s*(\d+\.?\d*)\s*[v伏伏特]?/i,
            /(\d+\.?\d*)\s*[v伏]\s*以上/i,
            /電壓\s*[>>=≥]\s*(\d+\.?\d*)/i,
            /大於\s*(\d+\.?\d*)\s*[v伏]/i
        ];
        
        for (const pattern of vdsPatterns) {
            const match = lowerMessage.match(pattern);
            if (match) {
                intent.parameters.vds = parseFloat(match[1]);
                intent.parameters.vds_operator = '>=';
                break;
            }
        }

        // Id 提取
        const idPatterns = [
            /id\s*[>>=≥]\s*(\d+\.?\d*)\s*a?/i,
            /電流\s*[>>=≥超過]\s*(\d+\.?\d*)\s*[a安]?/i,
            /(\d+\.?\d*)\s*[a安培]\s*以上/i
        ];
        
        for (const pattern of idPatterns) {
            const match = lowerMessage.match(pattern);
            if (match) {
                intent.parameters.id = parseFloat(match[1]);
                intent.parameters.id_operator = '>=';
                intent.parameters.id_type = lowerMessage.includes('ta') ? 'TA' : 'TC';
                break;
            }
        }

        // Rds 提取
        const rdsPatterns = [
            /rds\s*[<<=≤]\s*(\d+\.?\d*)\s*[ωΩ歐]?/i,
            /導通電阻\s*[<<=≤小於低於]\s*(\d+\.?\d*)/i,
            /電阻\s*[<<=≤]\s*(\d+\.?\d*)/i,
            /小於\s*(\d+\.?\d*)\s*[ωΩ歐]/i
        ];
        
        for (const pattern of rdsPatterns) {
            const match = lowerMessage.match(pattern);
            if (match) {
                intent.parameters.rds = parseFloat(match[1]);
                intent.parameters.rds_operator = '<=';
                break;
            }
        }
    }

    // 新增：錯誤訊息生成
    getErrorMessage(error) {
        return `😅 抱歉，我遇到了一些問題。

可能的原因：
• 查詢語句我還不太理解
• 資料庫暫時無法連接
• 查詢條件可能有誤

💡 **建議您這樣問：**
• "找 2N7002 的替代料"
• "列出 Vds 大於 60V 的 N-Channel"
• "SOT-23 封裝的 MOSFET 有哪些"

如需協助請聯繫：Bryan Sung 或 Jacko Chiu`;
    }

    async queryDatabase(intent) {
        // 【新增】處理前端篩選
        if (intent.type === 'filter_results') {
            return this.filterExistingResults(intent);
        }

        let endpoint = '/search';
        let requestBody = {};

        switch (intent.type) {
            case 'explain':
                // 返回知識解釋
                return this.getKnowledgeBase(intent.parameters.topic);

            case 'find_similar':
                // 使用簡單查詢 API
                requestBody = {
                    manufacturer_keyword: intent.parameters.partNumber || '',
                    selected_manufacturer: intent.parameters.manufacturer || ''
                };
                break;

            case 'list_parts':
                // 使用進階查詢 API - 映射到後端 filters
                requestBody = {};
                
                if (intent.parameters.application) {
                    requestBody.application_keyword = intent.parameters.application;
                }
                if (intent.parameters.manufacturer) {
                    requestBody.manufacturer_combo = intent.parameters.manufacturer;
                }
                if (intent.parameters.polarity) {
                    requestBody.polarity_combo = intent.parameters.polarity;
                }
                if (intent.parameters.package) {
                    requestBody.package_combo = intent.parameters.package;
                }
                if (intent.parameters.vds) {
                    requestBody.Vds_Q1_operator = intent.parameters.vds_operator || '>=';
                    requestBody.Vds_Q1_value = intent.parameters.vds;
                }
                if (intent.parameters.id) {
                    const idField = intent.parameters.id_type === 'TA' ? 'Id_TA_25_Q1' : 'Id_TC_25_Q1';
                    requestBody[`${idField}_operator`] = intent.parameters.id_operator || '>=';
                    requestBody[`${idField}_value`] = intent.parameters.id;
                }
                if (intent.parameters.rds) {
                    requestBody.Rds_On_Max_Q1_operator = intent.parameters.rds_operator || '<=';
                    requestBody.Rds_On_Max_Q1_value = intent.parameters.rds;
                }
                break;

            case 'compare':
                if (intent.parameters.partNumbers && intent.parameters.partNumbers.length >= 2) {
                    const results = [];
                    for (const part of intent.parameters.partNumbers.slice(0, 2)) {
                        const res = await fetch(`${this.apiUrl}/search`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ manufacturer_keyword: part })
                        });
                        results.push(await res.json());
                    }
                    return { type: 'compare', data: results, partNumbers: intent.parameters.partNumbers };
                } else {
                    throw new Error('比較需要至少兩個料號');
                }

            default:
                throw new Error('無法理解您的問題，請換個方式試試');
        }

        const response = await fetch(`${this.apiUrl}${endpoint}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(requestBody)
        });

        if (!response.ok) {
            throw new Error('API 請求失敗');
        }

        return await response.json();
    }

    // 【新增】前端篩選方法
    filterExistingResults(intent) {
        const sourceData = intent.parameters.sourceResults.data;
        let filteredData = [...sourceData];
        
        console.log(`開始前端篩選，原始數據: ${sourceData.length} 筆`);
        
        // 按製造商篩選
        if (intent.parameters.manufacturer) {
            filteredData = filteredData.filter(part => 
                part.Manufacturer && 
                part.Manufacturer.toLowerCase() === intent.parameters.manufacturer.toLowerCase()
            );
            console.log(`製造商篩選後: ${filteredData.length} 筆 (${intent.parameters.manufacturer})`);
        }
        
        // 按封裝篩選
        if (intent.parameters.package) {
            const targetPackage = this.normalizePackageName(intent.parameters.package);
            filteredData = filteredData.filter(part => {
                const partPackage = this.normalizePackageName(part.Package_Case);
                return partPackage === targetPackage;
            });
            console.log(`封裝篩選後: ${filteredData.length} 筆 (${intent.parameters.package})`);
        }
        
        // 保留相似度信息
        filteredData.forEach(part => {
            const originalPart = sourceData.find(p => 
                p.Partnumber === part.Partnumber && 
                p.Manufacturer === part.Manufacturer
            );
            if (originalPart && originalPart._similarity !== undefined) {
                part._similarity = originalPart._similarity;
            }
        });
        
        return {
            data: filteredData,
            count: filteredData.length,
            filtered: true,
            filterType: intent.parameters.manufacturer ? 'manufacturer' : 'package',
            filterValue: intent.parameters.manufacturer || intent.parameters.package
        };
    }

    getKnowledgeBase(topic) {
        const knowledge = {
            'vds': {
                data: [{
                    explanation: `**Vds (漏極-源極電壓)**

• **定義**：MOSFET 在關閉狀態下，漏極(Drain)和源極(Source)之間能承受的最大電壓
• **重要性**：這是選擇 MOSFET 時最重要的參數之一
• **選擇原則**：實際應用電壓應小於 Vds 的 80%，保留安全餘裕
• **範例**：如果電源是 48V，建議選擇 Vds ≥ 60V 的 MOSFET

💡 常見的 Vds 規格：
• 低壓：20V, 30V, 40V
• 中壓：60V, 100V, 150V  
• 高壓：200V, 500V, 600V`
                }]
            },
            'rds': {
                data: [{
                    explanation: `**Rds(on) (導通電阻)**

• **定義**：MOSFET 完全導通時，漏極到源極之間的電阻
• **影響**：
  - 越小越好（減少功耗和發熱）
  - 直接影響效率和溫升
• **功耗計算**：P = I² × Rds(on)
• **選擇建議**：大電流應用應選擇低 Rds(on) 的產品

💡 典型值範圍：
• 低壓小電流：幾十到幾百 mΩ
• 高壓或大電流：幾 mΩ 到幾十 mΩ`
                }]
            },
            'mosfet': {
                data: [{
                    explanation: `**MOSFET (金屬氧化物半導體場效應電晶體)**

• **用途**：電子開關、功率放大、電源管理
• **主要類型**：
  - N-Channel：常用，導通時電壓為正
  - P-Channel：導通時電壓為負
  
• **關鍵參數**：
  - Vds：耐壓
  - Id：最大電流
  - Rds(on)：導通電阻
  - Vgs(th)：閘極導通電壓
  
• **應用場景**：
  - 馬達控制
  - 電源轉換器
  - LED 驅動
  - 電池保護`
                }]
            }
        };

        return knowledge[topic] || {
            data: [{
                explanation: `抱歉，我還沒有關於「${topic}」的詳細說明。

您可以：
• 詢問其他規格（如 Vds, Rds, Id）
• 直接搜尋料號
• 聯繫技術支持獲取更多資訊`
            }]
        };
    }

    // 【改進】相似度計算 - 參考 app.js
    calculateSimilarity(originalPart, alternativePart) {
        if (!originalPart || !alternativePart) {
            return 0;
        }
        
        // 1. 使用標準化封裝進行比較
        const originalPackage = this.normalizePackageName(originalPart.Package_Case);
        const alternativePackage = this.normalizePackageName(alternativePart.Package_Case);
        
        console.log(`封裝比較: ${originalPart.Package_Case} (${originalPackage}) vs ${alternativePart.Package_Case} (${alternativePackage})`);
        
        if (!originalPackage || !alternativePackage || originalPackage !== alternativePackage) {
            return 0;
        }
        
        // 通過硬性條件檢查，獲得60分基礎分數
        let score = 60;
        
        const isDualMos = originalPart.Number_of_Channels === '2';
        
        if (isDualMos) {
            // 對於 Dual MOS，分別計算 Q1 和 Q2 的相似度
            const q1Score = this.calculateChannelSimilarity(originalPart, alternativePart, 'Q1');
            const q2Score = this.calculateChannelSimilarity(originalPart, alternativePart, 'Q2');
            
            const channelScore = Math.min(q1Score, q2Score);
            return score + channelScore;
        } else {
            // 單通道 MOS
            return score + this.calculateChannelSimilarity(originalPart, alternativePart, 'Q1');
        }
    }

    // 【新增】計算單個通道的相似度
    calculateChannelSimilarity(originalPart, alternativePart, channel) {
        let channelScore = 0;
        
        // Rds_On_Max (10分)
        const origRds = originalPart[`Rds_On_Max_${channel}`];
        const altRds = alternativePart[`Rds_On_Max_${channel}`];
        
        if (!origRds || origRds === '-' || origRds === '' || origRds === 'NULL') {
            channelScore += 10;
        } else if (origRds && altRds && !isNaN(parseFloat(origRds)) && !isNaN(parseFloat(altRds))) {
            const origRdsNum = parseFloat(origRds);
            const altRdsNum = parseFloat(altRds);
            
            if (origRdsNum > 0 && altRdsNum > 0) {
                if (altRdsNum <= origRdsNum) {
                    channelScore += 10;
                } else {
                    const rdsRatio = origRdsNum / altRdsNum;
                    if (rdsRatio >= 0.5) {
                        const rdsScore = Math.round(10 * (rdsRatio - 0.5) / 0.5);
                        channelScore += Math.max(0, rdsScore);
                    }
                }
            }
        }
        
        // Vgs_Max (10分)
        const origVgsMax = originalPart[`Vgs_Max_${channel}`];
        const altVgsMax = alternativePart[`Vgs_Max_${channel}`];
        
        if (!origVgsMax || origVgsMax === '-' || origVgsMax === '' || origVgsMax === 'NULL') {
            channelScore += 10;
        } else if (origVgsMax && altVgsMax && !isNaN(parseFloat(origVgsMax)) && !isNaN(parseFloat(altVgsMax))) {
            const origVgsMaxNum = parseFloat(origVgsMax);
            const altVgsMaxNum = parseFloat(altVgsMax);
            
            if (origVgsMaxNum > 0 && altVgsMaxNum > 0) {
                const vgsMaxRatio = Math.min(origVgsMaxNum, altVgsMaxNum) / Math.max(origVgsMaxNum, altVgsMaxNum);
                
                if (vgsMaxRatio >= 0.8) {
                    channelScore += 10;
                } else if (vgsMaxRatio >= 0.6) {
                    const vgsMaxScore = Math.round(10 * (vgsMaxRatio - 0.6) / 0.2);
                    channelScore += Math.max(0, vgsMaxScore);
                }
            }
        }
        
        // Qg_Typ (10分)
        const origQg = originalPart[`Qg_Typ_${channel}`];
        const altQg = alternativePart[`Qg_Typ_${channel}`];
        
        if (!origQg || origQg === '-' || origQg === '' || origQg === 'NULL') {
            channelScore += 10;
        } else if (origQg && altQg && !isNaN(parseFloat(origQg)) && !isNaN(parseFloat(altQg))) {
            const origQgNum = parseFloat(origQg);
            const altQgNum = parseFloat(altQg);
            
            if (origQgNum > 0 && altQgNum > 0) {
                if (altQgNum <= origQgNum) {
                    channelScore += 10;
                } else {
                    const qgRatio = origQgNum / altQgNum;
                    if (qgRatio >= 0.5) {
                        const qgScore = Math.round(10 * (qgRatio - 0.5) / 0.5);
                        channelScore += Math.max(0, qgScore);
                    }
                }
            }
        }
        
        // ESD_Diodes (10分)
        const origEsd = originalPart.ESD_Diodes;
        const altEsd = alternativePart.ESD_Diodes;
        
        if (origEsd && altEsd) {
            if (origEsd === altEsd || (altEsd === 'Yes' && origEsd !== 'Yes')) {
                channelScore += 10;
            }
        }
        
        return channelScore;
    }

    // 【新增】智能檢查 Id 相容性
    checkIdCompatibility(originalPart, alternativePart, channel) {
        const origIdTC = originalPart[`Id_TC_25_${channel}`];
        const origIdTA = originalPart[`Id_TA_25_${channel}`];
        const altIdTC = alternativePart[`Id_TC_25_${channel}`];
        const altIdTA = alternativePart[`Id_TA_25_${channel}`];
        
        const origHasTC = origIdTC && origIdTC !== '-' && origIdTC !== '' && origIdTC !== 'NULL' && !isNaN(parseFloat(origIdTC));
        const origHasTA = origIdTA && origIdTA !== '-' && origIdTA !== '' && origIdTA !== 'NULL' && !isNaN(parseFloat(origIdTA));
        const altHasTC = altIdTC && altIdTC !== '-' && altIdTC !== '' && altIdTC !== 'NULL' && !isNaN(parseFloat(altIdTC));
        const altHasTA = altIdTA && altIdTA !== '-' && altIdTA !== '' && altIdTA !== 'NULL' && !isNaN(parseFloat(altIdTA));
        
        if (!origHasTC && !origHasTA) {
            return true;
        }
        
        if (origHasTC && origHasTA) {
            if (altHasTC) {
                const origTCNum = Math.abs(parseFloat(origIdTC));
                const altTCNum = Math.abs(parseFloat(altIdTC));
                if (altTCNum >= origTCNum) {
                    return true;
                }
            }
            if (altHasTA) {
                const origTANum = Math.abs(parseFloat(origIdTA));
                const altTANum = Math.abs(parseFloat(altIdTA));
                if (altTANum >= origTANum) {
                    return true;
                }
            }
            return false;
        }
        
        if (origHasTC && !origHasTA) {
            if (!altHasTC) {
                return false;
            }
            const origTCNum = Math.abs(parseFloat(origIdTC));
            const altTCNum = Math.abs(parseFloat(altIdTC));
            return altTCNum >= origTCNum;
        }
        
        if (!origHasTC && origHasTA) {
            if (!altHasTA) {
                return false;
            }
            const origTANum = Math.abs(parseFloat(origIdTA));
            const altTANum = Math.abs(parseFloat(altIdTA));
            return altTANum >= origTANum;
        }
        
        return false;
    }

    generateResponse(intent, results) {
        // 【新增】處理篩選結果
        if (results.filtered) {
            return this.generateFilteredResponse(intent, results);
        }

        if (intent.type === 'explain') {
            return results.data[0].explanation;
        }

        // 比較類型
        if (results.type === 'compare') {
            return this.generateCompareResponse(results);
        }

        if (!results.data || results.data.length === 0) {
            return this.generateEmptyResponseEnhanced(intent);
        }

        let response = '';

        switch (intent.type) {
            case 'find_similar':
                response = this.generateSimilarPartsResponse(intent, results);
                break;
            case 'list_parts':
                response = this.generateListResponse(intent, results);
                break;
            default:
                response = this.generateDefaultResponse(results);
        }

        return response;
    }

    // 【新增】生成篩選結果的回應
    generateFilteredResponse(intent, results) {
        let html = `<div class="response-text">`;
        
        const filterType = results.filterType === 'manufacturer' ? '製造商' : '封裝';
        const filterValue = results.filterValue;
        
        if (results.count === 0) {
            html += `<p>😕 在現有結果中沒有找到 <strong>${filterValue}</strong> 的料號</p>`;
            html += `<p>💡 建議：重新搜尋或選擇其他${filterType}</p>`;
        } else {
            html += `<p>✅ 已篩選出 <strong>${filterValue}</strong> 的料號，共 <strong>${results.count}</strong> 筆</p>`;
            
            // 顯示篩選統計
            if (results.data[0]._similarity !== undefined) {
                const highCount = results.data.filter(p => p._similarity >= 90).length;
                const mediumCount = results.data.filter(p => p._similarity >= 75 && p._similarity < 90).length;
                const lowCount = results.data.filter(p => p._similarity >= 60 && p._similarity < 75).length;
                
                html += `<div style="background-color: #fff3cd; padding: 10px; border-radius: 5px; margin: 10px 0;">`;
                html += `<strong>📊 相似度分布：</strong> `;
                if (highCount > 0) html += `<span style="color: #0f5132;">高 (90+分): ${highCount}筆</span> `;
                if (mediumCount > 0) html += `<span style="color: #664d03;">中 (75-89分): ${mediumCount}筆</span> `;
                if (lowCount > 0) html += `<span style="color: #842029;">低 (60-74分): ${lowCount}筆</span>`;
                html += `</div>`;
            }
            
            html += this.generateResultTable(results.data);
        }
        
        html += `</div>`;
        return html;
    }

    generateCompareResponse(results) {
        if (!results.data || results.data.length < 2) {
            return '抱歉，無法找到足夠的資料進行比較。';
        }

        const part1 = results.data[0].data[0];
        const part2 = results.data[1].data[0];
        
        if (!part1 || !part2) {
            return '抱歉，找不到完整的料號資訊進行比較。';
        }

        let html = `<div class="response-text">`;
        html += `<h4>📊 ${results.partNumbers[0]} vs ${results.partNumbers[1]}</h4>`;
        html += `<table class="result-table">`;
        html += `<thead><tr><th>規格</th><th>${part1.Partnumber}</th><th>${part2.Partnumber}</th></tr></thead>`;
        html += `<tbody>`;
        
        const compareFields = [
            { key: 'Manufacturer', label: '製造商' },
            { key: 'Package_Case', label: '封裝' },
            { key: 'Transistor_Polarity', label: '極性' },
            { key: 'Vds_Q1', label: 'Vds (V)' },
            { key: 'Id_TC_25_Q1', label: 'Id (A)' },
            { key: 'Rds_On_Max_Q1', label: 'Rds(on) (Ω)' }
        ];

        compareFields.forEach(field => {
            const val1 = part1[field.key] || '-';
            const val2 = part2[field.key] || '-';
            const isDifferent = val1 !== val2;
            
            html += `<tr ${isDifferent ? 'style="background-color: #fff3cd;"' : ''}>`;
            html += `<td><strong>${field.label}</strong></td>`;
            html += `<td>${val1}</td>`;
            html += `<td>${val2}</td>`;
            html += `</tr>`;
        });

        html += `</tbody></table></div>`;
        return html;
    }

    // 改進的空結果回應
    generateEmptyResponseEnhanced(intent) {
        let message = '😕 抱歉，沒有找到符合條件的資料。\n\n';
        
        if (intent.parameters.partNumber) {
            message += `🔍 料號「**${intent.parameters.partNumber}**」可能：\n`;
            message += `• 不在我們的資料庫中\n`;
            message += `• 拼寫有誤（請檢查是否正確）\n\n`;
        }
        
        if (Object.keys(intent.parameters).length > 1) {
            message += `📋 您的篩選條件可能過於嚴格：\n`;
            const params = [];
            if (intent.parameters.vds) params.push(`Vds ${intent.parameters.vds_operator} ${intent.parameters.vds}V`);
            if (intent.parameters.id) params.push(`Id ${intent.parameters.id_operator} ${intent.parameters.id}A`);
            if (intent.parameters.rds) params.push(`Rds ${intent.parameters.rds_operator} ${intent.parameters.rds}Ω`);
            if (params.length > 0) {
                message += params.join(', ') + '\n\n';
            }
        }
        
        message += `💡 **建議：**\n`;
        message += `• 放寬部分條件重新搜尋\n`;
        message += `• 嘗試搜尋相似的料號\n`;
        message += `• 使用進階查詢功能\n\n`;
        message += `📞 需要協助？聯繫 **Bryan Sung** 或 **Jacko Chiu**`;
        
        return message;
    }

    generateSimilarPartsResponse(intent, results) {
        const partNumber = intent.parameters.partNumber || '您查詢的料號';
        const manufacturer = intent.parameters.manufacturer || '';
    
        let html = `<div class="response-text">`;
    
        // 【新增】獲取原始料號（第一筆）
        const originalPart = results.data.length > 0 ? results.data[0] : null;
    
        if (!originalPart) {
            return this.generateEmptyResponseEnhanced(intent);
        }
    
        // 【新增】計算所有替代料的相似度
        const alternativesWithSimilarity = [];
        for (let i = 1; i < results.data.length; i++) {
            const part = results.data[i];
            const similarity = this.calculateSimilarity(originalPart, part);
        
            // 只保留相似度 >= 閾值的料號
            if (similarity >= this.similarityThreshold) {
                part._similarity = similarity;
                alternativesWithSimilarity.push(part);
            }
        }
    
        // 【新增】按相似度排序（高到低）
        alternativesWithSimilarity.sort((a, b) => b._similarity - a._similarity);
    
        // 【新增】統計各等級數量
        const highCount = alternativesWithSimilarity.filter(p => p._similarity >= 90).length;
        const mediumCount = alternativesWithSimilarity.filter(p => p._similarity >= 75 && p._similarity < 90).length;
        const lowCount = alternativesWithSimilarity.filter(p => p._similarity >= 60 && p._similarity < 75).length;
    
        if (manufacturer) {
            html += `<p>✅ 為您找到 <strong>${manufacturer} ${partNumber}</strong> 的相似料號，共 <strong>${alternativesWithSimilarity.length}</strong> 筆結果</p>`;
        } else {
            html += `<p>✅ 為您找到 <strong>${partNumber}</strong> 的相似料號，共 <strong>${alternativesWithSimilarity.length}</strong> 筆結果</p>`;
        }
    
        // 【新增】顯示相似度分布
        if (alternativesWithSimilarity.length > 0) {
            html += `<div style="background-color: #fff3cd; padding: 10px; border-radius: 5px; margin: 10px 0;">`;
            html += `<strong>📊 相似度分布：</strong> `;
            if (highCount > 0) html += `<span style="color: #0f5132;">高 (90+分): ${highCount}筆</span> `;
            if (mediumCount > 0) html += `<span style="color: #664d03;">中 (75-89分): ${mediumCount}筆</span> `;
            if (lowCount > 0) html += `<span style="color: #842029;">低 (60-74分): ${lowCount}筆</span>`;
            html += `</div>`;
        }

        // 顯示原始料號資訊
        html += `<div style="background-color: #e3f2fd; padding: 12px; border-radius: 5px; margin: 10px 0; border-left: 4px solid var(--primary-color);">`;
        html += `<strong>📌 原始料號規格：</strong><br>`;
        html += `製造商: ${originalPart.Manufacturer || '-'} | `;
        html += `封裝: ${originalPart.Package_Case || '-'} | `;
        html += `Vds: ${originalPart.Vds_Q1 || '-'} V | `;
        html += `極性: ${originalPart.Transistor_Polarity || '-'}`;
        html += `</div>`;

        // 【修改】顯示帶相似度的結果表格
        html += this.generateResultTable(alternativesWithSimilarity.slice(0, 20));
    
        // 【新增】如果沒有找到符合閾值的替代料
        if (alternativesWithSimilarity.length === 0) {
            html += `<div style="margin-top: 15px; padding: 15px; background-color: #f8d7da; border-radius: 5px; color: #842029;">`;
            html += `<strong>⚠️ 注意：</strong>沒有找到相似度達到 ${this.similarityThreshold}分 以上的替代料。<br>`;
            html += `建議：聯繫技術支持 Bryan Sung 或 Jacko Chiu 獲取專業建議。`;
            html += `</div>`;
        } else {
            // 添加後續建議
            html += `<div style="margin-top: 15px; padding: 10px; background-color: #f8f9fa; border-radius: 5px;">`;
            html += `💡 <strong>提示：</strong>您可以說「只要 Infineon 的」來進一步篩選結果`;
            html += `</div>`;
        }
    
        html += `</div>`;

        return html;
    }


    generateListResponse(intent, results) {
        let html = `<div class="response-text">`;
        
        html += `<p>✅ 根據您的條件，為您找到 <strong>${results.data.length}</strong> 筆符合的料號</p>`;
        
        const conditions = [];
        if (intent.parameters.application) conditions.push(`📱 應用: ${intent.parameters.application}`);
        if (intent.parameters.manufacturer) conditions.push(`🏭 製造商: ${intent.parameters.manufacturer}`);
        if (intent.parameters.polarity) conditions.push(`⚡ 極性: ${intent.parameters.polarity}`);
        if (intent.parameters.package) conditions.push(`📦 封裝: ${intent.parameters.package}`);
        if (intent.parameters.vds) conditions.push(`⚡ Vds ${intent.parameters.vds_operator} ${intent.parameters.vds}V`);
        if (intent.parameters.id) conditions.push(`⚡ Id ${intent.parameters.id_operator} ${intent.parameters.id}A`);
        if (intent.parameters.rds) conditions.push(`⚡ Rds ${intent.parameters.rds_operator} ${intent.parameters.rds}Ω`);
        
        if (conditions.length > 0) {
            html += `<div style="background-color: #e3f2fd; padding: 10px; border-radius: 5px; margin: 10px 0;">`;
            html += `<strong>🔍 查詢條件：</strong><br>${conditions.join(' | ')}`;
            html += `</div>`;
        }

        html += this.generateResultTable(results.data.slice(0, 20)); // 顯示前20筆
        html += `</div>`;

        return html;
    }

    generateDefaultResponse(results) {
        let html = `<div class="response-text">`;
        html += `<p>✅ 為您找到 <strong>${results.data.length}</strong> 筆相關資料</p>`;
        html += this.generateResultTable(results.data.slice(0, 10));
        html += `</div>`;
        return html;
    }

    generateResultTable(data) {
        if (!data || data.length === 0) {
            return '<p>沒有可顯示的資料</p>';
        }

        let html = `<table class="result-table">`;
        html += `<thead><tr>`;
        html += `<th>製造商</th>`;
        html += `<th>料號</th>`;
        html += `<th>封裝</th>`;
        html += `<th>極性</th>`;
        html += `<th>Vds(V)</th>`;
        html += `<th>Id(A)</th>`;
        html += `<th>Rds(Ω)</th>`;
        if (data[0]._similarity !== undefined) {
            html += `<th>相似度</th>`;
        }
        html += `</tr></thead><tbody>`;

        data.forEach(row => {
            html += `<tr>`;
            html += `<td>${row.Manufacturer || '-'}</td>`;
            html += `<td>${row.Partnumber || '-'}</td>`;
            html += `<td>${row.Package_Case || '-'}</td>`;
            html += `<td>${row.Transistor_Polarity || '-'}</td>`;
            html += `<td>${row.Vds_Q1 || '-'}</td>`;
            html += `<td>${row.Id_TC_25_Q1 || row.Id_TA_25_Q1 || '-'}</td>`;
            html += `<td>${row.Rds_On_Max_Q1 || '-'}</td>`;
            
            if (row._similarity !== undefined) {
                const similarity = row._similarity;
                let badgeClass = 'similarity-low';
                let badgeText = '低';
                
                if (similarity >= 90) {
                    badgeClass = 'similarity-high';
                    badgeText = '高';
                } else if (similarity >= 75) {
                    badgeClass = 'similarity-medium';
                    badgeText = '中';
                }
                
                html += `<td><span class="similarity-badge ${badgeClass}">${badgeText}</span></td>`;
            }
            
            html += `</tr>`;
        });

        html += `</tbody></table>`;
        return html;
    }

    addUserMessage(message) {
        const messagesContainer = document.getElementById('chatMessages');
        
        const messageDiv = document.createElement('div');
        messageDiv.className = 'message user';
        messageDiv.innerHTML = `
            <div class="message-content">${this.escapeHtml(message)}</div>
            <div class="message-avatar">
                <i class="fas fa-user"></i>
            </div>
        `;
        
        messagesContainer.appendChild(messageDiv);
        this.scrollToBottom();
    }

    addAssistantMessage(message) {
        const messagesContainer = document.getElementById('chatMessages');
        
        const messageDiv = document.createElement('div');
        messageDiv.className = 'message assistant';
        messageDiv.innerHTML = `
            <div class="message-avatar">
                <i class="fas fa-robot"></i>
            </div>
            <div class="message-content">${message}</div>
        `;
        
        messagesContainer.appendChild(messageDiv);
        this.scrollToBottom();
    }

    showTyping() {
        const messagesContainer = document.getElementById('chatMessages');
        
        const typingDiv = document.createElement('div');
        typingDiv.className = 'message assistant';
        typingDiv.id = 'typingIndicator';
        typingDiv.innerHTML = `
            <div class="message-avatar">
                <i class="fas fa-robot"></i>
            </div>
            <div class="typing-indicator show">
                <span></span>
                <span></span>
                <span></span>
            </div>
        `;
        
        messagesContainer.appendChild(typingDiv);
        this.scrollToBottom();
    }

    hideTyping() {
        const typingIndicator = document.getElementById('typingIndicator');
        if (typingIndicator) {
            typingIndicator.remove();
        }
    }

    setInputEnabled(enabled) {
        const input = document.getElementById('chatInput');
        const sendButton = document.getElementById('sendBtn');
        const clearButton = document.getElementById('clearBtn');
        
        input.disabled = !enabled;
        sendButton.disabled = !enabled;
        clearButton.disabled = !enabled;
    }

    scrollToBottom() {
        const messagesContainer = document.getElementById('chatMessages');
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

// 初始化聊天機器人
document.addEventListener('DOMContentLoaded', () => {
    window.chatApp = new MOSFETChatbot();
});
class MOSFETApp {
    constructor() {
        this.apiUrl = '/api';
        this.numericFilters = {};
        this.similarityThreshold = 60; // 相似度閾值，預設為60%
        this.lastResults = null; // 儲存上次搜尋結果
		this.isSearching = false;  // 新增：防止重複搜尋的標記
		
		// 新增：製造商篩選相關
        this.selectedManufacturers = new Set(['Diodes', 'ONSemi']); // 預設選中
        this.availableManufacturers = new Set();
        this.filteredResults = null;
        
        // 新增：封裝標準化映射表
        this.packageNormalizationMap = this.createPackageNormalizationMap();
        
        this.initializeApp();
    }

    // 新增：創建封裝標準化映射表
    createPackageNormalizationMap() {
        return {
            // SOT-23 系列 (小信號封裝)
            'SOT-23': [
                'SOT-23', 'SOT23', 'TO-236AB', 'TO-236AB (SOT23)', 'SOT-23 (TO-236)', 
                'SOT23 (TO-236AB)', 'PG-SOT-23', 'PG-SOT23', 'SOT-23-3', 'SC59', 
                'SC-59', 'SOT-23/SUPERSOT-23', 'SUPERSOT-23', 'TO-236 (SOT-23)',
                'SOT-23 (TO-236)', 'TO-236', 'SOT-23-3L', 'SOT-23 6L', 'SOT-23 6L-1',
                'Micro3 (SOT-23)', 'Micro3™ (SOT-23)', 'Micro3TM (SOT-23)', 
                'SOT23F', 'SOT-23 (Type DN)', 'SOT23 (Type DN)', 'PG-SOT23-3'
            ],
        
            // SO-8 系列 (8引腳小輪廓封裝) - 只保留真正的 SO-8
            'SO-8': [
                'SO-8', 'SO8', 'SOIC8', 'SOIC-8', 'SOP-8', 'SOP8', 'SOIC8 (SO-8)', 
                'PG-DSO-8', 'SM-8', 'SO-8 FL', 'SO-8FL', 'SO8FL', 'SOIC8 CASE 751EB', 
                'SOT96-1', 'SO8 (SOT96-1)', 'PG-SO 8', 'SOP-8L', 'DUAL SO8FL', 
                'SO8FL Dual', 'DUAL SO8-FL', 'SM-8 (8 LEAD SOT223)'
            ],
            
            // PowerPAK SO-8 系列 (Vishay特殊封裝)
            'PowerPAK SO-8': [
                'PowerPAK SO-8', 'PowerPAK SO-8L', 'PowerPAK SO-8S', 'PowerPAK SO-8SW',
                'PowerPAK SO-8 Single', 'PowerPAK SO-8 Dual'
            ],
            
            // DFN5/DFNW5 系列 (從 SO-8 中移出)
            'DFN5/DFNW5': [
                'DFN5', 'DFNW5', 'DFN5 (SO-8FL)', 'DFNW5 (SO-8FL)', 'DFN5 (SO8FL)', 
                'DFN5 (SO-8 FL)', 'DFNW5 (SO8FL)', 'DFN5 5x6', 'DFN5 5x6, 1.27P (SO-8FL)',
                'DFN5 / DFNW5', 'DFN5/DFNW5', 'DFN5, CASE 506EZ', 'DFN5 (SO8FL WF) CASE 507BA',
                'DFNW5 SO8-FL', 'DFNW5 (SO-8FL)', 'DFNW5 (SO8FL) CASE 507BA',
                'DFNW5 (SO8-FL, CASE 507BD)', 'DFNW5 (SO8FL)'
            ],
			
			// TO-220 系列 (標準功率封裝) - 移除 FP 變體
            'TO-220': [
                'TO-220', 'TO-220AB', 'TO-220-3LD', 'TO-220-3',
                'PG-TO220-3', 'PG-TO 220', 'PG-TO 220-3', 'TO-220AB-L',
                'TO-220-3L', 'PG-TO220', 'PG-TO 220', 'TO-220-3-LD',
                'TO-220 3-Lead', 'TO-220AB CASE 340AT', 'TO-220-3LD CASE 340AT',
                'TO220', 'TO220AB', 'TO-220 AB', 'TO220-3', 'TO-220-3 LEAD',
                'TO-220-3F', 'TO-220Pak', 'SOT78 (TO220AB)', 'SOT78 (TO-220AB)',
                'TO-220AB (SOT78)', 'PG-TO220-3-1', 'TO-220-3L'
            ],

            // TO-220FP 系列 (全塑封絕緣封裝) - 新增獨立分組
            'TO-220FP': [
                'TO-220 Fullpack', 'TO-220 FULLPAK', 'TO-220 Full-Pak',
                'Thin-Lead TO-220 FULLPAK', 'TO-220 FULLPAK Thin Lead',
                'TO-220FP ultra narrow leads', 'TO-220F-3SG',
                'TO-220 Fullpack, 3-Lead', 'PG-TO220 FullPAK', 'PG-TO220-FP',
                'TO-220FP', 'TO-220-FP', 'Overmolded TO-220',
                'Isolated TO-220', 'ISOLATED TO-220', 'ITO-220AB-F',
				'Thin-lead TO-220 FULLPAK', 'TO-220F', 'TO-220 Fullpack / TO-220F-3SG CASE 221AT'
            ],
        
            // TO-252 / DPAK 系列 (表貼功率封裝)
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
        
            // TO-263 / D2PAK 系列 (大功率表貼封裝)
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
        
            // TO-247 系列 (大功率封裝) - 移除 Super-247 變體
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
        
            // Max247 / Super-247 系列 - 獨立分組
            'Super-247': [
                'Super-247', 'Max247', 'Super247', 'MAX247'
            ],
        
            // SOT-223 系列 (中功率表貼封裝)
            'SOT-223': [
                'SOT-223', 'SOT223', 'PG-SOT223', 'SOT-223 (TO-261)', 'SC-73', 
                'SC-73 (SOT223)', 'TO-261', 'PG-SOT223-4', 'PG-SOT223-4-1',
                'SOT-223-2L', 'SOT223 (Type DN)', 'SOT-223 (TO-261)', 
                'SOT-223, DFN6'
            ],
        
            // PG-TDSON-8 系列
            'PG-TDSON-8': [
                'PG-TDSON-8', 'PG-TDSON-8-33', 'PG-TDSON-8-34', 'PG-TDSON-8-43',
                'PG-TDSON-8-53', 'PG-TDSON-8-60', 'PG-TDSON-8-61',
                'TDSON-8', 'TSON-8', 'PG-TSON-8', 'SSO8 dual (TDSON-8-4)',
                'PG-TDSON-8 FL', 'TDSON-8 FL', 'PG-TDSON-8-4', 'PG-TDSON-8-10',
                'PG-WSON-8', 'PG-WSON-8-2', 'TSON-8-3', 'PG-TSON-8-3',
                'PG-TISON-8', 'PG-TISON8-4'
            ],
        
            // PG-TSDSON-8 系列
            'PG-TSDSON-8': [
                'PG-TSDSON-8', 'PG-TSDSON-8 FL', 'PG-TSDSON-8-32', 
                'PG-TSDSON-8-33', 'PG-TSDSON-8-44', 'PG-TSDSON-8-39',
                'PG-TSDSON-8LTI'
            ],
        
            // SOT-323 / SC-70 系列 (小型封裝)
            'SOT-323/SC-70': [
                'SOT-323', 'SOT323', 'SC-70', 'SC70', 'SOT323 (SC-70)', 'SC-70 (SOT323)', 
                'PG-SOT-323', 'SC-70 (6 leads)', 'SOT-323', 'PowerPAK SC-70',
                'PowerPAK SC-70-6L', 'Thin PowerPAK SC-70', 'SOT323 (SC70)',
                'SC-70 (SOT-323)', 'SC-70 (6-LEADS)'
            ],
        
            // SOT-363 / SC-88 系列 (6引腳小型封裝) - 移除 SOT-353
            'SOT-363/SC-88': [
                'SOT-363', 'SOT363', 'SC-88', 'SC88', 'TSSOP6', 'SOT363 (SC-88)', 
                'SC-88/SC70-6/SOT-363', 'PG-SOT-363', 'SC-88 (SOT-363)', 'TSSOP6 (SOT363)',
                'SC-88 (SC-70 6 Lead)',
                'SC-88/SC-70 6 Lead', 'SC88FL / MCPH6', 'MCPH6 SC-88, SOT-363',
                'SOT363 (TSSOP6)', 'TSSOP6 (SOT363)', 'SC70-6',
                'SC-88 (6-LEADS)', 'SOT363 (Standard)', 'PG-SOT363', 'SC-88/SC70-6'
            ],
            
            // SOT-353 系列 (5引腳小型封裝) - 獨立分組
            'SOT-353': [
                'SOT-353', 'SOT353', 'SC-74A'
            ],
        
            // DirectFET 系列
            'DirectFET': [
                'DirectFET', 'DirectFET Medium Can', 'DirectFET Large Can',
                'DirectFET Large Can (L8)', 'DirectFET™ Large Can (LA)',
                'DirectFET2 Large Can (L8)', 'DirectFET MX', 'DirectFET MZ',
                'DirectFET MT', 'DirectFET ME', 'DirectFET MN Outline',
                'DirectFET® ME', 'DirectFET MZ Outline', 'Direct FET Large Can (L8)'
            ],
        
            // WLCSP 系列
            'WLCSP': [
                'WLCSP4', 'WLCSP6', 'WLCSP9', 'CSP4', 'MICRO FOOT CSP',
                'MICRO FOOT® 1.5 x 1 SMD', 'MICRO FOOT 1 x 1',
                'MICRO FOOT® 0.8 x 0.8 mm', 'WL-CSP', 'MICRO FOOT (WL-CSP)',
                'MICRO FOOT® 1.6 x 1.6', 'MICRO FOOT', 'MICRO FOOT 1x1',
                'MICRO FOOT® 6-Bump', 'MICRO FOOT 4-Bump', 'MICRO FOOT 0.8 x 0.8',
                'MICRO FOOT® 2.4 x 2 mm (30 Bumps)', 'MicroFOOT® 2x2NB'
            ],
        
            // TSOP-6 系列 (獨立分組)
            'TSOP-6': [
                'TSOP-6', 'TSOP6', 'P-TSOP6-6', 'PG-TSOP-6', 'PG-TSOP6',
                'SC-74', 'SC-74; TSOP6 (SOT457)', 'SOT457', 'SOT457 (TSOP6)',
                'TSOP6 (SOT457)', 'TSOP6 (SC-74)', 'PG-TSOP-6-1', 
                'SC-74 (TSOP6)', 'SOT457 (SC-74)', 'SOT457; TSOP6 (SC-74)'
            ],
            
            // TSSOP 系列 (獨立分組)
            'TSSOP': [
                'TSSOP-8', 'TSSOP-8L', 'TSSOP8', 'TSSOP-16', 'TSSOP16'
            ],
            
            // TSOT-23-6 系列 (獨立分組)
            'TSOT-23-6': [
                'TSOT-23-6', 'TSOT23-6', 'TSOT23 6-Lead', 'TSOT-23-6 (SUPERSOT-6)',
                'TSOT-23-6 (SUPERSOT™-6)', 'TSOT23 6-Lead SUPERSOT-6',
                'SSOT-6', 'SUPERSOT-6', 'TSOT23', 'TSOT23 6-Lead (SUPERSOT-6)'
            ],
        
            // PowerPAK 系列 (Vishay封裝) - 移除 PowerPAK SO-8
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
        
            // LFPAK 系列 (Nexperia封裝)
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
        
            // Power-SO8 系列 (為了向後相容)
            'Power-SO8': [
                'Power-SO8', 'LFPAK56; Power-SO8', 'LFPAK (Power-SO8)', 
                'LFPAK56 (Power-SO8)', 'LFPAK56E; Power-SO8 (SOT1023)'
            ],
        
            // PowerDI 系列 (Diodes Inc封裝)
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
        
            // DFN 系列 (雙扁平無引線封裝)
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
        
            // WDFN 系列 (雙扁平無引線封裝變體)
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
        
            // TO-92 系列 (小功率通孔封裝)
            'TO-92': [
                'TO-92', 'TO-92 Compatible', 'E-Line', 'E-Line (TO-92 Compatible)', 
                'TO-226AA (TO-92)', 'TO-92-18RM', 'TO-92-18RM (TO-18 Lead Form)',
                'E-Line TO92 Compatible', 'E-Line TO92', 'E-Line TO-92',
                'TO92', 'E-Line TO-92 Compatible'
            ],
        
            // SOT-89 系列
            'SOT-89': [
                'SOT-89', 'SOT89', 'SC-89', 'P-SOT89-4-2', 'PG-SOT89', 'PG-SOT-89',
                'SC-89 (3 leads)', 'SC-89 (Pb-Free)', 'SC-89 Dual (SOT-563F)',
                'SC-89 Dual (6 leads)', 'SC-89 (6-LEADS)', 'SC-89 (6 leads)'
            ],
        
            // ChipFET 系列
            'ChipFET': [
                'ChipFET', '1206-8 ChipFET', 'PowerPAK ChipFET', 'ChipFET CASE 1206A',
                'ChipFET CASE 1206A STYLE 1'
            ],
        
            // I2PAK / TO-262 系列
            'I2PAK/TO-262': [
                'I2PAK', 'I²PAK', 'TO-262', 'TO-262AA',
                'I2PAK (TO-262)', 'TO-262 (I2PAK)', 'PG-TO262',
                'PG-TO262-3', 'I2PAK (SOT226)', 'SOT226', 'TO262',
                'PG-TO 262-3', 'PG-TO262-3-1', 'D2Pak TO-262',
                'D2Pak (TO-262)', 'I²PAK (TO-262)', 'I2PAK (TO-262, SOT226)',
                'I2PAK (SOT226, TO-262)', 'TO-262 (through-hole version)'
            ],
			
			// I2PAKFP / TO-281 系列 (全塑封絕緣版本)
			'I2PAKFP/TO-281': [
                'I2PAKFP (TO-281)', 'I2PAKFP', 'I²PAKFP (TO-281)',
                'TO-281'
            ],
        
            // IPAK / TO-251 系列
            'IPAK/TO-251': [
                'IPAK', 'I-PAK', 'TO-251', 'TO-251AA', 'IPAK (TO-251)',
                'TO-251 (IPAK)', 'PG-TO251', 'PG-TO251-3', 'TO251',
                'PG-TO 251 (IPAK)', 'I²PAK (TO-251AA)', 'I-Pak (TO-251AA)',
                'TO-251AA (I-PAK)', 'I-PAK (TO-251AA)', 'I-Pak',
                'I-Pak Leadform 701', 'DPAK3 (IPAK) CASE 369AR'
            ],
        
            // PowerFLAT 系列
            'PowerFLAT': [
                'PowerFLAT 5x6', 'PowerFLAT™ 5x6', 'PowerFLAT 5x6 HV',
                'PowerFLAT™ 5x6 HV', 'PowerFLAT 5x6 VHV', 'PowerFLAT™ 5x6 VHV',
                'PowerFLAT 5x6 double island', 'PowerFLAT 8x8 HV',
                'PowerFLAT™ 8x8 HV', 'PowerFLAT 3.3x3.3', 'PowerFLAT™ 3.3x3.3',
                'PowerFLAT 2x2', 'PowerFLAT™ 2x2'
            ],
        
            // H-PSOF8L / TOLL 系列
            'TOLL': [
                'TOLL', 'H-PSOF8L', 'H-PSOF8L 11.68x9.80', 'MO-299A',
                'MO-299A (TOLL)', 'TOLL CASE 100CU', 'POWERDI1012-8 (TOLL)',
                'POWERDI1012-8', 'sTOLL', 'TOLLK'
            ],
        
            // H-PSOF 系列
            'H-PSOF': [
                'H-PSOF8L', 'MO-299A', 'PG-HSOF-5-1', 'PG-HSOF-5-2',
                'PG-HSOF-5-4', 'PG-HSOF-5-5', 'PG-HSOF-8', 'PG-HSOF-8-1',
                'PG-HSOF-8-2', 'PG‑HSOF‑8', 'PG-LHSOF-4'
            ],
        
            // PG-VSON 系列
            'PG-VSON': [
                'PG-VSON-4', 'PG-VSON-6'
            ],
        
            // PG-HSOG 系列
            'PG-HSOG': [
                'PG-HSOG-4', 'PG-HSOG-4-1', 'PG-HSOG-8', 'PG-HSOG-8-1'
            ],
        
            // PG-HDSOP 系列
            'PG-HDSOP': [
                'PG-HDSOP-10', 'PG-HDSOP-16', 'PG-HDSOP-16-1', 'PG-HDSOP-16-2',
                'PG-HDSOP-16-U03', 'PG-HDSOP-22', 'PG-HDSOP-22-3', 'PG-HDSOP-22-U03',
                'PG‑HDSOP‑16', 'PG‑HDSOP‑22', 'PG-HDSOP-22 (QDPAK)'
            ],
        
            // PG-LHDSO 系列
            'PG-LHDSO': [
                'PG-LHDSO-10-1', 'PG-LHDSO-10-2', 'PG-LHDSO-10-3'
            ],
        
            // SOT-26 系列 (6引腳特殊封裝)
            'SOT-26': [
                'SOT26', 'SOT-26', 'TSOT26', 'TSOT-26', 'U-DFN2020-6 (Type B)',
                'U-DFN2020-6 Type B', 'U-DFN2020-6'
            ],
        
            // PQFN 系列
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
        
            // SOT 系列其他
            'SOT-523': [
                'SOT-523', 'SOT523', 'SOT-523'
            ],
        
            'SOT-563': [
                'SOT-563', 'SOT563', 'SOT-563'
            ],
        
            'SOT-666': [
                'SOT-666', 'SOT666'
            ],
        
            'SOT-416': [
                'SOT-416', 'SOT416', 'SOT416 (SC-75)', 'SC-75', 'SC-75 / SOT-416',
                'SC-75 / SOT-416 (Pb-Free)', 'SC-75A'
            ],
        
            'SOT-723': [
                'SOT-723', 'SOT723'
            ],
        
            'SOT-883': [
                'SOT-883', 'SOT883', 'SOT883 (SC-101)', 'SOT-883 (XDFN3)',
                'DFN1006-3 (SOT883)', 'DFN1006B-3 (SOT883B)', 'SOT883B'
            ],
        
            'SOT-963': [
                'SOT-963', 'SOT963'
            ],
        
            'SOT-426': [
                'SOT-426', 'SOT426'
            ],
        
            // TO-3P 系列
            'TO-3P': [
                'TO-3P', 'TO-3P-3LD', 'TO-3P-3L', 'TO-3PN', 'TO-3P-3LD CASE 340BZ',
                'TO-3PF', 'TO-3PF 3L', 'TO-3P / TO-247 / TO-268', 'TO-268HV / TO-247 / TO-264K',
                'TO-220 / TO-263 / TO-247 / TO-268HV', 'TO-263, TO-220, TO-3P',
                'TO-263 / TO-220 / TO-3P / TO-247', 'TO-247 / TO-3P', 'TO-247 / TO-268',
                'TO-3P / PLUS220 / PLUS220SMD', 'TO-3P (IXTQ), TO-268 (IXTT)'
            ],
        
            // TO-264 系列
            'TO-264': [
                'TO-264', 'TO-264 AA', 'TO-264P', 'TO-264K', 'PLUS 247 / TO-264',
                'PLUS-264', 'PLUS264', 'PLUS264TM', 'PLUS264TM (IXFB)', 'Plus264',
                'PLUS TO-264', 'PLUS 247', 'PLUS247', 'TO-264 PLUS', 'TO-247PLUS-HV'
            ],
        
            // TO-268 系列
            'TO-268': [
                'TO-268', 'TO-268HV', 'TO-268 (D3)', 'TO-268 (D3 PAK)', 'TO-268 AA',
                'TO-268S', 'TO-268-2L', 'TO-268 / TO-247', 'TO-268 / TO-3P / TO-247',
                'TO-268 (IXTT)', 'TO-268HV / TO-247 / TO-264K'
            ],
        
            // ISOPLUS 系列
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
        
            // PLUS220 系列
            'PLUS220': [
                'PLUS220', 'PLUS220SMD', 'TO-247 / PLUS220 / TO-268'
            ],
        
            // miniBLOC 系列 (SOT-227 基礎)
            'miniBLOC': [
                'miniBLOC', 'miniBLOC, SOT-227 B', 'miniBLOC, SOT-227', 'miniBLOC SOT-227B',
                'miniBLOC (SOT-227)', 'miniBLOC (SOT-227B)', 'MiniBLOC SOT-227 B',
                'miniBLOC, SOT-227 B (IXFN)', 'miniBLOC (SOT-227 B)', 
                'miniBLOC (SOT-227B Outline)', 'SOT-227B (minibloc)'
            ],
            
            // SOT-227 系列 (獨立標準封裝)
            'SOT-227': [
                'SOT-227', 'SOT-227B', 'SOT-227 B', 'SOT227', 'SOT227B',
                'SOT-227 B (miniBLOC)', 'SOT-227B (miniBLOC)', 'SOT-227B (IXFN)',
                'SOT-227 miniBLOC', 'SOT-227B miniBLOC'
            ],
        
            // TO-204 系列
            'TO-204': [
                'TO-204 AA', 'TO-204 AE'
            ],
        
            // EasyPACK 系列
            'EasyPACK': [
                'EasyPACK module', 'EasyPACK™ module', 'EasyPACK 2B module',
                'EasyPACK™ 2B module', 'EasyPACK 1B module', 'EasyPACK™',
                'EasyPACK', 'EasyDUAL module', '62 mm C-Series module',
                'EconoDUAL™3 module', 'XHP™2 module'
            ],
        
            // SMPD 系列
            'SMPD': [
                'SMPD', 'SMPD Package', 'SMPD (electrically isolated surface to heatsink)'
            ],
        
            // H²PAK 系列
            'H²PAK': [
                'H²PAK-2', 'H2PAK-2', 'H²PAK-6', 'H2PAK-6', 'H²PAK-7'
            ],
        
            // HiP247 系列
            'HiP247': [
                'HiP247'
            ],
        
            // ACEPACK 系列
            'ACEPACK': [
                'ACEPACK SMIT'
            ],
        
            // TO-LL 系列
            'TO-LL': [
                'TO-LL type A', 'TO-LL type A2'
            ],
        
            // SOT-28FL 系列
            'SOT-28FL': [
                'SOT-28FL', 'SOT-28FL / ECH8', 'ECH8'
            ],
        
            // GPLUS264 系列
            'GPLUS264': [
                'GPLUS264'
            ],
        
            // TCPAK 系列
            'TCPAK': [
                'TCPAK57', 'TCPAK10', 'TCPAK10 5.1x7.5'
            ],
        
            // ThinPAK 系列
            'ThinPAK': [
                'ThinPAK 5x6 SMD'
            ],
        
            // XLLGA 系列
            'XLLGA': [
                'XLLGA6', 'XLLGA3'
            ],
        
            // XDFN 系列
            'XDFN': [
                'XDFNW3', 'XDFN3', 'SOT-883 (XDFN3)'
            ],
        
            // CFD 系列
            'CFD': [
                'CFD'
            ],
        
            // EFCP 系列
            'EFCP': [
                'EFCP'
            ],
        
            // Wafer 系列
            'Wafer': [
                'Wafer Sawn on Foil', 'Wafer Unsawn on Foil'
            ],
            
            // MSOP 系列 (獨立分組)
            'MSOP': [
                'MSOP8', 'MSOP-8', 'MSOP-10', 'MSOP10'
            ],
        
            // U-DFN 系列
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
        
            // V-DFN 系列
            'V-DFN': [
                'V-DFN2050-4', 'V-DFN3020-8', 'V-DFN3020-8 (Type N)', 'V-DFN3030-8',
                'V-DFN3030-8 (Type H)', 'V-DFN3030-8 (Type K)', 'V-DFN3030-8 (Type Q)',
                'V-DFN3333-8', 'V-DFN3333-8 (Type B)', 'V-DFN5045-12', 'V-DFN5045-12 (Type B)',
                'V-DFN5045-12 (Type C)'
            ],
        
            // W-DFN 系列
            'W-DFN': [
                'W-DFN5020-6'
            ],
        
            // X-DFN 系列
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
        
            // PG-VITFN 系列
            'PG-VITFN': [
                'PG-VITFN-10'
            ],
        
            // PG-WHITFN 系列
            'PG-WHITFN': [
                'PG-WHITFN-10-1'
            ],
        
            // PG-TTFN 系列
            'PG-TTFN': [
                'PG-TTFN-9', 'PG-TTFN-9-1', 'PG-TTFN-9-3', 'PG‑TTFN‑9'
            ],
        
            // PG-WHTFN 系列
            'PG-WHTFN': [
                'PG-WHTFN-9', 'PG‑WHTFN‑9'
            ],
        
            // PG-WHSON 系列
            'PG-WHSON': [
                'PG-WHSON-8'
            ],
        
            // DFN 特殊系列
            'DFN-Special': [
                'DFN1411-3'
            ],
        
            // SOT 特殊系列
            'SOT-Special': [
                'SOT23-6L', 'SOT23-6L-1', 'SOT-23 6L', 'SOT-23 6L-1'
            ],
        
            // TO-227 系列
            'TO-227': [
                'TO-227'
            ]
        };
    }


    // 新增：標準化封裝名稱的函數
    normalizePackageName(packageName) {
        if (!packageName || packageName === '-' || packageName === '' || packageName === 'NULL') {
            return null;
        }

        // 清理封裝名稱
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

    // 新增：後備標準化規則
    fallbackNormalization(packageName) {
        const packageLower = packageName.toLowerCase();
    
        // 定義關鍵字映射規則
        const keywordMappings = [
            { keywords: ['sot23', 'sot-23', 'to-236'], standard: 'SOT-23' },
            { keywords: ['so-8', 'so8', 'soic-8', 'soic8'], standard: 'SO-8' },
            { keywords: ['to-220'], standard: 'TO-220' },
            { keywords: ['dpak', 'to-252'], standard: 'DPAK/TO-252' },
            { keywords: ['d2pak', 'd²pak', 'to-263'], standard: 'D2PAK/TO-263' },
            { keywords: ['to-247'], standard: 'TO-247' },
            { keywords: ['sot223', 'sot-223'], standard: 'SOT-223' },
            { keywords: ['sot323', 'sc-70', 'sc70'], standard: 'SOT-323/SC-70' },
            { keywords: ['sot363', 'sc-88', 'sc88'], standard: 'SOT-363/SC-88' },
            { keywords: ['powerpak'], standard: 'PowerPAK' },
            { keywords: ['lfpak'], standard: 'LFPAK' },
            { keywords: ['powerdi'], standard: 'PowerDI' },
            { keywords: ['dfn'], standard: 'DFN' },
            { keywords: ['wdfn'], standard: 'WDFN' },
            { keywords: ['to-92'], standard: 'TO-92' },
            { keywords: ['sot-89', 'sot89'], standard: 'SOT-89' },
            { keywords: ['tsop-6', 'tsop6'], standard: 'TSOP-6' },
            { keywords: ['i2pak', 'i²pak', 'to-262'], standard: 'I2PAK/TO-262' },
            { keywords: ['ipak', 'i-pak', 'to-251'], standard: 'IPAK/TO-251' },
            { keywords: ['directfet'], standard: 'DirectFET' },
            { keywords: ['wlcsp'], standard: 'WLCSP' },
            { keywords: ['powerflat'], standard: 'PowerFLAT' },
            { keywords: ['toll', 'h-psof8l'], standard: 'TOLL' },
            { keywords: ['tsot-23-6', 'tsot23-6', 'supersot-6'], standard: 'TSOT-23-6' },
            { keywords: ['pg-tdson-8', 'tdson-8', 'tson-8'], standard: 'PG-TDSON-8' },
            { keywords: ['super-247', 'max247'], standard: 'Super-247' }
        ];
    
        // 按關鍵字匹配
        for (const mapping of keywordMappings) {
            if (mapping.keywords.some(keyword => packageLower.includes(keyword))) {
                return mapping.standard;
            }
        }
    
        // 如果都不匹配，返回原始名稱
        return packageName;
    }

    async initializeApp() {
        try {
            // 初始化UI元件
            this.attachEventListeners();
			
			// 新增：載入資料庫總筆數
            this.loadDatabaseStats();
            
            // 暫時不需要全部過濾器選項，直接待機等待用戶輸入料號
            // document.getElementById('searchBtn').addEventListener('click', () => {
                //this.searchDatabase();
            //});
        } catch (error) {
            console.error('Error initializing app:', error);
            this.showError('初始化應用程式失敗');
        }
    }
	
	// 新增函數：載入資料庫統計資訊
    async loadDatabaseStats() {
        try {
            const response = await fetch(`${this.apiUrl}/stats`);
            if (response.ok) {
                const data = await response.json();
                const totalElement = document.getElementById('totalRecords');
                if (totalElement && data.total) {
                    totalElement.textContent = data.total.toLocaleString('zh-TW');
                }
            }
        } catch (error) {
            console.error('無法載入資料庫統計:', error);
            const totalElement = document.getElementById('totalRecords');
            if (totalElement) {
                totalElement.textContent = 'N/A';
            }
        }
    }

    // 顯示錯誤訊息，可選擇是否自動隱藏
    showError(message, autoHide = true) {
        const errorDiv = document.getElementById('errorMessage');
        if (!errorDiv) return;
    
        errorDiv.textContent = message;
        errorDiv.classList.remove('d-none');
    
        // 只有在 autoHide 為 true 時才自動隱藏
        if (autoHide) {
            // 5秒後隱藏錯誤
            setTimeout(() => {
                errorDiv.classList.add('d-none');
            }, 5000);
        }
    }

    // 顯示/隱藏加載指示器
    showLoading(show = true) {
        const loadingDiv = document.getElementById('loadingIndicator');
        if (show) {
            loadingDiv.classList.remove('d-none');
        } else {
            loadingDiv.classList.add('d-none');
        }
    }

    // 附加事件監聽器
    attachEventListeners() {
        // 搜索按鈕
        document.getElementById('searchBtn').addEventListener('click', () => {
            this.searchDatabase();
        });

        // 重置按鈕
        document.getElementById('resetBtn').addEventListener('click', () => {
            this.resetForm();
        });

        // 料號輸入框Enter鍵觸發搜索
        const partNumberInput = document.getElementById('manufacturerKeyword');
        if (partNumberInput) {
            partNumberInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    this.searchDatabase();
                }
            });
        }
    }

    // 重置表單
    resetForm() {
        // 清空料號輸入
        const partNumberInput = document.getElementById('manufacturerKeyword');
        if (partNumberInput) {
            partNumberInput.value = '';
        }

        // 相似度閾值固定為60%
        this.similarityThreshold = 60;

        // 清空結果
        this.clearResults();
    }

    // 清空結果顯示
    clearResults() {
        const tableHeaders = document.getElementById('tableHeaders');
        const tableBody = document.getElementById('tableBody');
        const searchedPartCard = document.getElementById('searchedPartCard');
        const searchedPartInfo = document.getElementById('searchedPartInfo');
        
        if (tableHeaders) tableHeaders.innerHTML = '';
        if (tableBody) tableBody.innerHTML = '';
        
        if (searchedPartInfo) searchedPartInfo.innerHTML = '';
        
        if (searchedPartCard) searchedPartCard.style.display = 'none';
		
		// 【新增】確保表格容器是可見的
        const tableContainer = document.querySelector('.table-responsive');
        if (tableContainer) {
            tableContainer.style.display = 'block';
        }
        
        // 更新結果計數
        const countElement = document.getElementById('resultsCount');
        if (countElement) {
            countElement.textContent = 0;
        }
        
        // 清空上次結果
        this.lastResults = null;
		
		// 新增：清空製造商相關資料
        this.availableManufacturers.clear();
        this.filteredResults = null;
        this.selectedManufacturers = new Set(['Diodes', 'ONSemi']); // 重置為預設值
		
		// 隱藏製造商篩選器
        const filterDiv = document.getElementById('manufacturerFilter');
        if (filterDiv) {
            filterDiv.style.display = 'none';
        }
    }

    // 構建搜索過濾條件
    buildSearchFilters() {
        const filters = {};
        
        // 獲取料號關鍵字
        const partNumberInput = document.getElementById('manufacturerKeyword');
        if (partNumberInput && partNumberInput.value.trim()) {
            filters.manufacturer_keyword = partNumberInput.value.trim();
        } else {
            // 如果沒有輸入料號，顯示錯誤
            this.showError('請輸入MOSFET料號進行搜索');
            return null;
        }
        
        return filters;
    }

    // 搜索資料庫並顯示結果
    async searchDatabase() {
		
		// 防止重複點擊
        if (this.isSearching) {
            console.log('搜尋正在進行中，請稍候...');
            return;
        }
		
        try {
			
			this.isSearching = true;  // 設定搜尋中標記
			
            // 清空先前結果
            this.clearResults();
        
            // 隱藏任何現有的錯誤訊息
            const errorDiv = document.getElementById('errorMessage');
            if (errorDiv) {
                errorDiv.textContent = '';
                errorDiv.classList.add('d-none');
            }
        
            // 構建搜索過濾條件
            const filters = this.buildSearchFilters();
            if (!filters) {
                return; // 如果沒有有效過濾條件，停止搜索
            }
            
            this.showLoading(true);
            
            // 發送搜索請求
            const response = await fetch(`${this.apiUrl}/search`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(filters)
            });
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const data = await response.json();
            console.log("搜索返回數據:", data); // 添加調試日誌
        
            // 確保 data.data 始終是數組
            if (!data.data) data.data = [];
        
            // 儲存結果以便之後重新渲染
            this.lastResults = data;
            
            // 顯示結果
            this.displayResults(data);
            
            this.showLoading(false);
			this.isSearching = false;  // 重置搜尋標記
        } catch (error) {
            console.error('搜索資料庫時出錯:', error);
            this.showError('搜索失敗，請稍後再試');
            this.showLoading(false);
			this.isSearching = false;  // 錯誤時也要重置標記
        }
    }

    // 修改：計算相似度得分 (0-100分) - 使用封裝標準化
    calculateSimilarity(originalPart, alternativePart) {
        // 如果原始零件或替代零件無效，返回0分
        if (!originalPart || !alternativePart) {
            return 0;
        }
        
        // 1. 硬性條件檢查 (必須完全匹配，才能獲得60分基礎分數)
        // 晶體管極性 - 必須匹配
        //if (originalPart.Transistor_Polarity !== alternativePart.Transistor_Polarity) {
        //    return 0;
        //}
        
		// 1. 硬性條件檢查 (只需檢查封裝，其他條件已在 SQL 層處理)
        // 封裝 - 使用標準化比較
        const originalPackage = this.normalizePackageName(originalPart.Package_Case);
        const alternativePackage = this.normalizePackageName(alternativePart.Package_Case);
        
        // 記錄封裝比較的調試信息
        console.log(`封裝比較: ${originalPart.Package_Case} (${originalPackage}) vs ${alternativePart.Package_Case} (${alternativePackage})`);
        
        if (!originalPackage || !alternativePackage || originalPackage !== alternativePackage) {
            return 0;
        }
        
        // 通道數 - 必須匹配
        //if (originalPart.Number_of_Channels !== alternativePart.Number_of_Channels) {
        //    return 0;
        //}
        
        // 檢查是否為 Dual MOS
        const isDualMos = originalPart.Number_of_Channels === '2';
        // 【刪除或註解掉以下 Vds 和 Id 檢查，因為已經在 SQL 層處理】
		/*
        if (isDualMos) {
            // 對於雙通道 MOS，檢查 Q1 和 Q2 的 Vds 和 Id_TC_25
        
            // Vds_Q1 - 替代料號必須大於等於原始料號
            const origVdsQ1 = originalPart.Vds_Q1;
            const altVdsQ1 = alternativePart.Vds_Q1;
            if (origVdsQ1 && altVdsQ1 && !isNaN(parseFloat(origVdsQ1)) && !isNaN(parseFloat(altVdsQ1))) {
                if (Math.abs(parseFloat(altVdsQ1)) < Math.abs(parseFloat(origVdsQ1))) {
                    return 0;
                }
            }
        
            // Vds_Q2 - 替代料號必須大於等於原始料號
            const origVdsQ2 = originalPart.Vds_Q2;
            const altVdsQ2 = alternativePart.Vds_Q2;
            if (origVdsQ2 && altVdsQ2 && !isNaN(parseFloat(origVdsQ2)) && !isNaN(parseFloat(altVdsQ2))) {
                if (Math.abs(parseFloat(altVdsQ2)) < Math.abs(parseFloat(origVdsQ2))) {
                    return 0;
                }
            } 
        
            // Id Q1 - 智能判斷 TC 或 TA
            if (!this.checkIdCompatibility(originalPart, alternativePart, 'Q1')) {
                return 0;
            }

            // Id Q2 - 智能判斷 TC 或 TA
            if (!this.checkIdCompatibility(originalPart, alternativePart, 'Q2')) {
                return 0;
            }
        } else {
            // 對於單通道 MOS，只檢查 Q1 的參數
        
            // Vds_Q1 - 替代料號必須大於等於原始料號
            const origVds = originalPart.Vds_Q1;
            const altVds = alternativePart.Vds_Q1;
            if (origVds && altVds && !isNaN(parseFloat(origVds)) && !isNaN(parseFloat(altVds))) {
                if (Math.abs(parseFloat(altVds)) < Math.abs(parseFloat(origVds))) {
                    return 0;
                }
            }
        
            // Id Q1 - 智能判斷 TC 或 TA
            if (!this.checkIdCompatibility(originalPart, alternativePart, 'Q1')) {
                return 0;
            }
        }*/
    
        // 通過所有硬性條件檢查，獲得60分基礎分數
        let score = 60;
        
        if (isDualMos) {
            // 2. 對於 Dual MOS，分別計算 Q1 和 Q2 的相似度，然後取較低值
            const q1Score = this.calculateChannelSimilarity(originalPart, alternativePart, 'Q1');
            const q2Score = this.calculateChannelSimilarity(originalPart, alternativePart, 'Q2');
            
            console.log(`Q1 相似度: ${q1Score}, Q2 相似度: ${q2Score}`);
            
            // 取兩個通道相似度的最小值，確保兩個通道都符合要求
            const channelScore = Math.min(q1Score, q2Score);
            
            // 最終分數 = 基礎分數 + 通道相似度
            return score + channelScore;
        } else {
            // 對於單通道 MOS，只計算 Q1 的附加分數
            
            // Rds_On_Max_Q1 (10分) - 小於等於原值給滿分，否則按比例給分（注意Rds越低越好）
            const origRds = originalPart.Rds_On_Max_Q1;
            const altRds = alternativePart.Rds_On_Max_Q1;
            // 如果原始料號沒有 Rds 值，直接給 10 分
            if (!origRds || origRds === '-' || origRds === '' || origRds === 'NULL') 
            {
                score += 10;
            }
            else if (origRds && altRds && !isNaN(parseFloat(origRds)) && !isNaN(parseFloat(altRds))) {
                const origRdsNum = parseFloat(origRds);
                const altRdsNum = parseFloat(altRds);
                
                if (origRdsNum > 0 && altRdsNum > 0) {
                    if (altRdsNum <= origRdsNum) {
                        score += 10; // 滿分10分
                    } else {
                        // 允許最多增加到原值的200%
                        const rdsRatio = origRdsNum / altRdsNum;
                        if (rdsRatio >= 0.5) { // 0.5對應於200%的原始值
                            // 從50%到100%線性增加分數
                            const rdsScore = Math.round(10 * (rdsRatio - 0.5) / 0.5);
                            score += Math.max(0, rdsScore);
                        }
                    }
                }
            }
            
            // Vgs_Max_Q1 (10分) - 在原值±20%範圍內給滿分，否則按比例給分
            const origVgsMax = originalPart.Vgs_Max_Q1;
            const altVgsMax = alternativePart.Vgs_Max_Q1;
            
			if (!origVgsMax || origVgsMax === '-' || origVgsMax === '' || origVgsMax === 'NULL') {
                score += 10;
            }
            else if (origVgsMax && altVgsMax && !isNaN(parseFloat(origVgsMax)) && !isNaN(parseFloat(altVgsMax))) {
                const origVgsMaxNum = parseFloat(origVgsMax);
                const altVgsMaxNum = parseFloat(altVgsMax);
                
                if (origVgsMaxNum > 0 && altVgsMaxNum > 0) {
                    // 計算比率，確保小值/大值
                    const vgsMaxRatio = Math.min(origVgsMaxNum, altVgsMaxNum) / Math.max(origVgsMaxNum, altVgsMaxNum);
                    
                    if (vgsMaxRatio >= 0.8) { // 在80%以上給滿分
                        score += 10;
                    } else if (vgsMaxRatio >= 0.6) { // 從60%到80%按比例給分
                        const vgsMaxScore = Math.round(10 * (vgsMaxRatio - 0.6) / 0.2);
                        score += Math.max(0, vgsMaxScore);
                    }
                }
            }
            
            // Qg_Typ_Q1 (10分) - 小於等於原值給滿分，否則按比例給分（注意Qg越低越好）
            const origQg = originalPart.Qg_Typ_Q1;
            const altQg = alternativePart.Qg_Typ_Q1;
            
			// 如果原始料號沒有 Qg 值，直接給 10 分
            if (!origQg || origQg === '-' || origQg === '' || origQg === 'NULL') {
                score += 10;
            }
            else if (origQg && altQg && !isNaN(parseFloat(origQg)) && !isNaN(parseFloat(altQg))) {
                const origQgNum = parseFloat(origQg);
                const altQgNum = parseFloat(altQg);
                
                if (origQgNum > 0 && altQgNum > 0) {
                    if (altQgNum <= origQgNum) {
                        score += 10; // 滿分10分
                    } else {
                        // 允許最多增加到原值的200%
                        const qgRatio = origQgNum / altQgNum;
                        if (qgRatio >= 0.5) { // 0.5對應於200%的原始值
                            // 從50%到100%線性增加分數
                            const qgScore = Math.round(10 * (qgRatio - 0.5) / 0.5);
                            score += Math.max(0, qgScore);
                        }
                    }
                }
            }
            
            // ESD_Diodes (10分) - 相同或更好給滿分
            const origEsd = originalPart.ESD_Diodes;
            const altEsd = alternativePart.ESD_Diodes;
        
            if (origEsd && altEsd) {
                // 如果值相同或替代料號的值是"Yes"而原料號不是，給滿分
                if (origEsd === altEsd || (altEsd === 'Yes' && origEsd !== 'Yes')) {
                    score += 10;
                } else if (origEsd === 'Yes' && altEsd !== 'Yes') {
                    // 原料號有ESD保護但替代料號沒有，給0分
                    // 不給分
                } else {
                    score += 0;
                }
            }
        }
        
        // 確保分數在0-100範圍內
        return Math.min(100, Math.max(0, score));
    }
    // === PART 1 結束 ===
	// 新增：智能檢查 Id 相容性的函數
    checkIdCompatibility(originalPart, alternativePart, channel) {
        // 取得原始料號的 TC 和 TA 值
        const origIdTC = originalPart[`Id_TC_25_${channel}`];
        const origIdTA = originalPart[`Id_TA_25_${channel}`];
    
        // 取得替代料號的 TC 和 TA 值
        const altIdTC = alternativePart[`Id_TC_25_${channel}`];
        const altIdTA = alternativePart[`Id_TA_25_${channel}`];
    
        // 判斷原始料號有哪種 Id 值
        const origHasTC = origIdTC && origIdTC !== '-' && origIdTC !== '' && origIdTC !== 'NULL' && !isNaN(parseFloat(origIdTC));
        const origHasTA = origIdTA && origIdTA !== '-' && origIdTA !== '' && origIdTA !== 'NULL' && !isNaN(parseFloat(origIdTA));
    
        // 判斷替代料號有哪種 Id 值
        const altHasTC = altIdTC && altIdTC !== '-' && altIdTC !== '' && altIdTC !== 'NULL' && !isNaN(parseFloat(altIdTC));
        const altHasTA = altIdTA && altIdTA !== '-' && altIdTA !== '' && altIdTA !== 'NULL' && !isNaN(parseFloat(altIdTA));
    
        console.log(`Id 比較 (${channel}) - 原始: TC=${origIdTC}, TA=${origIdTA}; 替代: TC=${altIdTC}, TA=${altIdTA}`);
    
        // 如果原始料號沒有任何 Id 值，視為通過
        if (!origHasTC && !origHasTA) {
            return true;
        }
    
        // 如果原始料號同時有 TC 和 TA
        if (origHasTC && origHasTA) {
            // 替代料號至少要有其中一個，且該值要大於等於對應的原始值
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
            // 兩個都不符合
            return false;
        }
    
        // 如果原始料號只有 TC
        if (origHasTC && !origHasTA) {
            if (!altHasTC) {
                // 替代料號沒有 TC 值，不符合
                return false;
            }
            const origTCNum = Math.abs(parseFloat(origIdTC));
            const altTCNum = Math.abs(parseFloat(altIdTC));
            return altTCNum >= origTCNum;
        }
    
        // 如果原始料號只有 TA
        if (!origHasTC && origHasTA) {
            if (!altHasTA) {
                // 替代料號沒有 TA 值，不符合
                return false;
            }
            const origTANum = Math.abs(parseFloat(origIdTA));
            const altTANum = Math.abs(parseFloat(altIdTA));
            return altTANum >= origTANum;
        }
    
        // 不應該到達這裡
        return false;
    }
	// === PART 2 開始 ===
    
    // 新增：計算單個通道的相似度（Q1 或 Q2）
    calculateChannelSimilarity(originalPart, alternativePart, channel) {
        let channelScore = 0;
        
        // Rds_On_Max (10分) - 小於等於原值給滿分，否則按比例給分（注意Rds越低越好）
        const origRds = originalPart[`Rds_On_Max_${channel}`];
        const altRds = alternativePart[`Rds_On_Max_${channel}`];
        
		if (!origRds || origRds === '-' || origRds === '' || origRds === 'NULL') {
            channelScore += 10;
        }
        else if (origRds && altRds && !isNaN(parseFloat(origRds)) && !isNaN(parseFloat(altRds))) {
            const origRdsNum = parseFloat(origRds);
            const altRdsNum = parseFloat(altRds);
            
            if (origRdsNum > 0 && altRdsNum > 0) {
                if (altRdsNum <= origRdsNum) {
                    channelScore += 10; // 滿分10分
                } else {
                    // 允許最多增加到原值的200%
                    const rdsRatio = origRdsNum / altRdsNum;
                    if (rdsRatio >= 0.5) { // 0.5對應於200%的原始值
                        // 從50%到100%線性增加分數
                        const rdsScore = Math.round(10 * (rdsRatio - 0.5) / 0.5);
                        channelScore += Math.max(0, rdsScore);
                    }
                }
            }
        }
        
        // Vgs_Max (10分) - 在原值±20%範圍內給滿分，否則按比例給分
        const origVgsMax = originalPart[`Vgs_Max_${channel}`];
        const altVgsMax = alternativePart[`Vgs_Max_${channel}`];
        
        if (!origVgsMax || origVgsMax === '-' || origVgsMax === '' || origVgsMax === 'NULL') {
            channelScore += 10;
        }
		else if (origVgsMax && altVgsMax && !isNaN(parseFloat(origVgsMax)) && !isNaN(parseFloat(altVgsMax))) {
            const origVgsMaxNum = parseFloat(origVgsMax);
            const altVgsMaxNum = parseFloat(altVgsMax);
            
            if (origVgsMaxNum > 0 && altVgsMaxNum > 0) {
                // 計算比率，確保小值/大值
                const vgsMaxRatio = Math.min(origVgsMaxNum, altVgsMaxNum) / Math.max(origVgsMaxNum, altVgsMaxNum);
                
                if (vgsMaxRatio >= 0.8) { // 在80%以上給滿分
                    channelScore += 10;
                } else if (vgsMaxRatio >= 0.6) { // 從60%到80%按比例給分
                    const vgsMaxScore = Math.round(10 * (vgsMaxRatio - 0.6) / 0.2);
                    channelScore += Math.max(0, vgsMaxScore);
                }
            }
        }
        
        // Qg_Typ (10分) - 小於等於原值給滿分，否則按比例給分（注意Qg越低越好）
        const origQg = originalPart[`Qg_Typ_${channel}`];
        const altQg = alternativePart[`Qg_Typ_${channel}`];
        
		// 如果原始料號沒有 Qg 值，直接給 10 分
        if (!origQg || origQg === '-' || origQg === '' || origQg === 'NULL') {
            channelScore += 10;
        }
        else if (origQg && altQg && !isNaN(parseFloat(origQg)) && !isNaN(parseFloat(altQg))) {
            const origQgNum = parseFloat(origQg);
            const altQgNum = parseFloat(altQg);
            
            if (origQgNum > 0 && altQgNum > 0) {
                if (altQgNum <= origQgNum) {
                    channelScore += 10; // 滿分10分
                } else {
                    // 允許最多增加到原值的200%
                    const qgRatio = origQgNum / altQgNum;
                    if (qgRatio >= 0.5) { // 0.5對應於200%的原始值
                        // 從50%到100%線性增加分數
                        const qgScore = Math.round(10 * (qgRatio - 0.5) / 0.5);
                        channelScore += Math.max(0, qgScore);
                    }
                }
            }
        }
        
        // ESD_Diodes (10分) - 相同或更好給滿分
        // 對於雙通道MOS，ESD_Diodes可能是共用的，不會有Q1/Q2的區分
        const origEsd = originalPart.ESD_Diodes;
        const altEsd = alternativePart.ESD_Diodes;
    
        if (origEsd && altEsd) {
            // 如果值相同或替代料號的值是"Yes"而原料號不是，給滿分
            if (origEsd === altEsd || (altEsd === 'Yes' && origEsd !== 'Yes')) {
                channelScore += 10;
            } else if (origEsd === 'Yes' && altEsd !== 'Yes') {
                // 原料號有ESD保護但替代料號沒有，給0分
                // 不給分
            } else {
                channelScore += 0;
            }
        }
        
        return channelScore;
    }

    // 顯示搜索結果
    displayResults(data) {
        const tableHeaders = document.getElementById('tableHeaders');
        const tableBody = document.getElementById('tableBody');
        const searchedPartCard = document.getElementById('searchedPartCard');
        const searchedPartInfo = document.getElementById('searchedPartInfo');
        const errorDiv = document.getElementById('errorMessage');
        const countElement = document.getElementById('resultsCount');
        const tableContainer = document.querySelector('.table-responsive');
    
        // 清除任何現有的錯誤訊息
        if (errorDiv) {
            errorDiv.textContent = '';
            errorDiv.classList.add('d-none');
        }
		
		// 【重要修正】確保表格容器是可見的
        if (tableContainer) {
            tableContainer.style.display = 'block';  // 重新顯示表格容器
        }
    
        // 檢查數據是否為空
        if (!data || !data.data || (Array.isArray(data.data) && data.data.length === 0)) {
            // 有 reason 再細分訊息
            if (data && data.reason === 'no_match') {
                this.showError('查無符合條件的 MOSFET 料號，請聯絡Bryan Sung, Jacko Chiu', true);
            } else if (data && data.reason === 'sql_error') {
                this.showError('資料庫查詢失敗，請聯絡系統管理員', true);
            } else {
                this.showError('沒有查到資料', true);
            }
            // 更新計數顯示
            if (countElement) countElement.textContent = 0;
            return;
        }
    
        // 確保必要的DOM元素存在
        if (!tableHeaders || !tableBody) {
            this.showError('頁面元素不完整，無法顯示結果');
            return;
        }
    
        // 更新結果計數
        if (countElement) {
            countElement.textContent = data.data.length || 0;
        }
    
        // 清空之前的結果
        tableHeaders.innerHTML = '';
        tableBody.innerHTML = '';
    
        if (searchedPartInfo) {
            searchedPartInfo.innerHTML = '';
        }
    
        if (searchedPartCard) {
            searchedPartCard.style.display = 'none';
        }
    
        // 獲取輸入的料號
        const partNumberInput = document.getElementById('manufacturerKeyword');
        let inputPartNumber = partNumberInput ? partNumberInput.value.trim().toLowerCase() : '';

        
        // 【修改1】查找所有完全匹配的原始料號
        let searchedPartRows = [];
		// 檢查是否有 original_part 資訊（從多筆選擇或製造商篩選後傳入）
        if (data.original_part) {
            // 使用傳入的 original_part 資訊
            searchedPartRows = [data.original_part];
            inputPartNumber = data.original_part.Partnumber.toLowerCase();
        } else if (inputPartNumber) {
            searchedPartRows = data.data.filter(row => 
                row.Partnumber && row.Partnumber.toLowerCase() === inputPartNumber.toLowerCase()
            );
        }

        // 【修改2】如果有多筆相同料號的資料，只顯示原始料號詳細資訊
        if (searchedPartRows.length > 1) {
			
            // 檢查是否是從多筆選擇後的查詢（後端會返回 original_part）
            const isFromMultipleSelection = data.original_part !== undefined;
					    
            // 如果不是從多筆選擇來的，顯示多筆選擇畫面
            if (!isFromMultipleSelection) {
                // 顯示多筆原始料號資訊
                this.displayMultipleOriginalParts(searchedPartRows);
            
                // 隱藏替代料查詢結果的表格
                if (tableContainer) {
                    tableContainer.style.display = 'none';
                }
			
			    // 【新增】隱藏表格標題
                if (tableHeaders) {
                    tableHeaders.innerHTML = '';
                }
            
                // 更新計數為找到的原始料號數量
                if (countElement) {
                    countElement.textContent = 0;
                }
            
                return; // 結束函數，不顯示替代料
            }
		}
		
		// 【新增】確保表格容器在顯示替代料時是可見的
        if (tableContainer) {
            tableContainer.style.display = 'block';
        }

        // 以下是原有邏輯，當只有一筆或沒有完全匹配時的處理
        let searchedPartRow = searchedPartRows.length > 0 ? searchedPartRows[0] : null;

        // 根據是否為雙通道 MOS 動態決定顯示欄位
        const isSingleChannel = !searchedPartRow || searchedPartRow.Number_of_Channels === '1';
        let displayColumns = [];
        
        if (isSingleChannel) {
            // 單通道 MOS - 檢查是否有 TC 和 TA 值
            const hasTC = searchedPartRow && searchedPartRow.Id_TC_25_Q1 && 
                          searchedPartRow.Id_TC_25_Q1 !== '-' && 
                          searchedPartRow.Id_TC_25_Q1 !== '' && 
                          searchedPartRow.Id_TC_25_Q1 !== 'NULL';
    
            const hasTA = searchedPartRow && searchedPartRow.Id_TA_25_Q1 && 
                          searchedPartRow.Id_TA_25_Q1 !== '-' && 
                          searchedPartRow.Id_TA_25_Q1 !== '' && 
                          searchedPartRow.Id_TA_25_Q1 !== 'NULL';
						  
						  
		    // 新增：檢查是否有 Pd TC 和 TA 值
            const hasPdTC = searchedPartRow && searchedPartRow.Pd_TC_25_Q1 && 
                            searchedPartRow.Pd_TC_25_Q1 !== '-' && 
                            searchedPartRow.Pd_TC_25_Q1 !== '' && 
                            searchedPartRow.Pd_TC_25_Q1 !== 'NULL';

            const hasPdTA = searchedPartRow && searchedPartRow.Pd_TA_25_Q1 && 
                            searchedPartRow.Pd_TA_25_Q1 !== '-' && 
                            searchedPartRow.Pd_TA_25_Q1 !== '' && 
                            searchedPartRow.Pd_TA_25_Q1 !== 'NULL';

            displayColumns = [
                'Manufacturer', 'Partnumber', 'Package_Case', 
                'Transistor_Polarity', 'Number_of_Channels',
                'Vds_Q1'
            ];
    
            // 根據原始料號的值決定顯示哪些欄位
            if (hasTC && hasTA) {
                // 兩個都有，顯示兩個欄位
                displayColumns.push('Id_TC_25_Q1', 'Id_TA_25_Q1');
            } else if (hasTC) {
                // 只有 TC
                displayColumns.push('Id_TC_25_Q1');
            } else if (hasTA) {
                // 只有 TA
                displayColumns.push('Id_TA_25_Q1');
            }
			
			// 根據原始料號的值決定顯示哪些 Pd 欄位
            if (hasPdTC && hasPdTA) {
                // 兩個都有，顯示兩個欄位
                displayColumns.push('Pd_TC_25_Q1', 'Pd_TA_25_Q1');
            } else if (hasPdTC) {
                // 只有 TC
                displayColumns.push('Pd_TC_25_Q1');
            } else if (hasPdTA) {
                // 只有 TA
                displayColumns.push('Pd_TA_25_Q1');
            }
    
            displayColumns.push('Rds_On_Max_Q1', 'Vgs_Max_Q1', 'Qg_Typ_Q1', 'ESD_Diodes');
        } else {
            // 雙通道 MOS - 為每個通道檢查 TC 和 TA
            const hasTCQ1 = searchedPartRow && searchedPartRow.Id_TC_25_Q1 && 
                            searchedPartRow.Id_TC_25_Q1 !== '-' && 
                            searchedPartRow.Id_TC_25_Q1 !== '' && 
                            searchedPartRow.Id_TC_25_Q1 !== 'NULL';
    
            const hasTAQ1 = searchedPartRow && searchedPartRow.Id_TA_25_Q1 && 
                            searchedPartRow.Id_TA_25_Q1 !== '-' && 
                            searchedPartRow.Id_TA_25_Q1 !== '' && 
                            searchedPartRow.Id_TA_25_Q1 !== 'NULL';

            const hasTCQ2 = searchedPartRow && searchedPartRow.Id_TC_25_Q2 && 
                            searchedPartRow.Id_TC_25_Q2 !== '-' && 
                            searchedPartRow.Id_TC_25_Q2 !== '' && 
                            searchedPartRow.Id_TC_25_Q2 !== 'NULL';
    
            const hasTAQ2 = searchedPartRow && searchedPartRow.Id_TA_25_Q2 && 
                            searchedPartRow.Id_TA_25_Q2 !== '-' && 
                            searchedPartRow.Id_TA_25_Q2 !== '' && 
                             searchedPartRow.Id_TA_25_Q2 !== 'NULL';
							 
		    // Q1 的 Pd 欄位檢查
            const hasPdTCQ1 = searchedPartRow && searchedPartRow.Pd_TC_25_Q1 && 
                              searchedPartRow.Pd_TC_25_Q1 !== '-' && 
                              searchedPartRow.Pd_TC_25_Q1 !== '' && 
                              searchedPartRow.Pd_TC_25_Q1 !== 'NULL';

            const hasPdTAQ1 = searchedPartRow && searchedPartRow.Pd_TA_25_Q1 && 
                              searchedPartRow.Pd_TA_25_Q1 !== '-' && 
                              searchedPartRow.Pd_TA_25_Q1 !== '' && 
                              searchedPartRow.Pd_TA_25_Q1 !== 'NULL';

            // Q2 的 Pd 欄位檢查
            const hasPdTCQ2 = searchedPartRow && searchedPartRow.Pd_TC_25_Q2 && 
                              searchedPartRow.Pd_TC_25_Q2 !== '-' && 
                              searchedPartRow.Pd_TC_25_Q2 !== '' && 
                              searchedPartRow.Pd_TC_25_Q2 !== 'NULL';

            const hasPdTAQ2 = searchedPartRow && searchedPartRow.Pd_TA_25_Q2 && 
                              searchedPartRow.Pd_TA_25_Q2 !== '-' && 
                              searchedPartRow.Pd_TA_25_Q2 !== '' && 
                              searchedPartRow.Pd_TA_25_Q2 !== 'NULL';

            displayColumns = [
                'Manufacturer', 'Partnumber', 'Package_Case', 
                'Transistor_Polarity', 'Number_of_Channels',
                'Vds_Q1'
            ];
    
            // Q1 的 Id 欄位
            if (hasTCQ1 && hasTAQ1) {
                displayColumns.push('Id_TC_25_Q1', 'Id_TA_25_Q1');
            } else if (hasTCQ1) {
                displayColumns.push('Id_TC_25_Q1');
            } else if (hasTAQ1) {
                displayColumns.push('Id_TA_25_Q1');
            }
			// Q1 的 Pd 欄位
            if (hasPdTCQ1 && hasPdTAQ1) {
                displayColumns.push('Pd_TC_25_Q1', 'Pd_TA_25_Q1');
            } else if (hasPdTCQ1) {
                displayColumns.push('Pd_TC_25_Q1');
            } else if (hasPdTAQ1) {
                displayColumns.push('Pd_TA_25_Q1');
            }
    
            displayColumns.push('Rds_On_Max_Q1', 'Vgs_Max_Q1', 'Qg_Typ_Q1', 'Vds_Q2');
    
            // Q2 的 Id 欄位
            if (hasTCQ2 && hasTAQ2) {
                displayColumns.push('Id_TC_25_Q2', 'Id_TA_25_Q2');
            } else if (hasTCQ2) {
                displayColumns.push('Id_TC_25_Q2');
            } else if (hasTAQ2) {
                displayColumns.push('Id_TA_25_Q2');
            }
			// Q2 的 Pd 欄位
            if (hasPdTCQ2 && hasPdTAQ2) {
                displayColumns.push('Pd_TC_25_Q2', 'Pd_TA_25_Q2');
            } else if (hasPdTCQ2) {
                displayColumns.push('Pd_TC_25_Q2');
            } else if (hasPdTAQ2) {
                displayColumns.push('Pd_TA_25_Q2');
            }
    
            displayColumns.push('Rds_On_Max_Q2', 'Vgs_Max_Q2', 'Qg_Typ_Q2', 'ESD_Diodes');
        }

        // 顯示原始料號詳細資訊卡片
        if (searchedPartRow && searchedPartCard && searchedPartInfo) {
            searchedPartCard.style.display = 'block';
            
            // 獲取 Q1 和 Q2 的主要值，用於顯示
            const vdsQ1 = searchedPartRow.Vds_Q1 || '-';
            const vdsQ2 = searchedPartRow.Vds_Q2 || '-';

            // 智能判斷要顯示 TC 還是 TA
            const idTCQ1 = searchedPartRow.Id_TC_25_Q1;
            const idTAQ1 = searchedPartRow.Id_TA_25_Q1;
            const idTCQ2 = searchedPartRow.Id_TC_25_Q2;
            const idTAQ2 = searchedPartRow.Id_TA_25_Q2;

            // 判斷 Q1 使用哪種 Id
            let idQ1 = '-';
            let idQ1Label = 'Id(TC = 25°C)';
            if (idTCQ1 && idTCQ1 !== '-' && idTCQ1 !== '' && idTCQ1 !== 'NULL') {
                idQ1 = idTCQ1;
                idQ1Label = 'Id(TC = 25°C)';
            } else if (idTAQ1 && idTAQ1 !== '-' && idTAQ1 !== '' && idTAQ1 !== 'NULL') {
                idQ1 = idTAQ1;
                idQ1Label = 'Id(TA = 25°C)';
            }

            // 判斷 Q2 使用哪種 Id
            let idQ2 = '-';
            let idQ2Label = 'Id(TC = 25°C)';
            if (idTCQ2 && idTCQ2 !== '-' && idTCQ2 !== '' && idTCQ2 !== 'NULL') {
                idQ2 = idTCQ2;
                idQ2Label = 'Id(TC = 25°C)';
            } else if (idTAQ2 && idTAQ2 !== '-' && idTAQ2 !== '' && idTAQ2 !== 'NULL') {
                idQ2 = idTAQ2;
                idQ2Label = 'Id(TA = 25°C)';
            }
			
            const rdsMaxQ1 = searchedPartRow.Rds_On_Max_Q1 || '-';
            const rdsMaxQ2 = searchedPartRow.Rds_On_Max_Q2 || '-';
            const vgsMaxQ1 = searchedPartRow.Vgs_Max_Q1 || '-';
            const vgsMaxQ2 = searchedPartRow.Vgs_Max_Q2 || '-';
            const qgQ1 = searchedPartRow.Qg_Typ_Q1 || '-';
			// 新增 Pd 值的智能判斷
            const pdTCQ1 = searchedPartRow.Pd_TC_25_Q1;
            const pdTAQ1 = searchedPartRow.Pd_TA_25_Q1;
            const pdTCQ2 = searchedPartRow.Pd_TC_25_Q2;
            const pdTAQ2 = searchedPartRow.Pd_TA_25_Q2;
			
			// 判斷 Q1 使用哪種 Pd
            let pdQ1 = '-';
            let pdQ1Label = 'Pd(TC = 25°C)';
            if (pdTCQ1 && pdTCQ1 !== '-' && pdTCQ1 !== '' && pdTCQ1 !== 'NULL') {
                pdQ1 = pdTCQ1;
                pdQ1Label = 'Pd(TC = 25°C)';
            } else if (pdTAQ1 && pdTAQ1 !== '-' && pdTAQ1 !== '' && pdTAQ1 !== 'NULL') {
                pdQ1 = pdTAQ1;
                pdQ1Label = 'Pd(TA = 25°C)';
            }

            // 判斷 Q2 使用哪種 Pd
            let pdQ2 = '-';
            let pdQ2Label = 'Pd(TC = 25°C)';
            if (pdTCQ2 && pdTCQ2 !== '-' && pdTCQ2 !== '' && pdTCQ2 !== 'NULL') {
                pdQ2 = pdTCQ2;
                pdQ2Label = 'Pd(TC = 25°C)';
            } else if (pdTAQ2 && pdTAQ2 !== '-' && pdTAQ2 !== '' && pdTAQ2 !== 'NULL') {
                pdQ2 = pdTAQ2;
                pdQ2Label = 'Pd(TA = 25°C)';
            }
			
            const qgQ2 = searchedPartRow.Qg_Typ_Q2 || '-';
            
            // 創建詳細資訊顯示
            let html = `
                <div class="row mb-3">
                    <div class="col-md-4"><strong>料號:</strong> ${searchedPartRow.Partnumber || '-'}</div>
                    <div class="col-md-4"><strong>製造商:</strong> ${searchedPartRow.Manufacturer || '-'}</div>
                    <div class="col-md-4"><strong>封裝:</strong> ${searchedPartRow.Package_Case || '-'}</div>
                </div>
                
                <div class="row mb-3">
                    <div class="col-md-4"><strong>晶體管極性:</strong> ${searchedPartRow.Transistor_Polarity || '-'}</div>
                    <div class="col-md-4"><strong>通道數:</strong> ${searchedPartRow.Number_of_Channels || '-'}</div>
                    <div class="col-md-4"><strong>技術:</strong> ${searchedPartRow.Technology || '-'}</div>
                </div>
                
                <div class="row mb-3">
                    <div class="col-md-12"><strong>ESD保護:</strong> ${searchedPartRow.ESD_Diodes || '-'}</div>
                </div>
            `;
            
            // 針對 Dual MOS，顯示兩個通道的資料
            const isSingleChannel = searchedPartRow.Number_of_Channels === '1';
            const isDualChannel = searchedPartRow.Number_of_Channels === '2';
            
            if (isDualChannel) {
                html += `
                    <div class="row mb-3">
                        <div class="col-md-12"><strong>主要電氣特性 (Q1/Q2):</strong></div>
                    </div>
                    
                    <div class="row mb-3">
                        <div class="col-md-6">
                            <div class="card">
                                <div class="card-header bg-primary text-white">
                                    Q1 特性
                                </div>
                                <div class="card-body">
                                    ${(() => {
                                        const hasIdTCQ1 = idTCQ1 && idTCQ1 !== '-' && idTCQ1 !== '' && idTCQ1 !== 'NULL';
                                        const hasIdTAQ1 = idTAQ1 && idTAQ1 !== '-' && idTAQ1 !== '' && idTAQ1 !== 'NULL';
                                       
                                        if (hasIdTCQ1 && hasIdTAQ1) {
                                            // 兩個都有
                                            return `
                                                <div class="row">
                                                    <div class="col-md-6"><strong>Vds:</strong> ${vdsQ1 !== '-' ? vdsQ1 + ' V' : ''}</div>
                                                </div>
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Id(TC = 25°C):</strong> ${idTCQ1} A</div>
                                                    <div class="col-md-6"><strong>Id(TA = 25°C):</strong> ${idTAQ1} A</div>
                                                </div>
                                            `;
                                        } else {
                                            // 只有一個
                                            return `
                                                <div class="row">
                                                    <div class="col-md-6"><strong>Vds:</strong> ${vdsQ1 !== '-' ? vdsQ1 + ' V' : ''}</div>
                                                    <div class="col-md-6"><strong>${idQ1Label}:</strong> ${idQ1 !== '-' ? idQ1 + ' A' : ''}</div>
                                                </div>
                                            `;
                                        }
                                    })()}
                                    <div class="row mt-2">
                                        <div class="col-md-6"><strong>Rds(on)_Max:</strong> ${rdsMaxQ1 !== '-' ? rdsMaxQ1 + ' Ω' : ''}</div>
                                        <div class="col-md-6"><strong>Vgs_Max:</strong> ${vgsMaxQ1 !== '-' ? vgsMaxQ1 + ' V' : ''}</div>
                                    </div>
                                    <div class="row mt-2">
                                        <div class="col-md-6"><strong>Qg_Typ:</strong> ${qgQ1 !== '-' ? qgQ1 + ' nC' : ''}</div>									
                                    </div>
									${(() => {
                                        const hasPdTCQ1 = pdTCQ1 && pdTCQ1 !== '-' && pdTCQ1 !== '' && pdTCQ1 !== 'NULL';
                                        const hasPdTAQ1 = pdTAQ1 && pdTAQ1 !== '-' && pdTAQ1 !== '' && pdTAQ1 !== 'NULL';

                                        if (hasPdTCQ1 && hasPdTAQ1) {
                                            return `
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Pd(TC = 25°C):</strong> ${pdTCQ1} W</div>
                                                    <div class="col-md-6"><strong>Pd(TA = 25°C):</strong> ${pdTAQ1} W</div>
                                                </div>
                                            `;
                                        } else if (hasPdTCQ1) {
                                            return `
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Pd(TC = 25°C):</strong> ${pdTCQ1} W</div>
                                                </div>
                                            `;
                                        } else if (hasPdTAQ1) {
                                            return `
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Pd(TA = 25°C):</strong> ${pdTAQ1} W</div>
                                                </div>
                                            `;
                                        }
                                        return '';
                                    })()}
                                </div>
                            </div>
                        </div>
                        <div class="col-md-6">
                            <div class="card">
                                <div class="card-header bg-success text-white">
                                    Q2 特性
                                </div>
                                <div class="card-body">
                                    ${(() => {
                                        const hasIdTCQ2 = idTCQ2 && idTCQ2 !== '-' && idTCQ2 !== '' && idTCQ2 !== 'NULL';
                                        const hasIdTAQ2 = idTAQ2 && idTAQ2 !== '-' && idTAQ2 !== '' && idTAQ2 !== 'NULL';
            
                                        if (hasIdTCQ2 && hasIdTAQ2) {
                                            // 兩個都有
                                            return `
                                                <div class="row">
                                                    <div class="col-md-6"><strong>Vds:</strong> ${vdsQ2 !== '-' ? vdsQ2 + ' V' : ''}</div>
                                                </div>
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Id(TC = 25°C):</strong> ${idTCQ2} A</div>
                                                    <div class="col-md-6"><strong>Id(TA = 25°C):</strong> ${idTAQ2} A</div>
                                                </div>
                                            `;
                                        } else {
                                            // 只有一個
                                            return `
                                                <div class="row">
                                                    <div class="col-md-6"><strong>Vds:</strong> ${vdsQ2 !== '-' ? vdsQ2 + ' V' : ''}</div>
                                                    <div class="col-md-6"><strong>${idQ2Label}:</strong> ${idQ2 !== '-' ? idQ2 + ' A' : ''}</div>
                                                </div>
                                            `;
                                        }
                                    })()}
                                    <div class="row mt-2">
                                        <div class="col-md-6"><strong>Rds(on)_Max:</strong> ${rdsMaxQ2 !== '-' ? rdsMaxQ2 + ' Ω' : ''}</div>
                                        <div class="col-md-6"><strong>Vgs_Max:</strong> ${vgsMaxQ2 !== '-' ? vgsMaxQ2 + ' V' : ''}</div>
                                    </div>
                                    <div class="row mt-2">
                                        <div class="col-md-6"><strong>Qg_Typ:</strong> ${qgQ2 !== '-' ? qgQ2 + ' nC' : ''}</div>
                                    </div>
									${(() => {
                                        const hasPdTCQ2 = pdTCQ2 && pdTCQ2 !== '-' && pdTCQ2 !== '' && pdTCQ2 !== 'NULL';
                                        const hasPdTAQ2 = pdTAQ2 && pdTAQ2 !== '-' && pdTAQ2 !== '' && pdTAQ2 !== 'NULL';

                                        if (hasPdTCQ2 && hasPdTAQ2) {
                                            return `
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Pd(TC = 25°C):</strong> ${pdTCQ2} W</div>
                                                    <div class="col-md-6"><strong>Pd(TA = 25°C):</strong> ${pdTAQ2} W</div>
                                                </div>
                                            `;
                                        } else if (hasPdTCQ2) {
                                            return `
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Pd(TC = 25°C):</strong> ${pdTCQ2} W</div>
                                                </div>
                                            `;
                                        } else if (hasPdTAQ2) {
                                            return `
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Pd(TA = 25°C):</strong> ${pdTAQ2} W</div>
                                                </div>
                                            `;
                                        }
                                        return '';
                                    })()}
                                </div>
                            </div>
                        </div>
                    </div>
                `;
            } else {
                // 單通道 MOS，只顯示 Q1 資料
                html += `
                    <div class="row mb-3">
                        <div class="col-md-12"><strong>主要電氣特性:</strong></div>
                    </div>
                `;
    
                // 判斷是否同時有 TC 和 TA 值
                const hasIdTCQ1 = idTCQ1 && idTCQ1 !== '-' && idTCQ1 !== '' && idTCQ1 !== 'NULL';
                const hasIdTAQ1 = idTAQ1 && idTAQ1 !== '-' && idTAQ1 !== '' && idTAQ1 !== 'NULL';
    
                if (hasIdTCQ1 && hasIdTAQ1) {
                    // 兩個都有，顯示兩個欄位
                    html += `
                        <div class="row mb-3">
                            <div class="col-md-3"><strong>Vds:</strong> ${vdsQ1 !== '-' ? vdsQ1 + ' V' : ''}</div>
                            <div class="col-md-3"><strong>Id(TC = 25°C):</strong> ${idTCQ1} A</div>
                            <div class="col-md-3"><strong>Id(TA = 25°C):</strong> ${idTAQ1} A</div>
                            <div class="col-md-3"><strong>Rds(on)_Max:</strong> ${rdsMaxQ1 !== '-' ? rdsMaxQ1 + ' Ω' : ''}</div>
                        </div>
						<div class="row mb-3">
                            <div class="col-md-3"><strong>Vgs_Max:</strong> ${vgsMaxQ1 !== '-' ? vgsMaxQ1 + ' V' : ''}</div>
                            <div class="col-md-3"><strong>Qg_Typ:</strong> ${qgQ1 !== '-' ? qgQ1 + ' nC' : ''}</div>
                        </div>
                    `;
					
			        // 判斷是否同時有 Pd TC 和 TA 值
                    const hasPdTCQ1 = pdTCQ1 && pdTCQ1 !== '-' && pdTCQ1 !== '' && pdTCQ1 !== 'NULL';
                    const hasPdTAQ1 = pdTAQ1 && pdTAQ1 !== '-' && pdTAQ1 !== '' && pdTAQ1 !== 'NULL';

                    if (hasPdTCQ1 && hasPdTAQ1) {
                        // 兩個都有，顯示兩個欄位
                        html += `
                            <div class="row mb-3">
                                <div class="col-md-3"><strong>Pd(TC = 25°C):</strong> ${pdTCQ1} W</div>
                                <div class="col-md-3"><strong>Pd(TA = 25°C):</strong> ${pdTAQ1} W</div>
                            </div>
                        `;
                    } else if (hasPdTCQ1) {
                        // 只有 TC
                        html += `
                            <div class="row mb-3">
                                <div class="col-md-4"><strong>Pd(TC = 25°C):</strong> ${pdTCQ1} W</div>
                            </div>
                        `;
                    } else if (hasPdTAQ1) {
                        // 只有 TA
                        html += `
                            <div class="row mb-3">
                                <div class="col-md-4"><strong>Pd(TA = 25°C):</strong> ${pdTAQ1} W</div>
                            </div>
                        `;
                    }
                } else {
                    // 只有一個 Id 值，保持原有顯示方式
                    html += `
                        <div class="row mb-3">
                            <div class="col-md-4"><strong>Vds:</strong> ${vdsQ1 !== '-' ? vdsQ1 + ' V' : ''}</div>
                            <div class="col-md-4"><strong>${idQ1Label}:</strong> ${idQ1 !== '-' ? idQ1 + ' A' : ''}</div>
                            <div class="col-md-4"><strong>Rds(on)_Max:</strong> ${rdsMaxQ1 !== '-' ? rdsMaxQ1 + ' Ω' : ''}</div>
                        </div>
						<div class="row mb-3">
                            <div class="col-md-4"><strong>Vgs_Max:</strong> ${vgsMaxQ1 !== '-' ? vgsMaxQ1 + ' V' : ''}</div>
                            <div class="col-md-4"><strong>Qg_Typ:</strong> ${qgQ1 !== '-' ? qgQ1 + ' nC' : ''}</div>
                        </div>
                    `;
					// 判斷是否同時有 Pd TC 和 TA 值
                    const hasPdTCQ1 = pdTCQ1 && pdTCQ1 !== '-' && pdTCQ1 !== '' && pdTCQ1 !== 'NULL';
                    const hasPdTAQ1 = pdTAQ1 && pdTAQ1 !== '-' && pdTAQ1 !== '' && pdTAQ1 !== 'NULL';

                    if (hasPdTCQ1 && hasPdTAQ1) {
                        // 兩個都有，顯示兩個欄位
                        html += `
                            <div class="row mb-3">
                                <div class="col-md-3"><strong>Pd(TC = 25°C):</strong> ${pdTCQ1} W</div>
                                <div class="col-md-3"><strong>Pd(TA = 25°C):</strong> ${pdTAQ1} W</div>
                            </div>
                        `;
                    } else if (hasPdTCQ1) {
                        // 只有 TC
                        html += `
                            <div class="row mb-3">
                                <div class="col-md-4"><strong>Pd(TC = 25°C):</strong> ${pdTCQ1} W</div>
                            </div>
                        `;
                    } else if (hasPdTAQ1) {
                        // 只有 TA
                        html += `
                            <div class="row mb-3">
                                <div class="col-md-4"><strong>Pd(TA = 25°C):</strong> ${pdTAQ1} W</div>
                            </div>
                        `;
                    }
                }
            }
            
            // 添加應用信息（如果有）
            if (searchedPartRow.Application) {
                html += `
                    <div class="row">
                        <div class="col-md-12"><strong>應用:</strong> ${searchedPartRow.Application}</div>
                    </div>
                `;
            }
            
            searchedPartInfo.innerHTML = html;
        }

        // 計算相似度並篩選替代料號
        let tableData = [...data.data]; // 複製原始數據以免修改
        
        if (searchedPartRow) {
            // 排除原始料號本身（相同料號且相同製造商），不顯示在替代品列表中
            tableData = tableData.filter(row => 
                !(row.Partnumber && row.Partnumber.toLowerCase() === inputPartNumber.toLowerCase() && 
                row.Manufacturer === searchedPartRow.Manufacturer)
            );
            
            // 計算每個替代料號的相似度分數
            tableData.forEach(row => {
                // 計算相似度得分 (0-100分)
                row._similarity = this.calculateSimilarity(searchedPartRow, row);
            });
			           
            // 按相似度高低排序，並過濾低於閾值的結果
            tableData = tableData
                .filter(row => row._similarity >= this.similarityThreshold)
                .sort((a, b) => {
                    // 先按製造商排序（字母順序）
                    const manufacturerCompare = a.Manufacturer.localeCompare(b.Manufacturer);
                    if (manufacturerCompare !== 0) {
                        return manufacturerCompare;
                    }
                    // 同一製造商內，按相似度從高到低排序
                    return b._similarity - a._similarity;
                });
            			
			// 新增：收集所有製造商
			this.availableManufacturers.clear(); // 先清空
            tableData.forEach(row => {
                if (row.Manufacturer) {
                    this.availableManufacturers.add(row.Manufacturer);
                }
            });
			
			// 新增：顯示製造商篩選器
            this.showManufacturerFilter();
			
			// 新增：儲存完整結果供篩選使用
            this.filteredResults = [...tableData];
			
			// 新增：應用製造商篩選
            tableData = this.filterByManufacturer(tableData);
        }

        // 創建表頭
        displayColumns.forEach(col => {
            const th = document.createElement('th');
            th.textContent = this.getColumnDisplayName(col);
            tableHeaders.appendChild(th);
        });
        
        // 如果有原始料號，添加相似度欄位
        if (searchedPartRow) {
            const thSimilarity = document.createElement('th');
            thSimilarity.textContent = '相似度';
            tableHeaders.appendChild(thSimilarity);
        }

        // 創建表格數據行
        tableData.forEach(row => {
            const tr = document.createElement('tr');
            
            displayColumns.forEach(col => {
                const td = document.createElement('td');
                let value = row[col];
                
                // 格式化數值並添加單位
                if (value !== null && value !== undefined && value !== '') {
                    if (typeof value === 'number' || (!isNaN(parseFloat(value)) && isFinite(value))) {
                        // 只保留數值，不加單位
                        value = parseFloat(value);
                    }
                } else {
                    value = '-';
                }
                
                td.textContent = value;
                
                // 如果有原始料號，標記參數差異
                if (searchedPartRow) {
                    // 處理 Q1 和 Q2 的參數比較
                    if (col.includes('_Q1') || col.includes('_Q2')) {
                        const searchedValue = searchedPartRow[col];
                        const compareValue = row[col];
        
                        if (searchedValue && compareValue && searchedValue !== '-' && compareValue !== '-' && 
                            searchedValue !== '' && compareValue !== '' && searchedValue !== 'NULL') {
                            const searchedNum = parseFloat(searchedValue);
                            const compareNum = parseFloat(compareValue);
            
                            if (!isNaN(searchedNum) && !isNaN(compareNum)) {
                                // 依參數類型決定比較方式
                                if (col === 'Vds_Q1' || col === 'Vds_Q2' || 
                                    col === 'Id_TC_25_Q1' || col === 'Id_TC_25_Q2' || 
                                    col === 'Id_TA_25_Q1' || col === 'Id_TA_25_Q2' ||
                                    col === 'Pd_TC_25_Q1' || col === 'Pd_TC_25_Q2' ||
                                    col === 'Pd_TA_25_Q1' || col === 'Pd_TA_25_Q2') {
                                    // 對於 Vds、Id 和 Pd，數值越大越好
                                    if (compareNum > searchedNum) {
                                        td.style.fontWeight = 'bold';
                                    }
                                } else if (col === 'Rds_On_Max_Q1' || col === 'Rds_On_Max_Q2' || 
                                           col === 'Qg_Typ_Q1' || col === 'Qg_Typ_Q2') {
                                    // 對於 Rds_On_Max 和 Qg_Typ，數值越小越好
                                    if (compareNum < searchedNum) {
                                        td.style.fontWeight = 'bold';
                                    }
                                } else if (col === 'Vgs_Max_Q1' || col === 'Vgs_Max_Q2') {
                                    // 對於 Vgs_Max，通常在相近範圍內即可，不特別標記
                                    // 如果需要，可以加入邏輯
                                }
                            }
                        }
                    }
    
                    // 處理 ESD_Diodes 欄位
                    if (col === 'ESD_Diodes') {
                        const searchedESD = searchedPartRow[col];
                        const compareESD = row[col];
        
                        if (searchedESD && compareESD) {
                            // 如果替代料有 ESD 保護而原料號沒有，使用粗體
                            if (compareESD === 'Yes' && searchedESD !== 'Yes') {
                                td.style.fontWeight = 'bold';
                            }
                        }
                    }
                }
                
                tr.appendChild(td);
            });
            
            // 添加相似度欄位
            if (searchedPartRow) {
                const tdSimilarity = document.createElement('td');
                const similarityValue = row._similarity;
    
                // 相似度欄位的樣式
                const similarityBadge = document.createElement('span');
    
                // 根據分數決定顯示文字和樣式
                if (similarityValue >= 90) {
                    similarityBadge.textContent = '高';
                    similarityBadge.classList.add('similarity-badge', 'similarity-high');
                } else if (similarityValue >= 75) {
                    similarityBadge.textContent = '中';
                    similarityBadge.classList.add('similarity-badge', 'similarity-medium');
                } else {
                    similarityBadge.textContent = '低';
                    similarityBadge.classList.add('similarity-badge', 'similarity-low');
                }
    
                tdSimilarity.appendChild(similarityBadge);
                tr.appendChild(tdSimilarity);
            }
            
            tableBody.appendChild(tr);
        });
        
        // 更新結果計數
        if (countElement) {
            countElement.textContent = tableData.length || 0;
        }
    }
    // === PART 2 結束 ===
	
	// === PART 3 開始 ===
    
    // 【新增函數】顯示多筆原始料號資訊
    displayMultipleOriginalParts(searchedPartRows) {
        const searchedPartCard = document.getElementById('searchedPartCard');
        const searchedPartInfo = document.getElementById('searchedPartInfo');
        
        if (!searchedPartCard || !searchedPartInfo) return;
        
        searchedPartCard.style.display = 'block';
        
        // 創建多筆料號的顯示
        let html = `
            <div class="alert alert-info mb-3">
                <strong>注意：</strong>找到 ${searchedPartRows.length} 筆相同料號的資料，請選擇一個規格作為查詢替代料的基準
            </div>
            <form id="selectPartForm">
        `;
        
        // 為每筆資料創建一個卡片
        searchedPartRows.forEach((part, index) => {
            const vdsQ1 = part.Vds_Q1 || '-';
            const vdsQ2 = part.Vds_Q2 || '-';
			// 智能判斷要顯示 TC 還是 TA
            const idTCQ1 = part.Id_TC_25_Q1;
            const idTAQ1 = part.Id_TA_25_Q1;
            const idTCQ2 = part.Id_TC_25_Q2;
            const idTAQ2 = part.Id_TA_25_Q2;
			
			// 判斷 Q1 使用哪種 Id
            let idQ1 = '-';
            let idQ1Label = 'Id(TC = 25°C)';
            if (idTCQ1 && idTCQ1 !== '-' && idTCQ1 !== '' && idTCQ1 !== 'NULL') {
                idQ1 = idTCQ1;
                idQ1Label = 'Id(TC = 25°C)';
            } else if (idTAQ1 && idTAQ1 !== '-' && idTAQ1 !== '' && idTAQ1 !== 'NULL') {
                idQ1 = idTAQ1;
                idQ1Label = 'Id(TA = 25°C)';
            }
    
            // 判斷 Q2 使用哪種 Id
            let idQ2 = '-';
            let idQ2Label = 'Id(TC = 25°C)';
            if (idTCQ2 && idTCQ2 !== '-' && idTCQ2 !== '' && idTCQ2 !== 'NULL') {
                idQ2 = idTCQ2;
                idQ2Label = 'Id(TC = 25°C)';
            } else if (idTAQ2 && idTAQ2 !== '-' && idTAQ2 !== '' && idTAQ2 !== 'NULL') {
                idQ2 = idTAQ2;
                idQ2Label = 'Id(TA = 25°C)';
            }
            const rdsMaxQ1 = part.Rds_On_Max_Q1 || '-';
            const rdsMaxQ2 = part.Rds_On_Max_Q2 || '-';
            const vgsMaxQ1 = part.Vgs_Max_Q1 || '-';
            const vgsMaxQ2 = part.Vgs_Max_Q2 || '-';
            const qgQ1 = part.Qg_Typ_Q1 || '-';
            const qgQ2 = part.Qg_Typ_Q2 || '-';
			
			// 新增 Pd 值
            const pdTCQ1 = part.Pd_TC_25_Q1;
            const pdTAQ1 = part.Pd_TA_25_Q1;
            const pdTCQ2 = part.Pd_TC_25_Q2;
            const pdTAQ2 = part.Pd_TA_25_Q2;

            // 判斷 Q1 使用哪種 Pd
            let pdQ1 = '-';
            let pdQ1Label = 'Pd(TC = 25°C)';
            if (pdTCQ1 && pdTCQ1 !== '-' && pdTCQ1 !== '' && pdTCQ1 !== 'NULL') {
                pdQ1 = pdTCQ1;
                pdQ1Label = 'Pd(TC = 25°C)';
            } else if (pdTAQ1 && pdTAQ1 !== '-' && pdTAQ1 !== '' && pdTAQ1 !== 'NULL') {
                pdQ1 = pdTAQ1;
                pdQ1Label = 'Pd(TA = 25°C)';
            }

            // 判斷 Q2 使用哪種 Pd
            let pdQ2 = '-';
            let pdQ2Label = 'Pd(TC = 25°C)';
            if (pdTCQ2 && pdTCQ2 !== '-' && pdTCQ2 !== '' && pdTCQ2 !== 'NULL') {
                pdQ2 = pdTCQ2;
                pdQ2Label = 'Pd(TC = 25°C)';
            } else if (pdTAQ2 && pdTAQ2 !== '-' && pdTAQ2 !== '' && pdTAQ2 !== 'NULL') {
                pdQ2 = pdTAQ2;
                pdQ2Label = 'Pd(TA = 25°C)';
            }
            
            html += `
                <div class="card mb-3">
                    <div class="card-header">
                        <label class="select-part-label">
                            <input type="radio" 
                                   name="selectedPart" 
                                   value="${index}" 
                                   class="select-part-radio"
                                   ${index === 0 ? 'checked' : ''}>
                            選擇此規格 - ${part.Manufacturer || '未知製造商'}
                        </label>
                    </div>
                    <div class="card-body">
                        <div class="row mb-3">
                            <div class="col-md-4"><strong>料號:</strong> ${part.Partnumber || '-'}</div>
                            <div class="col-md-4"><strong>製造商:</strong> ${part.Manufacturer || '-'}</div>
                            <div class="col-md-4"><strong>封裝:</strong> ${part.Package_Case || '-'}</div>
                        </div>
                        
                        <div class="row mb-3">
                            <div class="col-md-4"><strong>晶體管極性:</strong> ${part.Transistor_Polarity || '-'}</div>
                            <div class="col-md-4"><strong>通道數:</strong> ${part.Number_of_Channels || '-'}</div>
                            <div class="col-md-4"><strong>技術:</strong> ${part.Technology || '-'}</div>
                        </div>
                        
                        <div class="row mb-3">
                            <div class="col-md-12"><strong>ESD保護:</strong> ${part.ESD_Diodes || '-'}</div>
                        </div>
            `;
            
            // 根據通道數顯示不同的電氣特性
            const isDualChannel = part.Number_of_Channels === '2';
            
            if (isDualChannel) {
                html += `
                    <div class="row mb-3">
                        <div class="col-md-12"><strong>主要電氣特性 (Q1/Q2):</strong></div>
                    </div>
                    
                    <div class="row mb-3">
                        <div class="col-md-6">
                            <div class="card">
                                <div class="card-header bg-primary text-white">
                                    Q1 特性
                                </div>
                                <div class="card-body">
                                    ${(() => {
                                        // 重新檢查此料號的 TC 和 TA 值
                                        const hasIdTCQ1 = idTCQ1 && idTCQ1 !== '-' && idTCQ1 !== '' && idTCQ1 !== 'NULL';
                                        const hasIdTAQ1 = idTAQ1 && idTAQ1 !== '-' && idTAQ1 !== '' && idTAQ1 !== 'NULL';
        
                                        if (hasIdTCQ1 && hasIdTAQ1) {
                                            // 兩個都有
                                            return `
                                                <div class="row">
                                                    <div class="col-md-6"><strong>Vds:</strong> ${vdsQ1 !== '-' ? vdsQ1 + ' V' : ''}</div>
                                                </div>
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Id(TC = 25°C):</strong> ${idTCQ1} A</div>
                                                    <div class="col-md-6"><strong>Id(TA = 25°C):</strong> ${idTAQ1} A</div>
                                                </div>
                                            `;
                                        } else {
                                            // 只有一個
                                            return `
                                                <div class="row">
                                                    <div class="col-md-6"><strong>Vds:</strong> ${vdsQ1 !== '-' ? vdsQ1 + ' V' : ''}</div>
                                                    <div class="col-md-6"><strong>${idQ1Label}:</strong> ${idQ1 !== '-' ? idQ1 + ' A' : ''}</div>
                                                </div>
                                            `;
                                        }
                                    })()}
                                    <div class="row mt-2">
                                        <div class="col-md-6"><strong>Rds(on)_Max:</strong> ${rdsMaxQ1 !== '-' ? rdsMaxQ1 + ' Ω' : ''}</div>
                                        <div class="col-md-6"><strong>Vgs_Max:</strong> ${vgsMaxQ1 !== '-' ? vgsMaxQ1 + ' V' : ''}</div>
                                    </div>
                                    <div class="row mt-2">
                                        <div class="col-md-6"><strong>Qg_Typ:</strong> ${qgQ1 !== '-' ? qgQ1 + ' nC' : ''}</div>
                                    </div>
									${(() => {
                                        const hasPdTCQ1 = pdTCQ1 && pdTCQ1 !== '-' && pdTCQ1 !== '' && pdTCQ1 !== 'NULL';
                                        const hasPdTAQ1 = pdTAQ1 && pdTAQ1 !== '-' && pdTAQ1 !== '' && pdTAQ1 !== 'NULL';

                                        if (hasPdTCQ1 && hasPdTAQ1) {
                                            return `
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Pd(TC = 25°C):</strong> ${pdTCQ1} W</div>
                                                    <div class="col-md-6"><strong>Pd(TA = 25°C):</strong> ${pdTAQ1} W</div>
                                                </div>
                                            `;
                                        } else if (hasPdTCQ1) {
                                            return `
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Pd(TC = 25°C):</strong> ${pdTCQ1} W</div>
                                                </div>
                                            `;
                                        } else if (hasPdTAQ1) {
                                            return `
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Pd(TA = 25°C):</strong> ${pdTAQ1} W</div>
                                                </div>
                                            `;
                                        }
                                        return '';
                                    })()}
                                </div>
                            </div>
                        </div>
                        <div class="col-md-6">
                            <div class="card">
                                <div class="card-header bg-success text-white">
                                    Q2 特性
                                </div>
                                <div class="card-body">
                                    ${(() => {
                                        // 重新檢查此料號的 TC 和 TA 值
                                        const hasIdTCQ2 = idTCQ2 && idTCQ2 !== '-' && idTCQ2 !== '' && idTCQ2 !== 'NULL';
                                        const hasIdTAQ2 = idTAQ2 && idTAQ2 !== '-' && idTAQ2 !== '' && idTAQ2 !== 'NULL';
        
                                        if (hasIdTCQ2 && hasIdTAQ2) {
                                            // 兩個都有
                                            return `
                                                <div class="row">
                                                    <div class="col-md-6"><strong>Vds:</strong> ${vdsQ2 !== '-' ? vdsQ2 + ' V' : ''}</div>
                                                </div>
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Id(TC = 25°C):</strong> ${idTCQ2} A</div>
                                                    <div class="col-md-6"><strong>Id(TA = 25°C):</strong> ${idTAQ2} A</div>
                                                </div>
                                            `;
                                        } else {
                                            // 只有一個
                                            return `
                                                <div class="row">
                                                    <div class="col-md-6"><strong>Vds:</strong> ${vdsQ2 !== '-' ? vdsQ2 + ' V' : ''}</div>
                                                    <div class="col-md-6"><strong>${idQ2Label}:</strong> ${idQ2 !== '-' ? idQ2 + ' A' : ''}</div>
                                                </div>
                                            `;
                                        }
                                    })()}
                                    <div class="row mt-2">
                                        <div class="col-md-6"><strong>Rds(on)_Max:</strong> ${rdsMaxQ2 !== '-' ? rdsMaxQ2 + ' Ω' : ''}</div>
                                        <div class="col-md-6"><strong>Vgs_Max:</strong> ${vgsMaxQ2 !== '-' ? vgsMaxQ2 + ' V' : ''}</div>
                                    </div>
                                    <div class="row mt-2">
                                        <div class="col-md-6"><strong>Qg_Typ:</strong> ${qgQ2 !== '-' ? qgQ2 + ' nC' : ''}</div>
                                    </div>
									${(() => {
                                        const hasPdTCQ2 = pdTCQ2 && pdTCQ2 !== '-' && pdTCQ2 !== '' && pdTCQ2 !== 'NULL';
                                        const hasPdTAQ2 = pdTAQ2 && pdTAQ2 !== '-' && pdTAQ2 !== '' && pdTAQ2 !== 'NULL';

                                        if (hasPdTCQ2 && hasPdTAQ2) {
                                            return `
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Pd(TC = 25°C):</strong> ${pdTCQ2} W</div>
                                                    <div class="col-md-6"><strong>Pd(TA = 25°C):</strong> ${pdTAQ2} W</div>
                                                </div>
                                            `;
                                        } else if (hasPdTCQ2) {
                                            return `
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Pd(TC = 25°C):</strong> ${pdTCQ2} W</div>
                                                </div>
                                            `;
                                        } else if (hasPdTAQ2) {
                                            return `
                                                <div class="row mt-2">
                                                    <div class="col-md-6"><strong>Pd(TA = 25°C):</strong> ${pdTAQ2} W</div>
                                                </div>
                                            `;
                                        }
                                        return '';
                                    })()}
                                </div>
                            </div>
                        </div>
                    </div>
                `;
            } else {
                // 單通道 MOS，只顯示 Q1 資料
                html += `
                    <div class="row mb-3">
                        <div class="col-md-12"><strong>主要電氣特性:</strong></div>
                    </div>
                `;
    
                // 判斷是否同時有 TC 和 TA 值
                const hasIdTCQ1 = idTCQ1 && idTCQ1 !== '-' && idTCQ1 !== '' && idTCQ1 !== 'NULL';
                const hasIdTAQ1 = idTAQ1 && idTAQ1 !== '-' && idTAQ1 !== '' && idTAQ1 !== 'NULL';
    
                if (hasIdTCQ1 && hasIdTAQ1) {
                    // 兩個都有，顯示兩個欄位
                    html += `
                        <div class="row mb-3">
                            <div class="col-md-3"><strong>Vds:</strong> ${vdsQ1 !== '-' ? vdsQ1 + ' V' : ''}</div>
                            <div class="col-md-3"><strong>Id(TC = 25°C):</strong> ${idTCQ1} A</div>
                            <div class="col-md-3"><strong>Id(TA = 25°C):</strong> ${idTAQ1} A</div>
                            <div class="col-md-3"><strong>Rds(on)_Max:</strong> ${rdsMaxQ1 !== '-' ? rdsMaxQ1 + ' Ω' : ''}</div>
                        </div>
                    `;
                } else {
                    // 只有一個 Id 值，保持原有顯示方式
                    html += `
                        <div class="row mb-3">
                            <div class="col-md-4"><strong>Vds:</strong> ${vdsQ1 !== '-' ? vdsQ1 + ' V' : ''}</div>
                            <div class="col-md-4"><strong>${idQ1Label}:</strong> ${idQ1 !== '-' ? idQ1 + ' A' : ''}</div>
                            <div class="col-md-4"><strong>Rds(on)_Max:</strong> ${rdsMaxQ1 !== '-' ? rdsMaxQ1 + ' Ω' : ''}</div>
                        </div>
                    `;
                }
    
                html += `
                    <div class="row mb-3">
                        <div class="col-md-4"><strong>Vgs_Max:</strong> ${vgsMaxQ1 !== '-' ? vgsMaxQ1 + ' V' : ''}</div>
                        <div class="col-md-4"><strong>Qg_Typ:</strong> ${qgQ1 !== '-' ? qgQ1 + ' nC' : ''}</div>
                    </div>
                `;
				
				// Pd 顯示邏輯
                const hasPdTCQ1_multi = pdTCQ1 && pdTCQ1 !== '-' && pdTCQ1 !== '' && pdTCQ1 !== 'NULL';
                const hasPdTAQ1_multi = pdTAQ1 && pdTAQ1 !== '-' && pdTAQ1 !== '' && pdTAQ1 !== 'NULL';

                if (hasPdTCQ1_multi && hasPdTAQ1_multi) {
                    html += `
                        <div class="row mb-3">
                            <div class="col-md-3"><strong>Pd(TC = 25°C):</strong> ${pdTCQ1} W</div>
                            <div class="col-md-3"><strong>Pd(TA = 25°C):</strong> ${pdTAQ1} W</div>
                        </div>
                    `;
                } else if (hasPdTCQ1_multi) {
                    html += `
                        <div class="row mb-3">
                            <div class="col-md-4"><strong>Pd(TC = 25°C):</strong> ${pdTCQ1} W</div>
                        </div>
                    `;
                } else if (hasPdTAQ1_multi) {
                    html += `
                        <div class="row mb-3">
                            <div class="col-md-4"><strong>Pd(TA = 25°C):</strong> ${pdTAQ1} W</div>
                        </div>
                    `;
                }
            }
            
            // 添加應用信息（如果有）
            if (part.Application) {
                html += `
                    <div class="row">
                        <div class="col-md-12"><strong>應用:</strong> ${part.Application}</div>
                    </div>
                `;
            }
            
            html += `
                    </div>
                </div>
            `;
        });
        
		// 添加查詢替代料按鈕
        html += `
            </form>
            <div class="text-center">
                <button type="button" class="btn find-alternatives-btn" id="findAlternativesBtn">
                    <i class="fas fa-search"></i> 查詢替代料
                </button>
            </div>
        `;
		
		
        searchedPartInfo.innerHTML = html;
		
		// 儲存多筆原始料號資料供後續使用
        this.multipleOriginalParts = searchedPartRows;
		console.log('儲存的多筆料號資料：', this.multipleOriginalParts);  // 除錯用
		
		// 綁定查詢替代料按鈕事件
        const findAlternativesBtn = document.getElementById('findAlternativesBtn');
        if (findAlternativesBtn) {
            findAlternativesBtn.addEventListener('click', () => {
                this.findAlternativesForSelectedPart();
            });
        }
		
    }
	
	// 新增：根據選擇的規格查詢替代料
    async findAlternativesForSelectedPart() {
        const selectedRadio = document.querySelector('input[name="selectedPart"]:checked');
        if (!selectedRadio || !this.multipleOriginalParts) {
            this.showError('請選擇一個規格');
            return;
        }
    
        const selectedIndex = parseInt(selectedRadio.value);
        const selectedPart = this.multipleOriginalParts[selectedIndex];
    
        if (!selectedPart) {
            this.showError('無法找到選擇的規格');
            return;
        }
    
        try {
            // 顯示載入中
            this.showLoading(true);
        
            // 構建搜索過濾條件，使用選擇的特定規格
            const filters = {
                manufacturer_keyword: selectedPart.Partnumber,
                selected_manufacturer: selectedPart.Manufacturer,
                selected_index: selectedIndex
            };
        
		    // 添加除錯日誌
            console.log('發送查詢請求，參數：', filters);
			
            // 發送搜索請求
            const response = await fetch(`${this.apiUrl}/search`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(filters)
            });
        
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
        
            const data = await response.json();
			console.log('收到回應：', data);  // 添加除錯日誌
        
            // 儲存結果
            this.lastResults = data;
        
            // 顯示單一原始料號和替代料結果
            this.displaySinglePartWithAlternatives(selectedPart, data);
        
            this.showLoading(false);
        
        } catch (error) {
            console.error('查詢替代料時出錯:', error);
            this.showError('查詢替代料失敗，請稍後再試');
            this.showLoading(false);
        }
    }

    // 新增：顯示選擇的原始料號和替代料
    displaySinglePartWithAlternatives(selectedPart, data) {
        // 清空現有的多筆料號顯示
        const searchedPartCard = document.getElementById('searchedPartCard');
        const searchedPartInfo = document.getElementById('searchedPartInfo');
    
        if (!searchedPartCard || !searchedPartInfo) return;
    
        // 確保表格容器是可見的
        const tableContainer = document.querySelector('.table-responsive');
        if (tableContainer) {
            tableContainer.style.display = 'block';
        }

        // 後端現在只返回替代品，所以需要將原始料號加到資料開頭
        const displayData = {
            ...data,
            data: [selectedPart, ...(data.data || [])],  // 原始料號 + 替代品
            searched_part: selectedPart.Partnumber
        };
    
	    // 使用原有的 displayResults 函數顯示結果
        this.displayResults(displayData);
    }
    
    // 獲取欄位的顯示名稱
    getColumnDisplayName(col) {
        const displayNames = {
            'Manufacturer': '製造商',
            'Partnumber': '料號',
            'Package_Case': '封裝',
            'Technology': '技術',
            'Transistor_Polarity': '極性',
            'Number_of_Channels': '通道數',
            'ESD_Diodes': 'ESD保護',
            // 單通道 / Q1 欄位
            'Vds_Q1': 'Vds (V)',
            'Id_TC_25_Q1': 'Id(TC = 25°C) Q1(A)',
			'Id_TA_25_Q1': 'Id(TA = 25°C) Q1(A)',  // 新增
            'Rds_On_Max_Q1': 'Rds(on)_Max Q1(Ω)',
            'Vgs_Max_Q1': 'Vgs_Max Q1(V)',
            'Qg_Typ_Q1': 'Qg_Typ Q1(nC)',
			// 在 'Qg_Typ_Q1': 'Qg_Typ Q1(nC)', 這行之後新增：
            'Pd_TC_25_Q1': 'Pd(TC = 25°C) Q1(W)',
            'Pd_TA_25_Q1': 'Pd(TA = 25°C) Q1(W)',
            // Dual MOS Q2 欄位
            'Vds_Q2': 'Vds Q2 (V)',
            'Id_TC_25_Q2': 'Id(TC = 25°C) Q2(A)',
			'Id_TA_25_Q2': 'Id(TA = 25°C) Q2(A)',  // 新增
            'Rds_On_Max_Q2': 'Rds_Max Q2 (Ω)',
            'Vgs_Max_Q2': 'Vgs_Max Q2 (V)',
            'Qg_Typ_Q2': 'Qg Q2 (nC)',
			// 在 'Qg_Typ_Q2': 'Qg Q2 (nC)' 這行之後新增：
            'Pd_TC_25_Q2': 'Pd(TC = 25°C) Q2(W)',
            'Pd_TA_25_Q2': 'Pd(TA = 25°C) Q2(W)'
        };
        return displayNames[col] || col;
    }
	
	// 新增：顯示製造商篩選器
    showManufacturerFilter() {
        const filterDiv = document.getElementById('manufacturerFilter');
        const checkboxContainer = document.getElementById('manufacturerCheckboxes');
    
        if (!filterDiv || !checkboxContainer || this.availableManufacturers.size === 0) return;
    
        // 清空現有選項
        checkboxContainer.innerHTML = '';
    
        // 將製造商排序後顯示
        const sortedManufacturers = Array.from(this.availableManufacturers).sort();
    
        sortedManufacturers.forEach(manufacturer => {
            const checkboxDiv = document.createElement('div');
            checkboxDiv.className = 'form-check';
        
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.className = 'form-check-input';
            checkbox.id = `mfr_${manufacturer}`;
            checkbox.value = manufacturer;
            checkbox.checked = this.selectedManufacturers.has(manufacturer);
        
            const label = document.createElement('label');
            label.className = 'form-check-label';
            label.htmlFor = `mfr_${manufacturer}`;
            label.textContent = manufacturer;
        
            checkboxDiv.appendChild(checkbox);
            checkboxDiv.appendChild(label);
            checkboxContainer.appendChild(checkboxDiv);
        });
    
        // 顯示篩選器
        filterDiv.style.display = 'block';
    }

    // 新增：根據製造商篩選結果
    filterByManufacturer(data) {
        if (!data || this.selectedManufacturers.size === 0) {
            return data;
        }
    
        // 按製造商分組
        const groupedByManufacturer = {};
        data.forEach(row => {
            if (this.selectedManufacturers.has(row.Manufacturer)) {
                if (!groupedByManufacturer[row.Manufacturer]) {
                    groupedByManufacturer[row.Manufacturer] = [];
                }
                groupedByManufacturer[row.Manufacturer].push(row);
            }
        });
    
        // 每個製造商最多取50筆
        const result = [];
        Object.keys(groupedByManufacturer).sort().forEach(manufacturer => {
            const items = groupedByManufacturer[manufacturer].slice(0, 50);
            result.push(...items);
        });
    
        return result;
    }

    // 新增：套用製造商篩選
    applyManufacturerFilter() {
        // 更新選中的製造商
        this.selectedManufacturers.clear();
    
        const checkboxes = document.querySelectorAll('#manufacturerCheckboxes input[type="checkbox"]:checked');
        checkboxes.forEach(checkbox => {
            this.selectedManufacturers.add(checkbox.value);
        });
    
        // 重新顯示結果
        // 重新顯示結果
        if (this.lastResults) {
			// 保存原始的 searched_part 資訊
            const originalSearchedPart = this.lastResults.searched_part;
            const originalPartData = this.lastResults.original_part;
			
			// 創建一個新的結果物件，保留原始查詢資訊
            const modifiedResults = {
                ...this.lastResults,
                searched_part: originalSearchedPart,
                original_part: originalPartData
            };
			
            // 使用修改後的結果重新顯示
            this.displayResults(modifiedResults);
        }
    }

    // 新增：除錯用的封裝標準化測試函數
    testPackageNormalization() {
        const testCases = [
            'SOT-227B (IXFN)',
            'TO-236AB (SOT23)',
            'PowerDI5060-8',
            'PowerPAK SO-8',
            'LFPAK56; Power-SO8',
            'PG-TDSON-8',
            'D2PAK (TO-263)',
            'TO-247AC',
            'WDFN8 3.3x3.3',
            'DFN2020MD-6 (SOT1220)',
            'H-PSOF8L'
        ];

        console.log('=== 封裝標準化測試 ===');
        testCases.forEach(testCase => {
            const normalized = this.normalizePackageName(testCase);
            console.log(`${testCase} -> ${normalized}`);
        });
    }
}

// 在頁面加載時初始化應用
document.addEventListener('DOMContentLoaded', () => {
    window.mosfetApp = new MOSFETApp();  // 將實例暴露給全域
});
class MOSFETApp {
    constructor() {
        this.apiUrl = '/api';
        this.numericFilters = {};
        this.columnCheckboxes = {};
        this.columns = [];
		this.currentPage = 1;  // 新增：當前頁碼
        this.itemsPerPage = 20;  // 新增：每頁顯示數量
        this.totalItems = 0;  // 新增：總數據量
        this.currentData = [];  // 新增：當前數據
        this.initializeApp();
    }

    async initializeApp() {
        try {
            // Initialize UI components
            this.initializeNumericFilters();
            this.initializeColumnCheckboxes();
            this.attachEventListeners();
            
            // Load filter options from API
            await this.loadFilterOptions();
            
            // Perform initial search
            // await this.searchDatabase();
			this.showInitialMessage();  // 確保這行存在
        } catch (error) {
            console.error('Error initializing app:', error);
            this.showError('Failed to initialize application');
        }
    }

    // Utility method to show error messages
    showError(message) {
        const errorDiv = document.getElementById('errorMessage');
        errorDiv.textContent = message;
        errorDiv.classList.remove('d-none');
        
        // Hide error after 5 seconds
        setTimeout(() => {
            errorDiv.classList.add('d-none');
        }, 5000);
    }

    // Utility method to show loading indicator
    showLoading(show = true) {
        const loadingDiv = document.getElementById('loadingIndicator');
        if (show) {
            loadingDiv.classList.remove('d-none');
        } else {
            loadingDiv.classList.add('d-none');
        }
    }
	
	// 顯示初始訊息
    showInitialMessage() {
        const tableBody = document.getElementById('tableBody');
        const tableHeaders = document.getElementById('tableHeaders');
    
        if (tableBody && tableHeaders) {
            // 清空表頭和內容
            tableHeaders.innerHTML = '';
            tableBody.innerHTML = '';
        
            // 顯示提示訊息
            const tr = document.createElement('tr');
            const td = document.createElement('td');
            td.colSpan = 100; // 設定跨越所有欄位
            td.className = 'text-center py-5';
            td.innerHTML = `
                <div class="text-muted">
                    <i class="fas fa-search fa-3x mb-3"></i>
                    <h5>請設定過濾條件</h5>
                    <p>設定您需要的過濾條件後，點擊「Search」按鈕開始搜尋</p>
					<p>(注意:等搜尋結果產生後,需要時再去調整Display Columns)</p>
                </div>
            `;
            tr.appendChild(td);
            tableBody.appendChild(tr);
        }
    
        // 更新結果計數為 0
        const countElement = document.getElementById('resultsCount');
        if (countElement) {
            countElement.textContent = '0';
        }
		
		// 移除分頁控制
        const paginationControls = document.getElementById('paginationControls');
        if (paginationControls) {
            paginationControls.remove();
        }
    }
	// Initialize Numeric Filters - 只保留新DB欄位
    initializeNumericFilters() {
        // Q1 voltage parameters
        const voltageFiltersQ1 = [
            { name: 'Vds_Q1', label: 'Q1 Drain-Source Voltage (V)' },
            { name: 'Vgs_Min_Q1', label: 'Q1 Gate-Source Min Voltage (V)' },
            { name: 'Vgs_Max_Q1', label: 'Q1 Gate-Source Max Voltage (V)' },
            { name: 'Vgs_th_Min_Q1', label: 'Q1 Gate Threshold Min Voltage (V)' },
            { name: 'Vgs_th_Typ_Q1', label: 'Q1 Gate Threshold Typ Voltage (V)' },
            { name: 'Vgs_th_Max_Q1', label: 'Q1 Gate Threshold Max Voltage (V)' }
        ];

        // Q2 voltage parameters
        const voltageFiltersQ2 = [
            { name: 'Vds_Q2', label: 'Q2 Drain-Source Voltage (V)' },
            { name: 'Vgs_Min_Q2', label: 'Q2 Gate-Source Min Voltage (V)' },
            { name: 'Vgs_Max_Q2', label: 'Q2 Gate-Source Max Voltage (V)' },
            { name: 'Vgs_th_Min_Q2', label: 'Q2 Gate Threshold Min Voltage (V)' },
            { name: 'Vgs_th_Typ_Q2', label: 'Q2 Gate Threshold Typ Voltage (V)' },
            { name: 'Vgs_th_Max_Q2', label: 'Q2 Gate Threshold Max Voltage (V)' }
        ];

        // Q1 current parameters
        const currentFiltersQ1 = [
            { name: 'Id_TC_25_Q1', label: 'Q1 Drain Current at TC=25°C (A)' },
            { name: 'Id_TC_100_Q1', label: 'Q1 Drain Current at TC=100°C (A)' },
            { name: 'Id_TA_25_Q1', label: 'Q1 Drain Current at TA=25°C (A)' },
            { name: 'Id_TA_100_Q1', label: 'Q1 Drain Current at TA=100°C (A)' }
        ];

        // Q2 current parameters
        const currentFiltersQ2 = [
            { name: 'Id_TC_25_Q2', label: 'Q2 Drain Current at TC=25°C (A)' },
            { name: 'Id_TC_100_Q2', label: 'Q2 Drain Current at TC=100°C (A)' },
            { name: 'Id_TA_25_Q2', label: 'Q2 Drain Current at TA=25°C (A)' },
            { name: 'Id_TA_100_Q2', label: 'Q2 Drain Current at TA=100°C (A)' }
        ];

        // Q1 resistance parameters
        const resistanceFiltersQ1 = [
            { name: 'Rds_On_Typ_Q1', label: 'Q1 Drain-Source On Resistance Typ (mΩ)' },
            { name: 'Rds_On_Max_Q1', label: 'Q1 Drain-Source On Resistance Max (mΩ)' }
        ];

        // Q2 resistance parameters
        const resistanceFiltersQ2 = [
            { name: 'Rds_On_Typ_Q2', label: 'Q2 Drain-Source On Resistance Typ (mΩ)' },
            { name: 'Rds_On_Max_Q2', label: 'Q2 Drain-Source On Resistance Max (mΩ)' }
        ];

        // Q1 charge parameters
        const chargeFiltersQ1 = [
            { name: 'Qg_Typ_Q1', label: 'Q1 Gate Charge Typical (nC)' },
            { name: 'Qg_Max_Q1', label: 'Q1 Gate Charge Maximum (nC)' }
        ];

        // Q2 charge parameters
        const chargeFiltersQ2 = [
            { name: 'Qg_Typ_Q2', label: 'Q2 Gate Charge Typical (nC)' },
            { name: 'Qg_Max_Q2', label: 'Q2 Gate Charge Maximum (nC)' }
        ];

        // Timing parameters
        const timingFiltersQ1 = [
            { name: 'Turn_On_Delay_Time_Q1', label: 'Q1 Turn On Delay Time (ns)' },
            { name: 'Turn_On_Rise_Time_Q1', label: 'Q1 Turn On Rise Time (ns)' },
            { name: 'Turn_Off_Delay_Time_Q1', label: 'Q1 Turn Off Delay Time (ns)' },
            { name: 'Turn_Off_Fall_Time_Q1', label: 'Q1 Turn Off Fall Time (ns)' }
        ];

        const timingFiltersQ2 = [
            { name: 'Turn_On_Delay_Time_Q2', label: 'Q2 Turn On Delay Time (ns)' },
            { name: 'Turn_On_Rise_Time_Q2', label: 'Q2 Turn On Rise Time (ns)' },
            { name: 'Turn_Off_Delay_Time_Q2', label: 'Q2 Turn Off Delay Time (ns)' },
            { name: 'Turn_Off_Fall_Time_Q2', label: 'Q2 Turn Off Fall Time (ns)' }
        ];

        // Temperature and power parameters
        const temperatureFilters = [
            { name: 'Min_Operating_Temp', label: 'Min Operating Temperature (°C)' },
            { name: 'Max_Operating_Temp', label: 'Max Operating Temperature (°C)' },
            { name: 'Pd_TC_25_Q1', label: 'Q1 Power Dissipation TC=25°C (W)' },
            { name: 'Pd_TA_25_Q1', label: 'Q1 Power Dissipation TA=25°C (W)' },
            { name: 'Pd_TC_25_Q2', label: 'Q2 Power Dissipation TC=25°C (W)' },
            { name: 'Pd_TA_25_Q2', label: 'Q2 Power Dissipation TA=25°C (W)' }
        ];

        this.createNumericFilterGroup('voltageFiltersQ1', voltageFiltersQ1);
        this.createNumericFilterGroup('voltageFiltersQ2', voltageFiltersQ2);
        this.createNumericFilterGroup('currentFiltersQ1', currentFiltersQ1);
        this.createNumericFilterGroup('currentFiltersQ2', currentFiltersQ2);
        this.createNumericFilterGroup('resistanceFiltersQ1', resistanceFiltersQ1);
        this.createNumericFilterGroup('resistanceFiltersQ2', resistanceFiltersQ2);
        this.createNumericFilterGroup('chargeFiltersQ1', chargeFiltersQ1);
        this.createNumericFilterGroup('chargeFiltersQ2', chargeFiltersQ2);
        this.createNumericFilterGroup('timingFiltersQ1', timingFiltersQ1);
        this.createNumericFilterGroup('timingFiltersQ2', timingFiltersQ2);
        this.createNumericFilterGroup('temperatureFilters', temperatureFilters);
    }

    createNumericFilterGroup(containerId, filters) {
        const container = document.getElementById(containerId);
        if (!container) return;
        
        filters.forEach(filter => {
            const row = document.createElement('div');
            row.className = 'numeric-filter-row';

            // Label
            const label = document.createElement('label');
            label.textContent = `${filter.label}:`;
            label.className = 'form-label';

            // Operator select
            const operatorSelect = document.createElement('select');
            operatorSelect.className = 'form-select form-select-sm';
            operatorSelect.id = `${filter.name}_operator`;
            
            const operators = ['None', '==', '>', '<', '>=', '<='];
            operators.forEach(op => {
                const option = document.createElement('option');
                option.value = op;
                option.textContent = op;
                operatorSelect.appendChild(option);
            });

            // Value input
            const valueInput = document.createElement('input');
            valueInput.type = 'number';
            valueInput.step = 'any';
            valueInput.className = 'form-control form-control-sm';
            valueInput.id = `${filter.name}_value`;
            valueInput.placeholder = 'Value';
            valueInput.disabled = true;

            // Enable/disable value input based on operator selection
            operatorSelect.addEventListener('change', () => {
                valueInput.disabled = operatorSelect.value === 'None';
                if (operatorSelect.value === 'None') {
                    valueInput.value = '';
                }
            });

            row.appendChild(label);
            row.appendChild(operatorSelect);
            row.appendChild(valueInput);
            container.appendChild(row);

            // Store references
            this.numericFilters[filter.name] = {
                operator: operatorSelect,
                value: valueInput
            };
        });
    }
	
	// Initialize Column Checkboxes - 只保留新DB欄位
    initializeColumnCheckboxes() {
        this.columns = [
            'Manufacturer', 'Partnumber', 'file_name', 'Product_Category', 'Technology', 
            'Mounting_Style', 'Package_Case', 'Transistor_Polarity', 'Number_of_Channels', 
            'ESD_Diodes',
            // Q1 parameters
            'Vds_Q1', 'Id_TC_25_Q1', 'Id_TC_100_Q1', 'Id_TA_25_Q1', 'Id_TA_100_Q1',
            'Rds_On_Typ_Q1', 'Rds_On_Max_Q1', 'Vgs_Min_Q1', 'Vgs_Max_Q1',
            'Vgs_th_Min_Q1', 'Vgs_th_Typ_Q1', 'Vgs_th_Max_Q1',
            'Qg_Typ_Q1', 'Qg_Max_Q1',
            'Turn_On_Delay_Time_Q1', 'Turn_On_Rise_Time_Q1', 
            'Turn_Off_Delay_Time_Q1', 'Turn_Off_Fall_Time_Q1',
            'Pd_TC_25_Q1', 'Pd_TA_25_Q1',
            // Q2 parameters
            'Vds_Q2', 'Id_TC_25_Q2', 'Id_TC_100_Q2', 'Id_TA_25_Q2', 'Id_TA_100_Q2',
            'Rds_On_Typ_Q2', 'Rds_On_Max_Q2', 'Vgs_Min_Q2', 'Vgs_Max_Q2',
            'Vgs_th_Min_Q2', 'Vgs_th_Typ_Q2', 'Vgs_th_Max_Q2',
            'Qg_Typ_Q2', 'Qg_Max_Q2',
            'Turn_On_Delay_Time_Q2', 'Turn_On_Rise_Time_Q2',
            'Turn_Off_Delay_Time_Q2', 'Turn_Off_Fall_Time_Q2',
            'Pd_TC_25_Q2', 'Pd_TA_25_Q2',
            // Temperature and other parameters
            'Min_Operating_Temp', 'Max_Operating_Temp',
            'Qualification', 'Application'
        ];

        const container = document.getElementById('columnCheckboxes');
        
        this.columns.forEach(col => {
            const div = document.createElement('div');
            div.className = 'form-check';
            
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.className = 'form-check-input';
            checkbox.id = `col_${col}`;
            // 定義預設要勾選的欄位
            const defaultCheckedColumns = [
                'Manufacturer',
                'Partnumber',
                'Package_Case',
                'Transistor_Polarity',
                'ESD_Diodes',
                'Vds_Q1',
                'Id_TC_25_Q1',
                'Id_TA_25_Q1',
                'Rds_On_Typ_Q1',
                'Rds_On_Max_Q1',
                'Vgs_th_Min_Q1',
                'Pd_TC_25_Q1',
                'Pd_TA_25_Q1',
                'Min_Operating_Temp',
                'Max_Operating_Temp'
            ];
            
            // 只有在預設清單中的欄位才勾選
            checkbox.checked = defaultCheckedColumns.includes(col);
            checkbox.addEventListener('change', () => this.searchDatabase());
            
            const label = document.createElement('label');
            label.className = 'form-check-label';
            label.htmlFor = checkbox.id;
            label.textContent = this.getColumnDisplayName(col);
            
            div.appendChild(checkbox);
            div.appendChild(label);
            container.appendChild(div);
            
            this.columnCheckboxes[col] = checkbox;
        });
    }

    getColumnDisplayName(col) {
        const displayNames = {
            'file_name': 'File Name',
            'Product_Category': 'Product Category',
            'Mounting_Style': 'Mounting Style',
            'Package_Case': 'Package/Case',
            'Transistor_Polarity': 'Transistor Polarity',
            'Number_of_Channels': 'Number of Channels',
            'ESD_Diodes': 'ESD Diodes',
            // Q1 parameters
            'Vds_Q1': 'Q1 Vds (V)',
            'Id_TC_25_Q1': 'Q1 Id_TC_25 (A)',
            'Id_TC_100_Q1': 'Q1 Id_TC_100 (A)',
            'Id_TA_25_Q1': 'Q1 Id_TA_25 (A)',
            'Id_TA_100_Q1': 'Q1 Id_TA_100 (A)',
            'Rds_On_Typ_Q1': 'Q1 Rds_On_Typ (mΩ)',
            'Rds_On_Max_Q1': 'Q1 Rds_On_Max (mΩ)',
            'Vgs_Min_Q1': 'Q1 Vgs_Min (V)',
            'Vgs_Max_Q1': 'Q1 Vgs_Max (V)',
            'Vgs_th_Min_Q1': 'Q1 Vgs_th_Min (V)',
            'Vgs_th_Typ_Q1': 'Q1 Vgs_th_Typ (V)',
            'Vgs_th_Max_Q1': 'Q1 Vgs_th_Max (V)',
            'Qg_Typ_Q1': 'Q1 Qg_Typ (nC)',
            'Qg_Max_Q1': 'Q1 Qg_Max (nC)',
            'Turn_On_Delay_Time_Q1': 'Q1 Turn On Delay (ns)',
            'Turn_On_Rise_Time_Q1': 'Q1 Turn On Rise (ns)',
            'Turn_Off_Delay_Time_Q1': 'Q1 Turn Off Delay (ns)',
            'Turn_Off_Fall_Time_Q1': 'Q1 Turn Off Fall (ns)',
            'Pd_TC_25_Q1': 'Q1 Pd_TC_25 (W)',
            'Pd_TA_25_Q1': 'Q1 Pd_TA_25 (W)',
            // Q2 parameters
            'Vds_Q2': 'Q2 Vds (V)',
            'Id_TC_25_Q2': 'Q2 Id_TC_25 (A)',
            'Id_TC_100_Q2': 'Q2 Id_TC_100 (A)',
            'Id_TA_25_Q2': 'Q2 Id_TA_25 (A)',
            'Id_TA_100_Q2': 'Q2 Id_TA_100 (A)',
            'Rds_On_Typ_Q2': 'Q2 Rds_On_Typ (mΩ)',
            'Rds_On_Max_Q2': 'Q2 Rds_On_Max (mΩ)',
            'Vgs_Min_Q2': 'Q2 Vgs_Min (V)',
            'Vgs_Max_Q2': 'Q2 Vgs_Max (V)',
            'Vgs_th_Min_Q2': 'Q2 Vgs_th_Min (V)',
            'Vgs_th_Typ_Q2': 'Q2 Vgs_th_Typ (V)',
            'Vgs_th_Max_Q2': 'Q2 Vgs_th_Max (V)',
            'Qg_Typ_Q2': 'Q2 Qg_Typ (nC)',
            'Qg_Max_Q2': 'Q2 Qg_Max (nC)',
            'Turn_On_Delay_Time_Q2': 'Q2 Turn On Delay (ns)',
            'Turn_On_Rise_Time_Q2': 'Q2 Turn On Rise (ns)',
            'Turn_Off_Delay_Time_Q2': 'Q2 Turn Off Delay (ns)',
            'Turn_Off_Fall_Time_Q2': 'Q2 Turn Off Fall (ns)',
            'Pd_TC_25_Q2': 'Q2 Pd_TC_25 (W)',
            'Pd_TA_25_Q2': 'Q2 Pd_TA_25 (W)',
            // Temperature parameters
            'Min_Operating_Temp': 'Min Operating Temp (°C)',
            'Max_Operating_Temp': 'Max Operating Temp (°C)'
        };
        return displayNames[col] || col;
    }
	
	// Attach Event Listeners
    attachEventListeners() {
        // Search button
        document.getElementById('searchBtn').addEventListener('click', () => {
            this.searchDatabase();
        });

        // Reset button
        document.getElementById('resetBtn').addEventListener('click', () => {
            this.resetFilters();
        });

        // Add Enter key handler for keyword inputs
        const keywordInputs = [
		    'partnumberKeyword',  // 新增這行
            'manufacturerKeyword', 'packageKeyword', 'techKeyword',
            'polarityKeyword', 'channelsKeyword', 'applicationKeyword'
        ];

        keywordInputs.forEach(inputId => {
            const input = document.getElementById(inputId);
            if (input) {
                input.addEventListener('keypress', (e) => {
                    if (e.key === 'Enter') {
                        this.searchDatabase();
                    }
                });
            }
        });

        // Add change listeners for combo boxes
        const comboBoxes = [
            'manufacturerCombo', 'packageCombo', 'techCombo',
            'polarityCombo', 'channelsCombo'
        ];

        //comboBoxes.forEach(comboId => {
        //    const combo = document.getElementById(comboId);
        //    if (combo) {
        //        combo.addEventListener('change', () => {
        //            this.searchDatabase();
        //        });
        //    }
        //});
    }

    // Reset all filters to default values
    resetFilters() {
        // Reset combo boxes to "All"
        const comboBoxes = [
            'manufacturerCombo', 'packageCombo', 'techCombo',
            'polarityCombo', 'channelsCombo', 'esdDiodesCombo'
        ];

        comboBoxes.forEach(comboId => {
            const combo = document.getElementById(comboId);
            if (combo) {
                combo.selectedIndex = 0;
            }
        });

        // Clear keyword inputs
        const keywordInputs = [
		    'partnumberKeyword',  // 新增這行
            'manufacturerKeyword', 'packageKeyword', 'techKeyword',
            'polarityKeyword', 'channelsKeyword', 'applicationKeyword'
        ];

        keywordInputs.forEach(inputId => {
            const input = document.getElementById(inputId);
            if (input) {
                input.value = '';
            }
        });

        // Reset numeric filters
        for (const [fieldName, components] of Object.entries(this.numericFilters)) {
            components.operator.selectedIndex = 0;
            components.value.value = '';
            components.value.disabled = true;
        }

        // 恢復到預設勾選的欄位
        const defaultCheckedColumns = [
            'Manufacturer',
            'Partnumber',
            'Package_Case',
            'Transistor_Polarity',
            'ESD_Diodes',
            'Vds_Q1',
            'Id_TC_25_Q1',
            'Id_TA_25_Q1',
            'Rds_On_Typ_Q1',
            'Rds_On_Max_Q1',
            'Vgs_th_Min_Q1',
            'Pd_TC_25_Q1',
            'Pd_TA_25_Q1',
            'Min_Operating_Temp',
            'Max_Operating_Temp'
        ];

        for (const [colName, checkbox] of Object.entries(this.columnCheckboxes)) {
            checkbox.checked = defaultCheckedColumns.includes(colName);
        }

        // Refresh results
        // this.searchDatabase();
		this.showInitialMessage();  // 改為顯示初始訊息
    }
	
	// Load Filter Options from API
    async loadFilterOptions() {
        try {
            this.showLoading(true);
            const response = await fetch(`${this.apiUrl}/filter-options`);
            
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const data = await response.json();
            
            // Populate manufacturer dropdown
            const manufacturerCombo = document.getElementById('manufacturerCombo');
            if (manufacturerCombo && data.manufacturers) {
                manufacturerCombo.innerHTML = '<option value="All">All</option>';
                data.manufacturers.forEach(manufacturer => {
                    const option = document.createElement('option');
                    option.value = manufacturer;
                    option.textContent = manufacturer;
                    manufacturerCombo.appendChild(option);
                });
            }
            
            // Populate package dropdown
            const packageCombo = document.getElementById('packageCombo');
            if (packageCombo && data.packages) {
                packageCombo.innerHTML = '<option value="All">All</option>';
                data.packages.forEach(pkg => {
                    const option = document.createElement('option');
                    option.value = pkg;
                    option.textContent = pkg;
                    packageCombo.appendChild(option);
                });
            }
            
            // Populate technology dropdown
            const techCombo = document.getElementById('techCombo');
            if (techCombo && data.technologies) {
                techCombo.innerHTML = '<option value="All">All</option>';
                data.technologies.forEach(tech => {
                    const option = document.createElement('option');
                    option.value = tech;
                    option.textContent = tech;
                    techCombo.appendChild(option);
                });
            }
            
            // Populate polarity dropdown
            const polarityCombo = document.getElementById('polarityCombo');
            if (polarityCombo && data.polarities) {
                polarityCombo.innerHTML = '<option value="All">All</option>';
                data.polarities.forEach(polarity => {
                    const option = document.createElement('option');
                    option.value = polarity;
                    option.textContent = polarity;
                    polarityCombo.appendChild(option);
                });
            }
            
            // Populate channels dropdown
            const channelsCombo = document.getElementById('channelsCombo');
            if (channelsCombo && data.channels) {
                channelsCombo.innerHTML = '<option value="All">All</option>';
                data.channels.forEach(channel => {
                    const option = document.createElement('option');
                    option.value = channel;
                    option.textContent = channel;
                    channelsCombo.appendChild(option);
                });
            }
            
            this.showLoading(false);
        } catch (error) {
            console.error('Error loading filter options:', error);
            this.showError('Failed to load filter options');
            this.showLoading(false);
        }
    }
	
	// Build Search Filters
    buildSearchFilters() {
        const filters = {};
        
        // Basic combo box filters
        const getValue = (id) => {
            const element = document.getElementById(id);
            return element ? element.value : '';
        };
        
        // Get combo box values
        filters.manufacturer_combo = getValue('manufacturerCombo');
        filters.package_combo = getValue('packageCombo');
        filters.tech_combo = getValue('techCombo');
        filters.polarity_combo = getValue('polarityCombo');
        filters.channels_combo = getValue('channelsCombo');
		filters.esd_diodes_combo = getValue('esdDiodesCombo');
        
        // Get keyword values
		filters.partnumber_keyword = getValue('partnumberKeyword');  // 新增這行
        filters.manufacturer_keyword = getValue('manufacturerKeyword');
        filters.package_keyword = getValue('packageKeyword');
        filters.tech_keyword = getValue('techKeyword');
        filters.polarity_keyword = getValue('polarityKeyword');
        filters.channels_keyword = getValue('channelsKeyword');
        filters.application_keyword = getValue('applicationKeyword');
        
        // Get numeric filters - 只包含新DB欄位
        const numericFields = [
            // Q1 parameters
            'Vds_Q1', 'Vgs_Min_Q1', 'Vgs_Max_Q1', 'Vgs_th_Min_Q1', 'Vgs_th_Typ_Q1', 'Vgs_th_Max_Q1',
            'Id_TC_25_Q1', 'Id_TC_100_Q1', 'Id_TA_25_Q1', 'Id_TA_100_Q1',
            'Rds_On_Typ_Q1', 'Rds_On_Max_Q1', 'Qg_Typ_Q1', 'Qg_Max_Q1',
            'Turn_On_Delay_Time_Q1', 'Turn_On_Rise_Time_Q1', 'Turn_Off_Delay_Time_Q1', 'Turn_Off_Fall_Time_Q1',
            'Pd_TC_25_Q1', 'Pd_TA_25_Q1',
            // Q2 parameters
            'Vds_Q2', 'Vgs_Min_Q2', 'Vgs_Max_Q2', 'Vgs_th_Min_Q2', 'Vgs_th_Typ_Q2', 'Vgs_th_Max_Q2',
            'Id_TC_25_Q2', 'Id_TC_100_Q2', 'Id_TA_25_Q2', 'Id_TA_100_Q2',
            'Rds_On_Typ_Q2', 'Rds_On_Max_Q2', 'Qg_Typ_Q2', 'Qg_Max_Q2',
            'Turn_On_Delay_Time_Q2', 'Turn_On_Rise_Time_Q2', 'Turn_Off_Delay_Time_Q2', 'Turn_Off_Fall_Time_Q2',
            'Pd_TC_25_Q2', 'Pd_TA_25_Q2',
            // Temperature parameters
            'Min_Operating_Temp', 'Max_Operating_Temp'
        ];
        
        for (const field of numericFields) {
            if (this.numericFilters[field]) {
                const operator = this.numericFilters[field].operator.value;
                const value = this.numericFilters[field].value.value;
                
                if (operator !== 'None' && value !== '') {
                    try {
                        const numValue = parseFloat(value);
                        if (!isNaN(numValue)) {
                            filters[`${field}_operator`] = operator;
                            filters[`${field}_value`] = numValue;
                        }
                    } catch (error) {
                        console.warn(`Invalid numeric value for ${field}: ${value}`);
                    }
                }
            }
        }
        
        return filters;
    }

    // Get selected columns for display
    getSelectedColumns() {
        const selectedColumns = [];
        
        for (const [colName, checkbox] of Object.entries(this.columnCheckboxes)) {
            if (checkbox.checked) {
                selectedColumns.push(colName);
            }
        }
        
        return selectedColumns;
    }
	
	// Search Database and Display Results
    async searchDatabase() {
        try {
			
			// Build search filters
            const filters = this.buildSearchFilters();
        
            // 檢查是否有設定任何過濾條件
            if (this.isEmptyFilter(filters)) {
                // 如果沒有設定任何條件，顯示初始訊息
                this.showInitialMessage();
                return;
            }
			
            this.showLoading(true);
            
            // Build search filters
            // const filters = this.buildSearchFilters();
            
            // Send search request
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
            
            // Display results
            this.displayResults(data);
            
            // Update results count
            const countElement = document.getElementById('resultsCount');
            if (countElement) {
                countElement.textContent = data.count || 0;
            }
            
            this.showLoading(false);
        } catch (error) {
            console.error('Error searching database:', error);
            this.showError('Search failed. Please try again.');
            this.showLoading(false);
        }
    }
	
	// 檢查是否所有過濾條件都是空的
    isEmptyFilter(filters) {
        // 檢查下拉選單是否都是 "All"
        const comboFields = ['manufacturer_combo', 'package_combo', 'tech_combo', 
                            'polarity_combo', 'channels_combo', 'esd_diodes_combo'];
    
        for (const field of comboFields) {
            if (filters[field] && filters[field] !== 'All') {
                return false;
            }
        }
    
        // 檢查關鍵字欄位是否有值
        const keywordFields = ['partnumber_keyword', 'manufacturer_keyword', 'package_keyword', 'tech_keyword',
                              'polarity_keyword', 'channels_keyword', 'application_keyword'];
    
        for (const field of keywordFields) {
            if (filters[field] && filters[field].trim() !== '') {
                return false;
            }
        }
    
        // 檢查數值過濾器是否有設定
        for (const key in filters) {
            if (key.endsWith('_operator') && filters[key] !== 'None') {
                return false;
            }
        }
    
        // 如果都沒有設定，返回 true
        return true;
    }

    displayResults(data) {
        const tableHeaders = document.getElementById('tableHeaders');
        const tableBody = document.getElementById('tableBody');
    
        if (!tableHeaders || !tableBody || !data.data) {
            return;
        }
    
        // 儲存數據
        this.currentData = data.data;
        this.totalItems = data.data.length;
        this.currentPage = 1;
    
        // Clear previous results
        tableHeaders.innerHTML = '';
        tableBody.innerHTML = '';
    
        // 如果沒有搜尋結果
        if (data.data.length === 0) {
            const tr = document.createElement('tr');
            const td = document.createElement('td');
            td.colSpan = 100;
            td.className = 'text-center py-4';
            td.innerHTML = `
                <div class="text-muted">
                    <i class="fas fa-exclamation-circle fa-2x mb-2"></i>
                    <p>沒有找到符合條件的結果</p>
                    <p class="small">請嘗試調整您的過濾條件</p>
                </div>
            `;
            tr.appendChild(td);
            tableBody.appendChild(tr);
            return;
        }
    
        // Get selected columns
        const selectedColumns = this.getSelectedColumns();
    
        // Create table headers
        selectedColumns.forEach(col => {
            const th = document.createElement('th');
            th.textContent = this.getColumnDisplayName(col);
            tableHeaders.appendChild(th);
        });
    
        // 計算分頁
        const totalPages = Math.ceil(this.totalItems / this.itemsPerPage);
        const startIndex = (this.currentPage - 1) * this.itemsPerPage;
        const endIndex = Math.min(startIndex + this.itemsPerPage, this.totalItems);
    
        // 只顯示當前頁的數據
        const pageData = this.currentData.slice(startIndex, endIndex);
    
        // Create table rows
        pageData.forEach(row => {
            const tr = document.createElement('tr');
        
            selectedColumns.forEach(col => {
                const td = document.createElement('td');
                let value = row[col];
            
                // Format values with units if needed
                if (value !== null && value !== undefined && value !== '') {
                    if (typeof value === 'number') {
                        if (col.includes('Vds') || col.includes('Vgs')) {
                            value = `${value} V`;
                        } else if (col.includes('Id_')) {
                            value = `${value} A`;
                        } else if (col.includes('Rds_On')) {
                            value = `${value} mΩ`;
                        } else if (col.includes('Qg_')) {
                            value = `${value} nC`;
                        } else if (col.includes('Turn_') || col.includes('Time')) {
                            value = `${value} ns`;
                        } else if (col.includes('Pd_')) {
                            value = `${value} W`;
                        } else if (col.includes('Temperature')) {
                            value = `${value} °C`;
                        }
                    }
                }
            
                td.textContent = value;
                td.title = value; // Add tooltip
                tr.appendChild(td);
            });
        
            tableBody.appendChild(tr);
        });
    
        // 創建分頁控制
        this.createPaginationControls(totalPages);
    }
	
	// 新增分頁控制函數
    createPaginationControls(totalPages) {
        // 移除舊的分頁控制
        const oldPagination = document.getElementById('paginationControls');
        if (oldPagination) {
            oldPagination.remove();
        }
    
        // 創建分頁容器
        const paginationDiv = document.createElement('div');
        paginationDiv.id = 'paginationControls';
        paginationDiv.className = 'mt-3 d-flex justify-content-between align-items-center';
    
        // 顯示信息
        const infoDiv = document.createElement('div');
        const startItem = (this.currentPage - 1) * this.itemsPerPage + 1;
        const endItem = Math.min(this.currentPage * this.itemsPerPage, this.totalItems);
        infoDiv.innerHTML = `顯示 ${startItem} - ${endItem} / 共 ${this.totalItems} 筆`;
    
        // 分頁按鈕
        const paginationNav = document.createElement('nav');
        const ul = document.createElement('ul');
        ul.className = 'pagination mb-0';
    
        // 上一頁按鈕
        const prevLi = document.createElement('li');
        prevLi.className = `page-item ${this.currentPage === 1 ? 'disabled' : ''}`;
        const prevLink = document.createElement('a');
        prevLink.className = 'page-link';
        prevLink.href = '#';
        prevLink.innerHTML = '上一頁';
        prevLink.onclick = (e) => {
            e.preventDefault();
            if (this.currentPage > 1) {
                this.currentPage--;
                this.refreshTable();
            }
        };
        prevLi.appendChild(prevLink);
        ul.appendChild(prevLi);
    
        // 頁碼按鈕（顯示邏輯：當前頁前後各2頁）
        let startPage = Math.max(1, this.currentPage - 2);
        let endPage = Math.min(totalPages, this.currentPage + 2);
    
        // 第一頁
        if (startPage > 1) {
            const firstLi = document.createElement('li');
            firstLi.className = 'page-item';
            const firstLink = document.createElement('a');
            firstLink.className = 'page-link';
            firstLink.href = '#';
            firstLink.textContent = '1';
            firstLink.onclick = (e) => {
                e.preventDefault();
                this.currentPage = 1;
                this.refreshTable();
            };
            firstLi.appendChild(firstLink);
            ul.appendChild(firstLi);
        
            if (startPage > 2) {
                const dotsLi = document.createElement('li');
                dotsLi.className = 'page-item disabled';
                const dotsLink = document.createElement('a');
                dotsLink.className = 'page-link';
                dotsLink.textContent = '...';
                dotsLi.appendChild(dotsLink);
                ul.appendChild(dotsLi);
            }
        }
    
        // 中間頁碼
        for (let i = startPage; i <= endPage; i++) {
            const li = document.createElement('li');
            li.className = `page-item ${i === this.currentPage ? 'active' : ''}`;
            const link = document.createElement('a');
            link.className = 'page-link';
            link.href = '#';
            link.textContent = i;
            link.onclick = (e) => {
                e.preventDefault();
                this.currentPage = i;
                this.refreshTable();
            };
            li.appendChild(link);
            ul.appendChild(li);
        }
    
        // 最後一頁
        if (endPage < totalPages) {
            if (endPage < totalPages - 1) {
                const dotsLi = document.createElement('li');
                dotsLi.className = 'page-item disabled';
                const dotsLink = document.createElement('a');
                dotsLink.className = 'page-link';
                dotsLink.textContent = '...';
                dotsLi.appendChild(dotsLink);
                ul.appendChild(dotsLi);
            }
        
            const lastLi = document.createElement('li');
            lastLi.className = 'page-item';
            const lastLink = document.createElement('a');
            lastLink.className = 'page-link';
            lastLink.href = '#';
            lastLink.textContent = totalPages;
           lastLink.onclick = (e) => {
                e.preventDefault();
                this.currentPage = totalPages;
                this.refreshTable();
           };
            lastLi.appendChild(lastLink);
            ul.appendChild(lastLi);
        }
    
        // 下一頁按鈕
        const nextLi = document.createElement('li');
        nextLi.className = `page-item ${this.currentPage === totalPages ? 'disabled' : ''}`;
        const nextLink = document.createElement('a');
        nextLink.className = 'page-link';
        nextLink.href = '#';
        nextLink.innerHTML = '下一頁';
        nextLink.onclick = (e) => {
            e.preventDefault();
            if (this.currentPage < totalPages) {
                this.currentPage++;
                this.refreshTable();
            }
        };
        nextLi.appendChild(nextLink);
        ul.appendChild(nextLi);
    
        paginationNav.appendChild(ul);
    
        // 組合分頁控制
        paginationDiv.appendChild(infoDiv);
        paginationDiv.appendChild(paginationNav);
    
        // 插入到表格後面
        const tableContainer = document.querySelector('.table-container');
        tableContainer.parentNode.insertBefore(paginationDiv, tableContainer.nextSibling);
    }
	
	// 新增刷新表格函數
    refreshTable() {
        const tableBody = document.getElementById('tableBody');
        if (!tableBody) return;
    
        // 清空表格內容
        tableBody.innerHTML = '';
    
        // 重新顯示當前頁數據
        const selectedColumns = this.getSelectedColumns();
        const totalPages = Math.ceil(this.totalItems / this.itemsPerPage);
        const startIndex = (this.currentPage - 1) * this.itemsPerPage;
        const endIndex = Math.min(startIndex + this.itemsPerPage, this.totalItems);
        const pageData = this.currentData.slice(startIndex, endIndex);
    
        pageData.forEach(row => {
            const tr = document.createElement('tr');
        
            selectedColumns.forEach(col => {
                const td = document.createElement('td');
                let value = row[col];
            
                // Format values with units if needed
                if (value !== null && value !== undefined && value !== '') {
                    if (typeof value === 'number') {
                        if (col.includes('Vds') || col.includes('Vgs')) {
                            value = `${value} V`;
                        } else if (col.includes('Id_')) {
                            value = `${value} A`;
                        } else if (col.includes('Rds_On')) {
                            value = `${value} mΩ`;
                        } else if (col.includes('Qg_')) {
                            value = `${value} nC`;
                        } else if (col.includes('Turn_') || col.includes('Time')) {
                            value = `${value} ns`;
                        } else if (col.includes('Pd_')) {
                            value = `${value} W`;
                        } else if (col.includes('Temperature')) {
                            value = `${value} °C`;
                        }
                    }
                }
            
                td.textContent = value;
                td.title = value;
                tr.appendChild(td);
            });
        
            tableBody.appendChild(tr);
        });
    
        // 更新分頁控制
        this.createPaginationControls(totalPages);
    
        // 滾動到表格頂部
        const tableContainer = document.querySelector('.table-container');
        if (tableContainer) {
            tableContainer.scrollTop = 0;
        }
    }
}

// Initialize the application when the page loads
document.addEventListener('DOMContentLoaded', () => {
    new MOSFETApp();
});
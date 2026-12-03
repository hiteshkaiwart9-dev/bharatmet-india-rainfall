import {
  clearLiveCache,
  fetchAllStatesDailySummary,
  fetchDailyVerification,
  fetchLiveStations,
  searchIndianCity
} from './api/openMeteo.js';
import { BasinTableComponent } from './components/basinTable.js';
import { ComparisonChartComponent } from './components/comparisonChart.js';
import { DailyTableComponent } from './components/dailyTable.js';
import { IndiaMapComponent } from './components/indiaMap.js';
import { LiveWeatherComponent } from './components/liveWeather.js';
import { StateTableComponent } from './components/stateTable.js';
import {
  computeVerificationStats,
  formatIstTimestamp,
  formatMm,
  formatSignedPct,
  getDailyRainIntensity,
  wmoToLabel
} from './utils/metrics.js';

const CORE_TELEMETRY_STATIONS = [
  'Mumbai',
  'New Delhi',
  'Bengaluru',
  'Chennai',
  'Kolkata',
  'Guwahati',
  'Jaipur',
  'Hyderabad'
];

class IndiaRainfallAtlasApp {
  constructor() {
    this.state = {
      timeframe: 'monsoon', // 'daily' | 'monsoon' | 'yearly'
      spatialMode: 'states', // 'states' | 'basins'
      dailyRange: 'all2026', // '14d' | '30d' | '90d' | 'monsoon' | 'all2026' | 'custom'
      customStartDate: '2026-06-01',
      customEndDate: '2026-12-03',
      selectedState: 'ALL',
      chartMode: 'comparison', // 'comparison' | 'accuracy' | 'error'
      leadKey: 'forecast24', // 'forecast24' | 'forecast72' | 'lpa'
      tableView: 'states', // 'states' | 'basins' | 'daily'
      activeStationName: 'Mumbai',
      customCity: null
    };

    this.mapData = null;
    this.basinsMapData = null;
    this.baselines = null;
    this.basinsMeta = null;
    this.historical = null;
    this.basinsHistorical = null;
    this.dailyArchive2026 = null;
    this.basinsDaily2026 = null;

    this.liveStationsMap = {};
    this.dailySeriesByKey = {};
    this.allStatesDailyMap = null;
    this.dailyLoading = false;

    this.dom = {
      stateSelector: document.getElementById('stateSelector'),
      resetStateBtn: document.getElementById('resetStateBtn'),
      refreshLiveBtn: document.getElementById('refreshLiveBtn'),
      liveStatusDot: document.querySelector('#liveStatusIndicator .status-dot'),
      liveStatusText: document.getElementById('liveStatusText'),
      mapSectionTitle: document.getElementById('mapSectionTitle'),
      mapSectionNote: document.getElementById('mapSectionNote'),
      kpiActualLabel: document.getElementById('kpiActualLabel'),
      kpiActualValue: document.getElementById('kpiActualValue'),
      kpiActualSub: document.getElementById('kpiActualSub'),
      kpiAccuracyValue: document.getElementById('kpiAccuracyValue'),
      kpiAccuracySub: document.getElementById('kpiAccuracySub'),
      kpiLiveLabel: document.getElementById('kpiLiveLabel'),
      kpiLiveValue: document.getElementById('kpiLiveValue'),
      kpiLiveSub: document.getElementById('kpiLiveSub'),
      chartTitle: document.getElementById('chartTitle'),
      chartSubtitle: document.getElementById('chartSubtitle'),
      leadToggleGroup: document.getElementById('leadToggleGroup'),
      dailyRangeBar: document.getElementById('dailyRangeBar'),
      dailyStartDate: document.getElementById('dailyStartDate'),
      dailyEndDate: document.getElementById('dailyEndDate'),
      citySearchForm: document.getElementById('citySearchForm'),
      citySearchInput: document.getElementById('citySearchInput'),
      citySearchFeedback: document.getElementById('citySearchFeedback'),
      stateFilterInput: document.getElementById('stateFilterInput'),
      exportCsvBtn: document.getElementById('exportCsvBtn'),
      exportDailyCsvBtn: document.getElementById('exportDailyCsvBtn'),
      dailyLogCount: document.getElementById('dailyLogCount'),
      stateTableNote: document.getElementById('stateTableNote'),
      stateTableActions: document.getElementById('stateTableActions'),
      dailyTableActions: document.getElementById('dailyTableActions'),
      stateTableScroll: document.getElementById('stateTableScroll'),
      basinTableScroll: document.getElementById('basinTableScroll'),
      dailyTableScroll: document.getElementById('dailyTableScroll'),
      footerTimestamp: document.getElementById('footerTimestamp')
    };

    this.mapComp = new IndiaMapComponent({
      svgEl: document.getElementById('indiaMapSvg'),
      legendEl: document.getElementById('legendSwatches'),
      calloutStateEl: document.getElementById('calloutState'),
      calloutMetricsEl: document.getElementById('calloutMetrics'),
      calloutDeltaEl: document.getElementById('calloutDelta'),
      calloutMetaEl: document.getElementById('calloutMeta'),
      onSelectFeature: (name) => this.selectState(name)
    });

    this.chartComp = new ComparisonChartComponent({
      svgEl: document.getElementById('comparisonChartSvg'),
      legendEl: document.getElementById('chartLegend'),
      tooltipEl: document.getElementById('chartTooltip'),
      statsBarEl: document.getElementById('chartStatsBar')
    });

    this.liveComp = new LiveWeatherComponent({
      tbodyEl: document.getElementById('liveTelemetryBody'),
      outlookGridEl: document.getElementById('outlookGrid'),
      stripTitleEl: document.getElementById('stripStationTitle'),
      stripMetaEl: document.getElementById('stripStationMeta'),
      onSelectStation: (stationObj) => this.selectStation(stationObj)
    });

    this.tableComp = new StateTableComponent({
      tbodyEl: document.getElementById('stateDepartureBody'),
      tableEl: document.getElementById('stateDepartureTable'),
      onSelectState: (stName) => this.selectState(stName)
    });

    this.basinTableComp = new BasinTableComponent({
      tbodyEl: document.getElementById('basinDepartureBody'),
      tableEl: document.getElementById('basinDepartureTable'),
      onSelectBasin: (basinName) => this.selectState(basinName)
    });

    this.dailyTableComp = new DailyTableComponent({
      tbodyEl: document.getElementById('dailyLogBody'),
      monthFilterEl: document.getElementById('dailyMonthFilter'),
      rainyOnlyEl: document.getElementById('rainyOnlyCheckbox'),
      sortOrderBtn: document.getElementById('dailySortOrderBtn')
    });
  }

  async start() {
    this.bindEvents();

    const [mapRes, bMapRes, baseRes, bMetaRes, histRes, bHistRes, dailyRes, bDailyRes] = await Promise.all([
      fetch('data/india_map.json'),
      fetch('data/india_basins_map.json'),
      fetch('data/imd_baselines.json'),
      fetch('data/basins_metadata.json'),
      fetch('data/historical_cache.json'),
      fetch('data/basins_historical.json'),
      fetch('data/daily_2026.json'),
      fetch('data/basins_daily_2026.json')
    ]);

    this.mapData = await mapRes.json();
    this.basinsMapData = await bMapRes.json();
    this.baselines = await baseRes.json();
    this.basinsMeta = await bMetaRes.json();
    this.historical = await histRes.json();
    this.basinsHistorical = await bHistRes.json();
    this.dailyArchive2026 = await dailyRes.json();
    this.basinsDaily2026 = await bDailyRes.json();

    this.syncDateInputsToPreset(this.state.dailyRange);
    this.populateStateSelector();
    this.mapComp.init(this.mapData, this.basinsMapData);
    this.renderAll();

    // Load live Open-Meteo station weather & pre-warm daily verification without blocking initial draw
    await this.loadLiveTelemetry(false);
    this.ensureDailyData(false).then(() => {
      this.renderAll();
    });
  }

  bindEvents() {
    document.querySelectorAll('.tab-btn[data-timeframe]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tf = btn.getAttribute('data-timeframe');
        this.setTimeframe(tf);
      });
    });

    document.querySelectorAll('.lead-btn[data-spatial-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-spatial-mode');
        this.setSpatialMode(mode);
      });
    });

    document.querySelectorAll('.subtab-btn[data-chart-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.chartMode = btn.getAttribute('data-chart-mode');
        document.querySelectorAll('.subtab-btn[data-chart-mode]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
        this.renderChartAndKpis();
      });
    });

    document.querySelectorAll('.subtab-btn[data-table-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setTableView(btn.getAttribute('data-table-view'));
      });
    });

    document.querySelectorAll('.range-btn[data-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const range = btn.getAttribute('data-range');
        this.setDailyRange(range);
      });
    });

    const onCustomDateChange = () => {
      const s = this.dom.dailyStartDate.value;
      const e = this.dom.dailyEndDate.value;
      if (s && e && s <= e) {
        this.state.dailyRange = 'custom';
        this.state.customStartDate = s;
        this.state.customEndDate = e;
        document.querySelectorAll('.range-btn[data-range]').forEach((b) =>
          b.classList.remove('is-active')
        );
        this.renderAll();
      }
    };
    this.dom.dailyStartDate.addEventListener('change', onCustomDateChange);
    this.dom.dailyEndDate.addEventListener('change', onCustomDateChange);

    document.querySelectorAll('.lead-btn[data-lead]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.leadKey = btn.getAttribute('data-lead');
        document.querySelectorAll('.lead-btn').forEach((b) =>
          b.classList.toggle('is-active', b === btn)
        );
        this.renderAll();
      });
    });

    this.dom.stateSelector.addEventListener('change', (e) => {
      this.selectState(e.target.value);
    });

    this.dom.resetStateBtn.addEventListener('click', () => {
      this.selectState('ALL');
    });

    this.dom.refreshLiveBtn.addEventListener('click', async () => {
      clearLiveCache();
      this.dailySeriesByKey = {};
      this.allStatesDailyMap = null;
      await this.loadLiveTelemetry(true);
      if (this.state.timeframe === 'daily') {
        await this.ensureDailyData(true);
      }
      this.renderAll();
    });

    this.dom.citySearchForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await this.handleCitySearch(this.dom.citySearchInput.value);
    });

    this.dom.stateFilterInput.addEventListener('input', (e) => {
      this.tableComp.setFilter(e.target.value);
      this.basinTableComp.setFilter(e.target.value);
    });

    this.dom.exportCsvBtn.addEventListener('click', () => {
      this.exportCsv();
    });

    this.dom.exportDailyCsvBtn.addEventListener('click', () => {
      this.exportDailyCsv();
    });
  }

  async setSpatialMode(mode, { syncTable = true } = {}) {
    if (this.state.spatialMode === mode) return;
    this.state.spatialMode = mode;
    this.state.selectedState = 'ALL';
    this.dom.resetStateBtn.classList.add('is-hidden');
    this.dom.resetStateBtn.textContent = mode === 'basins' ? 'All Basins' : 'All India';

    document.querySelectorAll('.lead-btn[data-spatial-mode]').forEach((b) => {
      const active = b.getAttribute('data-spatial-mode') === mode;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });

    this.populateStateSelector();
    if (syncTable && this.state.tableView !== 'daily') {
      this.setTableView(mode === 'basins' ? 'basins' : 'states', { syncSpatial: false });
    }

    if (mode === 'basins') {
      const ganga = this.basinsMeta.basins.find((b) => b.name === 'Ganga');
      if (ganga) this.state.activeStationName = ganga.stations[1]?.station || ganga.stations[0].station;
      // Fetch live weather for representative basin stations in background
      this.fetchBasinLiveStations(this.basinsMeta.basins.slice(0, 8));
    } else {
      this.state.activeStationName = 'Mumbai';
    }

    if (this.state.timeframe === 'daily') {
      await this.ensureDailyData(false);
    }
    this.renderAll();
  }

  setTableView(view, { syncSpatial = true } = {}) {
    this.state.tableView = view;
    document.querySelectorAll('.subtab-btn[data-table-view]').forEach((b) => {
      const active = b.getAttribute('data-table-view') === view;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    const isDaily = view === 'daily';
    const isBasins = view === 'basins';
    const isStates = view === 'states';

    this.dom.stateTableActions.classList.toggle('is-hidden', isDaily);
    this.dom.dailyTableActions.classList.toggle('is-hidden', !isDaily);
    this.dom.stateTableScroll.classList.toggle('is-hidden', !isStates);
    this.dom.basinTableScroll.classList.toggle('is-hidden', !isBasins);
    this.dom.dailyTableScroll.classList.toggle('is-hidden', !isDaily);

    this.dom.stateFilterInput.placeholder = isBasins ? 'Filter basin or state…' : 'Filter state…';

    if (isDaily) {
      this.dom.stateTableNote.textContent =
        'Date-by-date rainfall log (IMD intensity: Dry, Light ≤15.5, Moderate ≤64.4, Heavy >64.4 mm).';
    } else if (isBasins) {
      this.dom.stateTableNote.textContent =
        'Official CWC river basins with catchment area, annual runoff (BCM), and multi-station rainfall.';
      if (syncSpatial && this.state.spatialMode !== 'basins') {
        this.setSpatialMode('basins', { syncTable: false });
      }
    } else {
      this.dom.stateTableNote.textContent = 'Click a row to inspect that state. Sorted by departure.';
      if (syncSpatial && this.state.spatialMode !== 'states') {
        this.setSpatialMode('states', { syncTable: false });
      }
    }
  }

  setDailyRange(range) {
    this.state.dailyRange = range;
    document.querySelectorAll('.range-btn[data-range]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-range') === range);
    });
    this.syncDateInputsToPreset(range);
    this.renderAll();
  }

  syncDateInputsToPreset(range) {
    const dates = this.dailyArchive2026?.dates || [];
    const lastPast = dates.length ? dates[dates.length - 1] : '2026-12-03';
    const firstDate = dates.length ? dates[0] : '2026-01-01';
    let start = firstDate;
    let end = lastPast;

    if (range === '14d') {
      start = dates[Math.max(0, dates.length - 15)] || '2026-11-19';
    } else if (range === '30d') {
      start = dates[Math.max(0, dates.length - 30)] || '2026-11-04';
    } else if (range === '90d') {
      start = dates[Math.max(0, dates.length - 90)] || '2026-09-05';
    } else if (range === 'monsoon') {
      start = '2026-06-01';
      end = '2026-09-30';
    } else if (range === 'all2026') {
      start = firstDate;
      end = lastPast;
    } else if (range === 'custom') {
      start = this.state.customStartDate;
      end = this.state.customEndDate;
    }

    this.state.customStartDate = start;
    this.state.customEndDate = end;
    this.dom.dailyStartDate.value = start;
    this.dom.dailyEndDate.value = end;
  }

  populateStateSelector() {
    this.dom.stateSelector.innerHTML = '';
    const isBasins = this.state.spatialMode === 'basins';
    const rootOpt = document.createElement('option');
    rootOpt.value = 'ALL';
    rootOpt.textContent = isBasins ? 'All River Basins (25 CWC)' : 'All India (36 States/UTs)';
    this.dom.stateSelector.appendChild(rootOpt);

    if (isBasins) {
      const sorted = [...this.basinsMeta.basins].sort((a, b) => b.areaSqKm - a.areaSqKm);
      sorted.forEach((b) => {
        const opt = document.createElement('option');
        opt.value = b.name;
        opt.textContent = `${b.name} (${Math.round(b.areaSqKm).toLocaleString('en-IN')} km²)`;
        this.dom.stateSelector.appendChild(opt);
      });
    } else {
      const sorted = [...this.baselines.states].sort((a, b) => a.name.localeCompare(b.name));
      sorted.forEach((st) => {
        const opt = document.createElement('option');
        opt.value = st.name;
        opt.textContent = `${st.name} (${st.station})`;
        this.dom.stateSelector.appendChild(opt);
      });
    }
    this.dom.stateSelector.value = this.state.selectedState;
  }

  async setTimeframe(tf) {
    this.state.timeframe = tf;
    document.querySelectorAll('.tab-btn[data-timeframe]').forEach((b) => {
      const active = b.getAttribute('data-timeframe') === tf;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });

    this.dom.dailyRangeBar.classList.toggle('is-hidden', tf !== 'daily');

    // Show/hide 24h vs 72h vs IMD Normal toggle appropriately
    const leadButtons = this.dom.leadToggleGroup.querySelectorAll('.lead-btn');
    if (tf === 'yearly') {
      this.dom.leadToggleGroup.classList.add('is-hidden');
    } else {
      this.dom.leadToggleGroup.classList.remove('is-hidden');
      leadButtons.forEach((b) => {
        const lk = b.getAttribute('data-lead');
        if (lk === 'lpa') {
          b.classList.toggle('is-hidden', tf === 'daily');
        }
      });
      if (tf === 'daily' && this.state.leadKey === 'lpa') {
        this.state.leadKey = 'forecast24';
        leadButtons.forEach((b) =>
          b.classList.toggle('is-active', b.getAttribute('data-lead') === 'forecast24')
        );
      }
    }

    if (tf === 'daily') {
      this.setTableView('daily');
      this.renderAll();
      await this.ensureDailyData(false);
    }
    this.renderAll();
  }

  async selectState(entityName) {
    this.state.selectedState = entityName;
    this.dom.stateSelector.value = entityName;
    this.dom.resetStateBtn.classList.toggle('is-hidden', entityName === 'ALL');
    this.dom.resetStateBtn.textContent = this.state.spatialMode === 'basins' ? 'All Basins' : 'All India';

    if (entityName !== 'ALL') {
      if (this.state.spatialMode === 'basins') {
        const bObj = this.basinsMeta.basins.find((b) => b.name === entityName);
        if (bObj && bObj.stations.length) {
          this.state.activeStationName = bObj.stations[0].station;
          await this.fetchBasinLiveStations([bObj]);
        }
      } else {
        const stObj = this.baselines.states.find((s) => s.name === entityName);
        if (stObj) {
          this.state.activeStationName = stObj.station;
          if (!this.liveStationsMap[stObj.station]) {
            await this.fetchSingleStationLive(stObj);
          }
        }
      }
    } else {
      this.state.activeStationName =
        this.state.spatialMode === 'basins' ? 'Prayagraj' : 'Mumbai';
    }

    if (this.state.timeframe === 'daily') {
      await this.ensureDailyData(false);
    }
    this.renderAll();
  }

  async fetchBasinLiveStations(basinsList) {
    const missing = [];
    for (const b of basinsList) {
      for (const s of b.stations) {
        if (!this.liveStationsMap[s.station]) {
          missing.push({ name: b.name, station: s.station, lat: s.lat, lon: s.lon });
        }
      }
    }
    if (!missing.length) return;
    try {
      const res = await fetchLiveStations(missing);
      Object.assign(this.liveStationsMap, res);
    } catch {
      // Keep UI responsive
    }
  }

  async selectStation(stationObj) {
    this.state.activeStationName = stationObj.station;
    if (!this.liveStationsMap[stationObj.station]) {
      await this.fetchSingleStationLive(stationObj);
    }
    this.renderLiveSection();
    this.renderLiveKpi();
  }

  async fetchSingleStationLive(stationObj) {
    try {
      const res = await fetchLiveStations([stationObj]);
      Object.assign(this.liveStationsMap, res);
    } catch {
      // Keep UI responsive if single station fetch fails
    }
  }

  async loadLiveTelemetry(bypassCache) {
    this.dom.liveStatusText.textContent = 'LIVE: OPEN-METEO · SYNCING…';
    try {
      const coreList = this.baselines.states.filter((s) =>
        CORE_TELEMETRY_STATIONS.includes(s.station)
      );
      const selectedSt =
        this.state.selectedState !== 'ALL'
          ? this.baselines.states.find((s) => s.name === this.state.selectedState)
          : null;
      const toFetch = selectedSt && !coreList.some((c) => c.station === selectedSt.station)
        ? [...coreList, selectedSt]
        : coreList;

      const live = await fetchLiveStations(toFetch, { bypassCache });
      Object.assign(this.liveStationsMap, live);

      const nowStr = formatIstTimestamp(new Date());
      this.dom.liveStatusDot.classList.remove('is-offline');
      this.dom.liveStatusText.textContent = `LIVE: OPEN-METEO · ${nowStr} IST`;
      this.dom.footerTimestamp.textContent = `Civil Engineering Project NITRR · Updated ${nowStr} IST`;
    } catch (err) {
      this.dom.liveStatusDot.classList.add('is-offline');
      this.dom.liveStatusText.textContent = 'OFFLINE FALLBACK · RETRY REFRESH';
      console.warn('Live telemetry fetch failed:', err);
    }
    this.renderLiveSection();
    this.renderLiveKpi();
  }

  async ensureDailyData(bypassCache) {
    if (this.dailyLoading) return;
    this.dailyLoading = true;
    try {
      const mode = this.state.spatialMode;
      const sel = this.state.selectedState;
      const key = `${mode}:${sel}`;

      if (!this.allStatesDailyMap) {
        this.allStatesDailyMap = await fetchAllStatesDailySummary(this.baselines.states, {
          bypassCache
        });
      }

      if (!this.dailySeriesByKey[key]) {
        let coords = [];
        if (mode === 'basins') {
          if (sel === 'ALL') {
            coords = this.basinsMeta.basins.slice(0, 8).map((b) => b.stations[0]);
          } else {
            const bObj = this.basinsMeta.basins.find((b) => b.name === sel);
            coords = bObj ? bObj.stations : [];
          }
        } else {
          coords =
            sel === 'ALL'
              ? this.baselines.states
                  .filter((s) => CORE_TELEMETRY_STATIONS.includes(s.station))
                  .map((s) => ({ lat: s.lat, lon: s.lon }))
              : [this.baselines.states.find((s) => s.name === sel)].filter(Boolean);
        }
        if (coords.length) {
          this.dailySeriesByKey[key] = await fetchDailyVerification(coords, key, { bypassCache });
        }
      }
    } catch (err) {
      console.warn('Daily verification fetch failed:', err);
    } finally {
      this.dailyLoading = false;
    }
  }

  async handleCitySearch(query) {
    const clean = query.trim();
    if (!clean) return;
    this.dom.citySearchFeedback.textContent = `Searching "${clean}" in India…`;

    try {
      const found = await searchIndianCity(clean);
      if (!found) {
        this.dom.citySearchFeedback.textContent = `No Indian location matched "${clean}".`;
        return;
      }
      const live = await fetchLiveStations([found], { bypassCache: true });
      Object.assign(this.liveStationsMap, live);
      this.state.customCity = found;
      this.state.activeStationName = found.station;
      this.dom.citySearchFeedback.textContent = `Showing live telemetry for ${found.station}${found.admin1 ? ', ' + found.admin1 : ''}.`;
      this.renderLiveSection();
      this.renderLiveKpi();
    } catch {
      this.dom.citySearchFeedback.textContent = 'Unable to reach Open-Meteo geocoding right now.';
    }
  }

  getLeadFieldLabel() {
    if (this.state.timeframe === 'yearly') return 'IMD Normal Forecast';
    if (this.state.leadKey === 'forecast72') return '72h Model Forecast';
    if (this.state.leadKey === 'lpa') return 'IMD Normal Baseline';
    return '24h Model Forecast';
  }

  getMergedDailyList(name, mode = this.state.spatialMode) {
    const archive = mode === 'basins' ? this.basinsDaily2026 : this.dailyArchive2026;
    const dates = archive?.dates || [];
    const entry = mode === 'basins' ? archive?.basins?.[name] : archive?.states?.[name];
    const map = new Map();

    if (entry && dates.length) {
      for (let i = 0; i < dates.length; i++) {
        map.set(dates[i], {
          date: dates[i],
          label: dates[i].slice(5),
          actual: entry.a[i] ?? 0,
          forecast24: entry.f1[i] ?? 0,
          forecast72: entry.f3[i] ?? 0,
          isFuture: false
        });
      }
    }

    if (mode === 'states') {
      const liveList = this.allStatesDailyMap?.[name];
      if (liveList && liveList.length) {
        for (const d of liveList) {
          map.set(d.date, {
            date: d.date,
            label: d.label,
            actual: d.actual,
            forecast24: d.forecast24,
            forecast72: d.forecast72,
            isFuture: false
          });
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }

  getActiveDailyWindowBounds() {
    if (this.state.timeframe === 'monsoon') {
      return { start: '2026-06-01', end: '2026-09-30', includeFuture: false };
    }
    if (this.state.timeframe === 'yearly') {
      return { start: '2026-01-01', end: '2026-12-31', includeFuture: true };
    }
    const includeFuture =
      this.state.dailyRange === '14d' ||
      this.state.dailyRange === '30d' ||
      this.state.dailyRange === 'all2026';
    return {
      start: this.state.customStartDate || '2026-01-01',
      end: this.state.customEndDate || '2026-12-31',
      includeFuture
    };
  }

  getEveryDaySeriesForSelection() {
    const lk = this.state.leadKey;
    const mode = this.state.spatialMode;
    const sel = this.state.selectedState;
    const key = `${mode}:${sel}`;
    const { start, end, includeFuture } = this.getActiveDailyWindowBounds();

    let past = [];
    if (sel !== 'ALL') {
      past = this.getMergedDailyList(sel, mode)
        .filter((d) => d.date >= start && d.date <= end)
        .map((d) => ({
          date: d.date,
          label: d.label,
          actual: d.actual,
          forecast: lk === 'forecast72' ? d.forecast72 : d.forecast24,
          isFuture: false
        }));
    } else {
      const items = mode === 'basins' ? this.basinsMeta.basins : this.baselines.states;
      const dayAgg = new Map();
      const count = items.length || 1;
      for (const item of items) {
        for (const d of this.getMergedDailyList(item.name, mode)) {
          if (d.date < start || d.date > end) continue;
          if (!dayAgg.has(d.date)) {
            dayAgg.set(d.date, { actual: 0, f24: 0, f72: 0 });
          }
          const b = dayAgg.get(d.date);
          b.actual += d.actual / count;
          b.f24 += d.forecast24 / count;
          b.f72 += d.forecast72 / count;
        }
      }
      past = Array.from(dayAgg.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([ymd, v]) => ({
          date: ymd,
          label: ymd.slice(5),
          actual: Number(v.actual.toFixed(1)),
          forecast: Number((lk === 'forecast72' ? v.f72 : v.f24).toFixed(1)),
          isFuture: false
        }));
    }

    if (includeFuture && this.dailySeriesByKey[key]?.future?.length) {
      const lastPast = past.length ? past[past.length - 1].date : '';
      const future = this.dailySeriesByKey[key].future
        .filter((d) => d.date > lastPast)
        .map((d) => ({
          date: d.date,
          label: d.label,
          actual: null,
          forecast: d.forecast24,
          probPct: d.probPct,
          isFuture: true
        }));
      return [...past, ...future];
    }

    return past;
  }

  computeMetricsForCollection(mode) {
    const tf = this.state.timeframe;
    const lk = this.state.leadKey;
    const byName = {};
    const rows = [];
    const { start, end } = this.getActiveDailyWindowBounds();

    const items = mode === 'basins' ? this.basinsMeta.basins : this.baselines.states;
    const histMap = mode === 'basins' ? this.basinsHistorical.basins : this.historical.states;

    for (const item of items) {
      const h = histMap[item.name];
      let pairs = [];

      if (tf === 'monsoon') {
        pairs = (h?.monsoon2026 || []).map((m) => ({
          label: m.month,
          actual: m.actual,
          forecast: lk === 'forecast72' ? m.forecast72 : lk === 'lpa' ? m.lpa : m.forecast24
        }));
      } else if (tf === 'yearly') {
        pairs = (h?.yearly || []).map((y) => ({
          label: y.year,
          actual: y.actual,
          forecast: y.forecast
        }));
      } else if (tf === 'daily') {
        pairs = this.getMergedDailyList(item.name, mode)
          .filter((d) => d.date >= start && d.date <= end)
          .map((d) => ({
            label: d.label,
            actual: d.actual,
            forecast: lk === 'forecast72' ? d.forecast72 : d.forecast24
          }));
      }

      const stats = computeVerificationStats(pairs);
      const row =
        mode === 'basins'
          ? {
              name: item.name,
              bacode: item.bacode,
              areaSqKm: item.areaSqKm,
              runoffBcm: item.runoffBcm,
              states: item.states,
              stationsLabel: item.stations.map((s) => `${s.station} (${s.reach})`).join(' · '),
              ...stats
            }
          : {
              name: item.name,
              station: item.station,
              region: item.region,
              ...stats
            };

      byName[item.name] = row;
      rows.push(row);
    }

    return { byName, rows };
  }

  getActiveChartSeries() {
    const tf = this.state.timeframe;
    const lk = this.state.leadKey;
    const sel = this.state.selectedState;
    const mode = this.state.spatialMode;

    if (tf === 'daily') {
      return this.getEveryDaySeriesForSelection();
    }

    const items = mode === 'basins' ? this.basinsMeta.basins : this.baselines.states;
    const histMap = mode === 'basins' ? this.basinsHistorical.basins : this.historical.states;

    if (tf === 'monsoon') {
      if (sel !== 'ALL') {
        const mList = histMap[sel]?.monsoon2026 || [];
        return mList.map((m) => ({
          date: `${m.month} 2026`,
          label: m.month,
          actual: m.actual,
          forecast: lk === 'forecast72' ? m.forecast72 : lk === 'lpa' ? m.lpa : m.forecast24,
          isFuture: false
        }));
      }
      const months = ['Jun', 'Jul', 'Aug', 'Sep'];
      const n = items.length || 1;
      return months.map((mon, idx) => {
        let actSum = 0;
        let fcSum = 0;
        for (const it of items) {
          const m = histMap[it.name]?.monsoon2026?.[idx];
          if (!m) continue;
          actSum += m.actual;
          fcSum += lk === 'forecast72' ? m.forecast72 : lk === 'lpa' ? m.lpa : m.forecast24;
        }
        return {
          date: `${mon} 2026`,
          label: mon,
          actual: Number((actSum / n).toFixed(1)),
          forecast: Number((fcSum / n).toFixed(1)),
          isFuture: false
        };
      });
    }

    if (sel !== 'ALL') {
      const yList = histMap[sel]?.yearly || [];
      return yList.map((y) => ({
        date: y.year,
        label: y.year,
        actual: y.actual,
        forecast: y.forecast,
        isFuture: false
      }));
    }

    const years = ['2022', '2023', '2024', '2025', '2026 YTD'];
    const n = items.length || 1;
    return years.map((yr, idx) => {
      let actSum = 0;
      let fcSum = 0;
      for (const it of items) {
        const y = histMap[it.name]?.yearly?.[idx];
        if (!y) continue;
        actSum += y.actual;
        fcSum += y.forecast;
      }
      return {
        date: yr,
        label: yr,
        actual: Number((actSum / n).toFixed(1)),
        forecast: Number((fcSum / n).toFixed(1)),
        isFuture: false
      };
    });
  }

  renderAll() {
    const mode = this.state.spatialMode;
    const statesMetrics = this.computeMetricsForCollection('states');
    const basinsMetrics = this.computeMetricsForCollection('basins');
    const activeMapMetrics = mode === 'basins' ? basinsMetrics.byName : statesMetrics.byName;

    const { start, end } = this.getActiveDailyWindowBounds();
    const tfName =
      this.state.timeframe === 'daily'
        ? `EVERY DAY (${start} TO ${end})`
        : this.state.timeframe === 'monsoon'
        ? 'MONSOON JUN–SEP 2026'
        : 'ANNUAL 2022–2026';

    const scopeLabel = mode === 'basins' ? 'CWC RIVER BASINS' : 'STATES & UTs';
    this.dom.mapSectionTitle.textContent = `${scopeLabel} DEPARTURE · ${tfName}`;
    this.dom.mapSectionNote.textContent =
      this.state.selectedState === 'ALL'
        ? mode === 'basins'
          ? `Catchment rainfall vs. ${this.getLeadFieldLabel()} across 25 CWC river basins. Click any basin to isolate.`
          : `Actual vs. ${this.getLeadFieldLabel()} across 36 states & UTs. Click any state to isolate.`
        : `Isolated: ${this.state.selectedState}${mode === 'basins' ? ' Basin' : ''}. Click again to reset.`;

    this.mapComp.update(activeMapMetrics, this.state.selectedState, mode);
    this.tableComp.render(statesMetrics.rows, mode === 'states' ? this.state.selectedState : 'ALL');
    this.basinTableComp.render(basinsMetrics.rows, mode === 'basins' ? this.state.selectedState : 'ALL');

    const dailyLogRows = this.getEveryDaySeriesForSelection();
    this.dom.dailyLogCount.textContent = String(dailyLogRows.length);
    this.dailyTableComp.setData(dailyLogRows);

    this.renderLiveSection();
    this.renderChartAndKpis();
  }

  renderChartAndKpis() {
    const tf = this.state.timeframe;
    const sel = this.state.selectedState;
    const mode = this.state.spatialMode;
    const series = this.getActiveChartSeries();
    const verifiedPairs = series.filter((p) => !p.isFuture);
    const stats = computeVerificationStats(verifiedPairs);

    const dailyTagMap = {
      '14d': 'PAST 14 DAYS',
      '30d': 'PAST 30 DAYS',
      '90d': 'PAST 90 DAYS',
      monsoon: 'MONSOON 122 DAYS',
      all2026: '2026 EVERY DAY',
      custom: `${this.state.customStartDate}..${this.state.customEndDate}`
    };

    const periodTag =
      tf === 'daily'
        ? dailyTagMap[this.state.dailyRange] || 'DAILY WINDOW'
        : tf === 'monsoon'
        ? 'MONSOON JUN–SEP'
        : '5-YEAR TOTAL';
    const scopeTag =
      sel === 'ALL'
        ? mode === 'basins'
          ? '25 BASINS MEAN'
          : 'ALL INDIA MEAN'
        : mode === 'basins'
        ? `${sel.toUpperCase()} BASIN`
        : sel.toUpperCase();

    this.dom.kpiActualLabel.textContent = `ACTUAL (${periodTag})`;
    if (tf === 'daily' && verifiedPairs.length === 0) {
      this.dom.kpiActualValue.textContent = 'Syncing…';
      this.dom.kpiActualSub.textContent = 'Fetching daily verification data';
      this.dom.kpiAccuracyValue.textContent = '—';
      this.dom.kpiAccuracySub.textContent = 'MAE — · r = —';
    } else {
      this.dom.kpiActualValue.textContent = formatMm(stats.actualTotal);
      this.dom.kpiActualSub.textContent = `vs ${formatMm(stats.forecastTotal)} forecast · ${formatSignedPct(stats.departurePct)}`;
      this.dom.kpiAccuracyValue.textContent = `${stats.accuracyPct.toFixed(1)}%`;
      this.dom.kpiAccuracySub.textContent = `MAE ±${stats.mae.toFixed(1)} mm · r = ${stats.corr.toFixed(2)}`;
    }

    this.renderLiveKpi();

    let regionSub = '';
    if (mode === 'basins') {
      if (sel === 'ALL') {
        regionSub = 'catchment mean across 25 CWC river basins';
      } else {
        const bObj = this.basinsMeta.basins.find((b) => b.name === sel);
        const stCount = bObj?.stations?.length || 1;
        const areaTxt = bObj ? `${Math.round(bObj.areaSqKm).toLocaleString('en-IN')} km²` : '';
        regionSub = `${stCount}-gauge catchment avg (${areaTxt})`;
      }
    } else {
      regionSub = sel === 'ALL' ? 'mean across 36 state stations' : `${sel} station`;
    }

    if (tf === 'daily') {
      const { start, end } = this.getActiveDailyWindowBounds();
      this.dom.chartTitle.textContent = `Every-Day Forecast vs. Actual (${scopeTag})`;
      this.dom.chartSubtitle.textContent = `Day-by-day precipitation from ${start} to ${end}${series.some((s) => s.isFuture) ? ' + 7-day live forecast' : ''} · ${regionSub} (mm)`;
    } else if (tf === 'monsoon') {
      this.dom.chartTitle.textContent = `Forecast vs. Actual Rainfall Accumulation (${scopeTag})`;
      this.dom.chartSubtitle.textContent = `Monthly Jun–Sep 2026 accumulation · ${regionSub} (mm)`;
    } else {
      this.dom.chartTitle.textContent = `Annual Observed Rainfall vs. IMD Normal (${scopeTag})`;
      this.dom.chartSubtitle.textContent = `2022–2026 YTD ERA5 archive vs. climatological normal · ${regionSub} (mm)`;
    }

    this.chartComp.render({
      points: series,
      mode: this.state.chartMode,
      timeframe: tf,
      leadLabel: this.getLeadFieldLabel(),
      stats,
      isLoading: tf === 'daily' && this.dailyLoading && series.length === 0
    });
  }

  renderLiveKpi() {
    const stName = this.state.activeStationName;
    const live = this.liveStationsMap[stName];
    this.dom.kpiLiveLabel.textContent = `LIVE SELECTED (${stName.toUpperCase()})`;
    if (!live) {
      this.dom.kpiLiveValue.textContent = '—';
      this.dom.kpiLiveSub.textContent = 'Syncing Open-Meteo telemetry…';
      return;
    }
    this.dom.kpiLiveValue.textContent = `${live.tempC.toFixed(1)}°C`;
    this.dom.kpiLiveSub.textContent = `${wmoToLabel(live.weatherCode)} · ${Math.round(live.humidity)}% RH · ${Math.round(live.windKmh)} km/h`;
  }

  renderLiveSection() {
    let list = [];
    if (this.state.spatialMode === 'basins') {
      if (this.state.selectedState !== 'ALL') {
        const bObj = this.basinsMeta.basins.find((b) => b.name === this.state.selectedState);
        if (bObj) {
          list = bObj.stations.map((s) => ({
            name: bObj.name,
            station: s.station,
            reach: s.reach,
            lat: s.lat,
            lon: s.lon
          }));
        }
      } else {
        // Show one representative gauge per major CWC basin
        list = this.basinsMeta.basins.slice(0, 7).map((b) => {
          const g = b.stations[1] || b.stations[0];
          return { name: b.name, station: g.station, reach: b.name.split(' ')[0], lat: g.lat, lon: g.lon };
        });
      }
      const coreFallback = this.baselines.states
        .filter((s) => CORE_TELEMETRY_STATIONS.includes(s.station))
        .slice(0, 4);
      for (const c of coreFallback) {
        if (!list.some((item) => item.station === c.station)) list.push(c);
      }
    } else {
      list = this.baselines.states.filter((s) =>
        CORE_TELEMETRY_STATIONS.includes(s.station)
      );
      if (this.state.selectedState !== 'ALL') {
        const selObj = this.baselines.states.find((s) => s.name === this.state.selectedState);
        if (selObj && !list.some((s) => s.station === selObj.station)) {
          list.unshift(selObj);
        }
      }
    }

    if (this.state.customCity && !list.some((s) => s.station === this.state.customCity.station)) {
      list.unshift(this.state.customCity);
    }

    this.liveComp.render({
      stationsList: list,
      liveMap: this.liveStationsMap,
      activeStationName: this.state.activeStationName
    });
  }

  exportCsv() {
    if (this.state.tableView === 'basins') {
      const { rows } = this.computeMetricsForCollection('basins');
      const header = ['CWC_Code', 'River_Basin', 'Area_sqkm', 'Runoff_BCM', 'Catchment_Gauges', 'States_Covered', 'Timeframe', 'Baseline', 'Actual_mm', 'Forecast_mm', 'Departure_pct', 'Accuracy_pct', 'MAE_mm', 'RMSE_mm', 'Correlation_r'];
      const lines = [header.join(',')];
      for (const r of rows) {
        lines.push(
          [
            `"${r.bacode}"`,
            `"${r.name}"`,
            r.areaSqKm || '',
            r.runoffBcm !== null && r.runoffBcm !== undefined ? r.runoffBcm.toFixed(2) : '',
            `"${r.stationsLabel}"`,
            `"${r.states}"`,
            this.state.timeframe,
            `"${this.getLeadFieldLabel()}"`,
            r.actualTotal.toFixed(1),
            r.forecastTotal.toFixed(1),
            r.departurePct.toFixed(2),
            r.accuracyPct.toFixed(2),
            r.mae.toFixed(2),
            r.rmse.toFixed(2),
            r.corr.toFixed(2)
          ].join(',')
        );
      }
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `india-river-basins-${this.state.timeframe}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const { rows } = this.computeMetricsForCollection('states');
    const header = ['State/UT', 'Station', 'Timeframe', 'Baseline', 'Actual_mm', 'Forecast_mm', 'Departure_pct', 'Accuracy_pct', 'MAE_mm', 'RMSE_mm', 'Correlation_r'];
    const lines = [header.join(',')];
    for (const r of rows) {
      lines.push(
        [
          `"${r.name}"`,
          `"${r.station}"`,
          this.state.timeframe,
          `"${this.getLeadFieldLabel()}"`,
          r.actualTotal.toFixed(1),
          r.forecastTotal.toFixed(1),
          r.departurePct.toFixed(2),
          r.accuracyPct.toFixed(2),
          r.mae.toFixed(2),
          r.rmse.toFixed(2),
          r.corr.toFixed(2)
        ].join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `india-rainfall-${this.state.timeframe}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  exportDailyCsv() {
    const list = this.dailyTableComp.getFilteredRows();
    const scope =
      this.state.selectedState === 'ALL'
        ? this.state.spatialMode === 'basins'
          ? 'All-CWC-Basins-Mean'
          : 'All-India-Mean'
        : this.state.spatialMode === 'basins'
        ? `${this.state.selectedState}-Basin`
        : this.state.selectedState;
    const header = ['Scope', 'Date', 'Type', 'Actual_mm', 'Forecast_mm', 'Error_mm', 'Accuracy_pct', 'IMD_Intensity'];
    const lines = [header.join(',')];
    for (const d of list) {
      const err = d.isFuture ? '' : (d.forecast - d.actual).toFixed(1);
      let acc = '';
      if (!d.isFuture) {
        const denom = Math.max(d.actual, d.forecast, 1) + 4;
        acc = Math.max(0, Math.min(100, 100 - (Math.abs(d.forecast - d.actual) / denom) * 100)).toFixed(1);
      }
      const intensity = d.isFuture ? '7D Forecast' : getDailyRainIntensity(d.actual).label;
      lines.push(
        [
          `"${scope}"`,
          d.date,
          d.isFuture ? 'Forecast' : 'Verified',
          d.isFuture ? '' : d.actual.toFixed(1),
          d.forecast.toFixed(1),
          err,
          acc,
          `"${intensity}"`
        ].join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `india-daily-rainfall-${scope.toLowerCase().replace(/\s+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
}

const app = new IndiaRainfallAtlasApp();
app.start();

import {
  LEGEND_STOPS,
  formatMm,
  formatSignedPct,
  getDivergingColor,
  getImdCategory
} from '../utils/metrics.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const SMALL_UT_ANCHORS = new Set([
  'Delhi',
  'Chandigarh',
  'Lakshadweep',
  'Puducherry',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Goa'
]);

/**
 * Interactive SVG Choropleth Map supporting both 36 Indian States/UTs and 25 CWC River Basins.
 */
export class IndiaMapComponent {
  constructor({ svgEl, legendEl, calloutStateEl, calloutMetricsEl, calloutDeltaEl, calloutMetaEl, onSelectFeature }) {
    this.svgEl = svgEl;
    this.legendEl = legendEl;
    this.calloutStateEl = calloutStateEl;
    this.calloutMetricsEl = calloutMetricsEl;
    this.calloutDeltaEl = calloutDeltaEl;
    this.calloutMetaEl = calloutMetaEl;
    this.onSelectFeature = onSelectFeature;

    this.statesMapData = null;
    this.basinsMapData = null;
    this.spatialMode = 'states'; // 'states' | 'basins'
    this.metricsByName = {};
    this.selectedName = 'ALL';
    this.hoveredName = null;

    this.statesLayer = null;
    this.basinsLayer = null;
    this.stateRefLayer = null;
    this.pathElements = { states: new Map(), basins: new Map() };
    this.markerElements = new Map();
    this.leaderLine = null;
    this.anchorDot = null;
  }

  init(statesMapData, basinsMapData) {
    this.statesMapData = statesMapData;
    this.basinsMapData = basinsMapData;
    this.svgEl.setAttribute('viewBox', statesMapData.viewBox);
    this.svgEl.innerHTML = '';

    // 1. States layer
    this.statesLayer = document.createElementNS(SVG_NS, 'g');
    this.statesLayer.setAttribute('class', 'states-layer');

    const markersGroup = document.createElementNS(SVG_NS, 'g');
    markersGroup.setAttribute('class', 'ut-markers-layer');

    for (const st of statesMapData.states) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', st.d);
      path.setAttribute('class', 'state-path');
      path.setAttribute('data-name', st.name);
      path.setAttribute('tabindex', '0');
      path.setAttribute('role', 'button');
      path.setAttribute('aria-label', `${st.name} rainfall metrics`);

      path.addEventListener('mouseenter', () => this.handleHover(st.name));
      path.addEventListener('mouseleave', () => this.handleHover(null));
      path.addEventListener('click', () => this.handleClick(st.name));
      path.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.handleClick(st.name);
        }
      });

      this.statesLayer.appendChild(path);
      this.pathElements.states.set(st.name, path);

      if (SMALL_UT_ANCHORS.has(st.name)) {
        const dot = document.createElementNS(SVG_NS, 'circle');
        dot.setAttribute('cx', st.cx);
        dot.setAttribute('cy', st.cy);
        dot.setAttribute('r', '4.2');
        dot.setAttribute('class', 'ut-marker');
        dot.setAttribute('data-name', st.name);
        dot.addEventListener('mouseenter', () => this.handleHover(st.name));
        dot.addEventListener('mouseleave', () => this.handleHover(null));
        dot.addEventListener('click', () => this.handleClick(st.name));
        markersGroup.appendChild(dot);
        this.markerElements.set(st.name, dot);
      }
    }
    this.statesLayer.appendChild(markersGroup);

    // 2. River Basins layer (+ subtle dotted state boundary overlay for geographic reference)
    this.basinsLayer = document.createElementNS(SVG_NS, 'g');
    this.basinsLayer.setAttribute('class', 'basins-layer is-hidden');

    if (basinsMapData && basinsMapData.basins) {
      for (const b of basinsMapData.basins) {
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', b.d);
        path.setAttribute('class', 'state-path basin-path');
        path.setAttribute('data-name', b.name);
        path.setAttribute('tabindex', '0');
        path.setAttribute('role', 'button');
        path.setAttribute('aria-label', `${b.name} river basin rainfall metrics`);

        path.addEventListener('mouseenter', () => this.handleHover(b.name));
        path.addEventListener('mouseleave', () => this.handleHover(null));
        path.addEventListener('click', () => this.handleClick(b.name));
        path.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            this.handleClick(b.name);
          }
        });

        this.basinsLayer.appendChild(path);
        this.pathElements.basins.set(b.name, path);
      }

      // Subtle dashed state reference outlines over basins
      this.stateRefLayer = document.createElementNS(SVG_NS, 'g');
      this.stateRefLayer.setAttribute('pointer-events', 'none');
      for (const st of statesMapData.states) {
        const ref = document.createElementNS(SVG_NS, 'path');
        ref.setAttribute('d', st.d);
        ref.setAttribute('fill', 'none');
        ref.setAttribute('stroke', 'rgba(20, 20, 19, 0.16)');
        ref.setAttribute('stroke-width', '0.55');
        ref.setAttribute('stroke-dasharray', '2,2');
        this.stateRefLayer.appendChild(ref);
      }
      this.basinsLayer.appendChild(this.stateRefLayer);
    }

    // Editorial annotation leader line pointing from focused state/basin to callout box
    this.leaderLine = document.createElementNS(SVG_NS, 'line');
    this.leaderLine.setAttribute('stroke', '#141413');
    this.leaderLine.setAttribute('stroke-width', '1.3');
    this.leaderLine.setAttribute('pointer-events', 'none');

    this.anchorDot = document.createElementNS(SVG_NS, 'circle');
    this.anchorDot.setAttribute('r', '3.5');
    this.anchorDot.setAttribute('fill', '#141413');
    this.anchorDot.setAttribute('pointer-events', 'none');

    this.svgEl.appendChild(this.statesLayer);
    this.svgEl.appendChild(this.basinsLayer);
    this.svgEl.appendChild(this.leaderLine);
    this.svgEl.appendChild(this.anchorDot);

    this.renderLegend();
  }

  renderLegend() {
    this.legendEl.innerHTML = LEGEND_STOPS.map(
      (stop) => `<span title="${stop.label}" style="background:${stop.color};"></span>`
    ).join('');
  }

  update(metricsByName, selectedName, spatialMode = 'states') {
    this.metricsByName = metricsByName;
    this.selectedName = selectedName;
    this.spatialMode = spatialMode;

    const isBasins = spatialMode === 'basins';
    this.statesLayer.classList.toggle('is-hidden', isBasins);
    this.basinsLayer.classList.toggle('is-hidden', !isBasins);

    const activeMap = isBasins ? this.pathElements.basins : this.pathElements.states;

    for (const [name, path] of activeMap.entries()) {
      const m = metricsByName[name];
      const fill = m ? getDivergingColor(m.departurePct) : '#DDD5C1';
      path.setAttribute('fill', fill);

      const isSelected = selectedName === name;
      const isDimmed = selectedName !== 'ALL' && !isSelected;
      path.classList.toggle('is-selected', isSelected);
      path.classList.toggle('is-dimmed', isDimmed);

      if (!isBasins) {
        const marker = this.markerElements.get(name);
        if (marker) {
          marker.setAttribute('fill', fill);
          marker.style.opacity = isDimmed ? '0.4' : '1';
        }
      }
    }

    this.updateCallout();
  }

  handleHover(name) {
    this.hoveredName = name;
    this.updateCallout();
  }

  handleClick(name) {
    const next = this.selectedName === name ? 'ALL' : name;
    this.onSelectFeature(next);
  }

  updateCallout() {
    const activeData = this.spatialMode === 'basins' ? this.basinsMapData : this.statesMapData;
    if (!activeData) return;

    const defaultName = this.spatialMode === 'basins' ? 'Ganga' : 'Maharashtra';
    const focusName =
      this.hoveredName ||
      (this.selectedName !== 'ALL' ? this.selectedName : defaultName);

    const items = this.spatialMode === 'basins' ? activeData.basins : activeData.states;
    const geom = items.find((s) => s.name === focusName);
    const m = this.metricsByName[focusName];

    const titleSuffix = this.spatialMode === 'basins' ? ' BASIN' : '';
    if (!geom || !m) {
      this.calloutStateEl.textContent = (focusName + titleSuffix).toUpperCase();
      this.calloutMetricsEl.textContent = 'Actual: — | Forecast: —';
      this.calloutDeltaEl.textContent = 'Awaiting telemetry';
      if (this.calloutMetaEl) this.calloutMetaEl.textContent = '';
      this.leaderLine.setAttribute('opacity', '0');
      this.anchorDot.setAttribute('opacity', '0');
      return;
    }

    this.calloutStateEl.textContent = (focusName + titleSuffix).toUpperCase();
    this.calloutMetricsEl.textContent = `Actual: ${formatMm(m.actualTotal)} | Forecast: ${formatMm(m.forecastTotal)}`;

    const cat = getImdCategory(m.departurePct);
    this.calloutDeltaEl.textContent = `${formatSignedPct(m.departurePct)} ${cat} · Acc ${m.accuracyPct.toFixed(1)}%`;
    this.calloutDeltaEl.className = `callout-delta ${
      m.departurePct >= 0 ? 'is-positive' : 'is-negative'
    }`;

    if (this.calloutMetaEl) {
      if (this.spatialMode === 'basins' && m.areaSqKm) {
        const runoffPart = m.runoffBcm !== null && m.runoffBcm !== undefined ? ` · Runoff: ${m.runoffBcm.toFixed(1)} BCM` : '';
        this.calloutMetaEl.textContent = `Area: ${Math.round(m.areaSqKm).toLocaleString('en-IN')} km²${runoffPart}`;
        this.calloutMetaEl.classList.remove('is-hidden');
      } else {
        this.calloutMetaEl.textContent = '';
        this.calloutMetaEl.classList.add('is-hidden');
      }
    }

    const targetX = activeData.width - 175;
    const targetY = activeData.height - 96;
    this.leaderLine.setAttribute('x1', String(geom.cx));
    this.leaderLine.setAttribute('y1', String(geom.cy));
    this.leaderLine.setAttribute('x2', String(targetX));
    this.leaderLine.setAttribute('y2', String(targetY));
    this.leaderLine.setAttribute('opacity', '0.85');

    this.anchorDot.setAttribute('cx', String(geom.cx));
    this.anchorDot.setAttribute('cy', String(geom.cy));
    this.anchorDot.setAttribute('opacity', '1');
  }
}

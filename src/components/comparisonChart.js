import { formatMm, formatSignedPct } from '../utils/metrics.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const W = 740;
const H = 300;
const PAD = { top: 34, right: 20, bottom: 40, left: 52 };

function el(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = text;
  return node;
}

function niceMax(val) {
  if (val <= 1) return 10;
  const pow = Math.pow(10, Math.floor(Math.log10(val)));
  const norm = val / pow;
  const nice = norm <= 1.2 ? 1.2 : norm <= 1.5 ? 1.5 : norm <= 2 ? 2 : norm <= 3 ? 3 : norm <= 5 ? 5 : norm <= 8 ? 8 : 10;
  return Math.ceil(nice * pow);
}

/**
 * Renders the FT / Our World in Data style Forecast vs. Actual SVG chart.
 */
export class ComparisonChartComponent {
  constructor({ svgEl, legendEl, tooltipEl, statsBarEl }) {
    this.svgEl = svgEl;
    this.legendEl = legendEl;
    this.tooltipEl = tooltipEl;
    this.statsBarEl = statsBarEl;
  }

  render({ points, mode, timeframe, leadLabel, stats, isLoading = false }) {
    this.svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`);
    this.svgEl.innerHTML = '';

    // SVG editorial diagonal hatch pattern for Forecast bars
    const defs = el('defs');
    const pattern = el('pattern', {
      id: 'forecastHatch',
      width: 6,
      height: 6,
      patternTransform: 'rotate(45 0 0)',
      patternUnits: 'userSpaceOnUse'
    });
    pattern.appendChild(el('rect', { width: 6, height: 6, fill: 'rgba(180, 106, 26, 0.08)' }));
    pattern.appendChild(el('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: '#9A5B13', 'stroke-width': 2 }));
    defs.appendChild(pattern);
    this.svgEl.appendChild(defs);

    const isUltraDense = (points?.length || 0) > 42;
    this.renderLegend(mode, timeframe, leadLabel, isUltraDense);
    this.renderStatsBar(stats, timeframe, points?.length || 0);

    if (isLoading && (!points || points.length === 0)) {
      this.svgEl.appendChild(
        el(
          'text',
          { x: W / 2, y: H / 2, 'text-anchor': 'middle', fill: '#68635A', 'font-family': 'IBM Plex Mono, monospace', 'font-size': 12 },
          'Syncing live 14-day model verification & 7-day forecast from Open-Meteo…'
        )
      );
      return;
    }

    if (!points || points.length === 0) {
      this.svgEl.appendChild(
        el('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', fill: '#68635A', 'font-size': 13 }, 'No precipitation observations available for this range.')
      );
      return;
    }

    const plotW = W - PAD.left - PAD.right;
    const plotH = H - PAD.top - PAD.bottom;

    if (mode === 'comparison') {
      this.drawComparisonChart(points, plotW, plotH, timeframe);
    } else if (mode === 'accuracy') {
      this.drawAccuracyChart(points, plotW, plotH);
    } else {
      this.drawErrorMarginChart(points, plotW, plotH);
    }
  }

  renderLegend(mode, timeframe, leadLabel, isUltraDense = false) {
    if (mode === 'comparison') {
      const futureItem =
        timeframe === 'daily'
          ? `<span class="legend-item"><span class="swatch-future"></span>Next 7D Live Forecast</span>`
          : '';
      const fcSwatch = isUltraDense
        ? `<span class="swatch-line" style="border-top-style:solid;"></span>${leadLabel} (mm)`
        : `<span class="swatch-forecast"></span>${leadLabel} (mm)<span class="legend-item" style="margin-left:12px;"><span class="swatch-line"></span>Forecast Trend</span>`;
      this.legendEl.innerHTML = `
        <span class="legend-item"><span class="swatch-actual"></span>Actual Rainfall (mm)</span>
        <span class="legend-item">${fcSwatch}</span>
        ${futureItem}
      `;
    } else if (mode === 'accuracy') {
      this.legendEl.innerHTML = `
        <span class="legend-item"><span style="width:14px;height:2.5px;background:#0F626A;display:inline-block;"></span>Forecast Skill Accuracy (%)</span>
        <span class="legend-item"><span class="swatch-line" style="border-color:#68635A;"></span>90% Target Threshold</span>
      `;
    } else {
      this.legendEl.innerHTML = `
        <span class="legend-item"><span style="width:12px;height:12px;background:#9A5B13;display:inline-block;"></span>Over-forecast (+mm)</span>
        <span class="legend-item"><span style="width:12px;height:12px;background:#0F4C81;display:inline-block;"></span>Under-forecast (−mm)</span>
      `;
    }
  }

  renderStatsBar(stats, timeframe, pointCount = 0) {
    const unitNote =
      timeframe === 'daily'
        ? `${pointCount} days in range`
        : timeframe === 'monsoon'
        ? 'Jun–Sep accumulation'
        : 'Annual accumulation';
    this.statsBarEl.innerHTML = `
      <span><strong>Window:</strong> ${unitNote}</span>
      <span><strong>Bias:</strong> ${formatSignedPct(stats.biasPct)}</span>
      <span><strong>MAE:</strong> ${stats.mae.toFixed(1)} mm</span>
      <span><strong>RMSE:</strong> ${stats.rmse.toFixed(1)} mm</span>
      <span><strong>Correlation r:</strong> ${stats.corr.toFixed(2)}</span>
    `;
  }

  drawComparisonChart(points, plotW, plotH, timeframe) {
    const rawMax = Math.max(
      ...points.map((p) => Math.max(p.actual ?? 0, p.forecast ?? 0)),
      5
    );
    const yMax = niceMax(rawMax * 1.12);
    const yScale = (v) => PAD.top + plotH - (Math.max(0, v) / yMax) * plotH;

    // Dotted horizontal gridlines & Y labels
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const val = (yMax / ticks) * i;
      const y = yScale(val);
      this.svgEl.appendChild(
        el('line', {
          x1: PAD.left,
          y1: y,
          x2: PAD.left + plotW,
          y2: y,
          stroke: i === 0 ? '#141413' : '#D6D1C4',
          'stroke-width': i === 0 ? 1.2 : 1,
          'stroke-dasharray': i === 0 ? 'none' : '2,3'
        })
      );
      this.svgEl.appendChild(
        el(
          'text',
          {
            x: PAD.left - 8,
            y: y + 3.5,
            'text-anchor': 'end',
            fill: '#68635A',
            'font-family': 'IBM Plex Mono, monospace',
            'font-size': 10.5
          },
          i === ticks ? `${Math.round(val)} mm` : String(Math.round(val))
        )
      );
    }

    const n = points.length;
    const slotW = plotW / n;
    const dense = n > 10;
    const ultraDense = n > 42;
    const barGap = dense ? 1.5 : 6;
    const pairWidth = Math.min(dense ? slotW * 0.82 : 112, slotW * 0.72);
    const singleBarW = Math.max(2, (pairWidth - barGap) / 2);

    const trendPts = [];
    let todayDividerX = null;

    const crosshair = el('line', {
      x1: 0,
      y1: PAD.top,
      x2: 0,
      y2: PAD.top + plotH,
      stroke: '#141413',
      'stroke-width': 1,
      'stroke-dasharray': '3,3',
      opacity: 0,
      'pointer-events': 'none'
    });

    const monthLabelsShown = new Set();

    points.forEach((p, idx) => {
      const cx = PAD.left + slotW * (idx + 0.5);

      if (p.isFuture && todayDividerX === null && idx > 0) {
        todayDividerX = PAD.left + slotW * idx;
      }

      if (p.isFuture) {
        const fw = Math.max(2, Math.min(singleBarW * 1.4, slotW * 0.65));
        const fy = yScale(p.forecast);
        const fh = Math.max(0, PAD.top + plotH - fy);
        this.svgEl.appendChild(
          el('rect', {
            x: cx - fw / 2,
            y: fy,
            width: fw,
            height: fh,
            fill: 'rgba(15, 76, 129, 0.2)',
            stroke: '#0F4C81',
            'stroke-width': ultraDense ? 0.8 : 1.2,
            'stroke-dasharray': '3,2'
          })
        );
      } else if (ultraDense) {
        // High-density daily spikes for Actual + continuous forecast line
        const barW = Math.max(1.2, slotW * 0.62);
        const ay = yScale(p.actual);
        const ah = Math.max(0, PAD.top + plotH - ay);
        if (ah > 0.2) {
          this.svgEl.appendChild(
            el('rect', {
              x: cx - barW / 2,
              y: ay,
              width: barW,
              height: ah,
              fill: '#0F4C81',
              opacity: 0.88
            })
          );
        }
        const fy = yScale(p.forecast);
        trendPts.push([cx, fy]);
      } else {
        const xAct = cx - pairWidth / 2;
        const xFc = xAct + singleBarW + barGap;

        const ay = yScale(p.actual);
        const ah = Math.max(0, PAD.top + plotH - ay);
        this.svgEl.appendChild(
          el('rect', {
            x: xAct,
            y: ay,
            width: singleBarW,
            height: ah,
            fill: '#0F4C81'
          })
        );

        const fy = yScale(p.forecast);
        const fh = Math.max(0, PAD.top + plotH - fy);
        this.svgEl.appendChild(
          el('rect', {
            x: xFc,
            y: fy,
            width: singleBarW,
            height: fh,
            fill: 'url(#forecastHatch)',
            stroke: '#9A5B13',
            'stroke-width': 1.2
          })
        );

        trendPts.push([xFc + singleBarW / 2, fy]);

        if (!dense) {
          this.svgEl.appendChild(
            el(
              'text',
              {
                x: xAct + singleBarW / 2,
                y: Math.max(16, ay - 7),
                'text-anchor': 'middle',
                fill: '#141413',
                stroke: '#FAF8F3',
                'stroke-width': 4,
                'paint-order': 'stroke',
                'font-family': 'IBM Plex Mono, monospace',
                'font-size': 10.5,
                'font-weight': 600
              },
              p.actual.toFixed(1)
            )
          );
          this.svgEl.appendChild(
            el(
              'text',
              {
                x: xFc + singleBarW / 2,
                y: Math.max(16, fy - 8),
                'text-anchor': 'middle',
                fill: '#9A5B13',
                stroke: '#FAF8F3',
                'stroke-width': 4,
                'paint-order': 'stroke',
                'font-family': 'IBM Plex Mono, monospace',
                'font-size': 10.5,
                'font-weight': 600
              },
              p.forecast.toFixed(1)
            )
          );
        }
      }

      // Smart X-axis tick labels for dense or ultra-dense ranges
      let showTick = false;
      let tickText = p.label;
      if (!dense) {
        showTick = true;
      } else if (!ultraDense) {
        const step = n > 24 ? 3 : 2;
        showTick = (idx % step === 0 && n - 1 - idx >= 2) || idx === n - 1;
      } else if (p.date) {
        const ym = p.date.slice(0, 7);
        if (!monthLabelsShown.has(ym)) {
          monthLabelsShown.add(ym);
          showTick = true;
          const mIdx = Number(p.date.slice(5, 7)) - 1;
          const mNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
          tickText = mNames[mIdx] || p.label;
        }
      }

      if (showTick) {
        this.svgEl.appendChild(
          el(
            'text',
            {
              x: cx,
              y: PAD.top + plotH + 17,
              'text-anchor': ultraDense ? 'start' : 'middle',
              fill: p.isFuture ? '#0F4C81' : '#3D3A34',
              'font-family': 'IBM Plex Sans, sans-serif',
              'font-size': dense ? 10 : 12,
              'font-weight': p.isFuture ? 600 : 500
            },
            tickText
          )
        );
      }
    });

    if (trendPts.length >= 2) {
      const d = trendPts
        .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`)
        .join(' ');
      this.svgEl.appendChild(
        el('path', {
          d,
          fill: 'none',
          stroke: '#9A5B13',
          'stroke-width': ultraDense ? 1.5 : 2,
          'stroke-dasharray': ultraDense ? 'none' : '3,4',
          opacity: ultraDense ? 0.85 : 1
        })
      );
      if (!ultraDense) {
        trendPts.forEach(([x, y]) => {
          this.svgEl.appendChild(el('circle', { cx: x, cy: y, r: 2.5, fill: '#9A5B13' }));
        });
      }
    }

    if (todayDividerX !== null && timeframe === 'daily') {
      const nearRightEdge = todayDividerX > PAD.left + plotW - 110;
      this.svgEl.appendChild(
        el('line', {
          x1: todayDividerX,
          y1: PAD.top - 6,
          x2: todayDividerX,
          y2: PAD.top + plotH,
          stroke: '#141413',
          'stroke-width': 1,
          'stroke-dasharray': '4,3'
        })
      );
      this.svgEl.appendChild(
        el(
          'text',
          {
            x: nearRightEdge ? todayDividerX - 6 : todayDividerX + 5,
            y: PAD.top + 8,
            'text-anchor': nearRightEdge ? 'end' : 'start',
            fill: '#141413',
            'font-family': 'IBM Plex Mono, monospace',
            'font-size': 9.5,
            'font-weight': 600
          },
          nearRightEdge ? '7D LIVE →' : 'LIVE 7D OUTLOOK →'
        )
      );
    }

    this.svgEl.appendChild(crosshair);
    this.attachHoverTargets(points, plotW, plotH, slotW, crosshair);
  }

  drawAccuracyChart(points, plotW, plotH) {
    const verified = points.filter((p) => !p.isFuture);
    if (!verified.length) return;

    const yScale = (pct) => PAD.top + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH;

    [0, 25, 50, 75, 90, 100].forEach((val) => {
      const y = yScale(val);
      const isTarget = val === 90;
      this.svgEl.appendChild(
        el('line', {
          x1: PAD.left,
          y1: y,
          x2: PAD.left + plotW,
          y2: y,
          stroke: val === 0 ? '#141413' : isTarget ? '#68635A' : '#D6D1C4',
          'stroke-width': val === 0 ? 1.2 : 1,
          'stroke-dasharray': val === 0 ? 'none' : isTarget ? '4,3' : '2,3'
        })
      );
      this.svgEl.appendChild(
        el(
          'text',
          {
            x: PAD.left - 8,
            y: y + 3.5,
            'text-anchor': 'end',
            fill: isTarget ? '#141413' : '#68635A',
            'font-family': 'IBM Plex Mono, monospace',
            'font-size': 10.5
          },
          `${val}%`
        )
      );
    });

    const n = verified.length;
    const slotW = plotW / n;
    const dense = n > 10;
    const ultraDense = n > 42;

    const pts = verified.map((p, idx) => {
      const x = PAD.left + slotW * (idx + 0.5);
      const acc = this.pointAccuracy(p);
      return { x, y: yScale(acc), acc, p, idx };
    });

    const pathD = pts
      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
      .join(' ');
    this.svgEl.appendChild(
      el('path', { d: pathD, fill: 'none', stroke: '#0F626A', 'stroke-width': ultraDense ? 1.7 : 2.5 })
    );

    const crosshair = el('line', {
      x1: 0,
      y1: PAD.top,
      x2: 0,
      y2: PAD.top + plotH,
      stroke: '#141413',
      'stroke-width': 1,
      'stroke-dasharray': '3,3',
      opacity: 0,
      'pointer-events': 'none'
    });
    this.svgEl.appendChild(crosshair);

    const monthLabelsShown = new Set();
    const mNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    pts.forEach(({ x, y, acc, p, idx }) => {
      if (!ultraDense) {
        this.svgEl.appendChild(
          el('circle', { cx: x, cy: y, r: dense ? 3 : 4.2, fill: '#0F626A', stroke: '#FAF8F3', 'stroke-width': 1.2 })
        );
      }
      if (!dense) {
        this.svgEl.appendChild(
          el(
            'text',
            {
              x,
              y: Math.max(16, y - 10),
              'text-anchor': 'middle',
              fill: '#0F626A',
              stroke: '#FAF8F3',
              'stroke-width': 4,
              'paint-order': 'stroke',
              'font-family': 'IBM Plex Mono, monospace',
              'font-size': 11,
              'font-weight': 600
            },
            `${acc.toFixed(1)}%`
          )
        );
      }
      let showTick = false;
      let tickText = p.label;
      if (!dense) showTick = true;
      else if (!ultraDense) {
        const step = n > 24 ? 3 : 2;
        showTick = (idx % step === 0 && n - 1 - idx >= 2) || idx === n - 1;
      } else if (p.date) {
        const ym = p.date.slice(0, 7);
        if (!monthLabelsShown.has(ym)) {
          monthLabelsShown.add(ym);
          showTick = true;
          tickText = mNames[Number(p.date.slice(5, 7)) - 1] || p.label;
        }
      }
      if (showTick) {
        this.svgEl.appendChild(
          el(
            'text',
            {
              x,
              y: PAD.top + plotH + 17,
              'text-anchor': ultraDense ? 'start' : 'middle',
              fill: '#3D3A34',
              'font-family': 'IBM Plex Sans, sans-serif',
              'font-size': dense ? 10 : 12
            },
            tickText
          )
        );
      }
    });

    this.attachHoverTargets(verified, plotW, plotH, slotW, crosshair);
  }

  drawErrorMarginChart(points, plotW, plotH) {
    const verified = points.filter((p) => !p.isFuture);
    if (!verified.length) return;

    const errors = verified.map((p) => (p.forecast ?? 0) - (p.actual ?? 0));
    const maxAbs = niceMax(Math.max(...errors.map((e) => Math.abs(e)), 5) * 1.15);
    const midY = PAD.top + plotH / 2;
    const halfH = plotH / 2;
    const yScale = (e) => midY - (e / maxAbs) * halfH;

    [-maxAbs, -maxAbs / 2, 0, maxAbs / 2, maxAbs].forEach((val) => {
      const y = yScale(val);
      this.svgEl.appendChild(
        el('line', {
          x1: PAD.left,
          y1: y,
          x2: PAD.left + plotW,
          y2: y,
          stroke: val === 0 ? '#141413' : '#D6D1C4',
          'stroke-width': val === 0 ? 1.2 : 1,
          'stroke-dasharray': val === 0 ? 'none' : '2,3'
        })
      );
      this.svgEl.appendChild(
        el(
          'text',
          {
            x: PAD.left - 8,
            y: y + 3.5,
            'text-anchor': 'end',
            fill: '#68635A',
            'font-family': 'IBM Plex Mono, monospace',
            'font-size': 10.5
          },
          `${val > 0 ? '+' : ''}${Math.round(val)}`
        )
      );
    });

    const n = verified.length;
    const slotW = plotW / n;
    const dense = n > 10;
    const ultraDense = n > 42;
    const barW = Math.max(1.2, Math.min(dense ? slotW * 0.65 : 54, slotW * 0.56));

    const crosshair = el('line', {
      x1: 0,
      y1: PAD.top,
      x2: 0,
      y2: PAD.top + plotH,
      stroke: '#141413',
      'stroke-width': 1,
      'stroke-dasharray': '3,3',
      opacity: 0,
      'pointer-events': 'none'
    });

    const monthLabelsShown = new Set();
    const mNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    verified.forEach((p, idx) => {
      const cx = PAD.left + slotW * (idx + 0.5);
      const err = (p.forecast ?? 0) - (p.actual ?? 0);
      const yVal = yScale(err);
      const rectY = err >= 0 ? yVal : midY;
      const rectH = Math.max(ultraDense ? 0.4 : 1.5, Math.abs(yVal - midY));

      this.svgEl.appendChild(
        el('rect', {
          x: cx - barW / 2,
          y: rectY,
          width: barW,
          height: rectH,
          fill: err >= 0 ? '#9A5B13' : '#0F4C81'
        })
      );

      if (!dense) {
        this.svgEl.appendChild(
          el(
            'text',
            {
              x: cx,
              y: err >= 0 ? rectY - 5 : rectY + rectH + 12,
              'text-anchor': 'middle',
              fill: err >= 0 ? '#9A5B13' : '#0F4C81',
              'font-family': 'IBM Plex Mono, monospace',
              'font-size': 10.5,
              'font-weight': 600
            },
            `${err >= 0 ? '+' : '−'}${Math.abs(err).toFixed(1)}`
          )
        );
      }

      let showTick = false;
      let tickText = p.label;
      if (!dense) showTick = true;
      else if (!ultraDense) {
        const step = n > 24 ? 3 : 2;
        showTick = (idx % step === 0 && n - 1 - idx >= 2) || idx === n - 1;
      } else if (p.date) {
        const ym = p.date.slice(0, 7);
        if (!monthLabelsShown.has(ym)) {
          monthLabelsShown.add(ym);
          showTick = true;
          tickText = mNames[Number(p.date.slice(5, 7)) - 1] || p.label;
        }
      }
      if (showTick) {
        this.svgEl.appendChild(
          el(
            'text',
            {
              x: cx,
              y: PAD.top + plotH + 17,
              'text-anchor': ultraDense ? 'start' : 'middle',
              fill: '#3D3A34',
              'font-family': 'IBM Plex Sans, sans-serif',
              'font-size': dense ? 10 : 12
            },
            tickText
          )
        );
      }
    });

    this.svgEl.appendChild(crosshair);
    this.attachHoverTargets(verified, plotW, plotH, slotW, crosshair);
  }

  pointAccuracy(p) {
    const a = p.actual ?? 0;
    const f = p.forecast ?? 0;
    const err = Math.abs(f - a);
    const denom = Math.max(a, f, 1) + 4;
    return Math.max(0, Math.min(100, 100 - (err / denom) * 100));
  }

  attachHoverTargets(points, plotW, plotH, slotW, crosshair) {
    points.forEach((p, idx) => {
      const x = PAD.left + slotW * idx;
      const cx = x + slotW / 2;
      const hit = el('rect', {
        x,
        y: PAD.top,
        width: slotW,
        height: plotH,
        fill: 'transparent',
        cursor: 'crosshair'
      });

      hit.addEventListener('mouseenter', () => {
        crosshair.setAttribute('x1', cx);
        crosshair.setAttribute('x2', cx);
        crosshair.setAttribute('opacity', '0.75');

        if (p.isFuture) {
          this.tooltipEl.innerHTML = `
            <div><strong>${p.date || p.label} (Outlook)</strong></div>
            <div>Forecast: ${formatMm(p.forecast)}</div>
            <div>Rain Prob: ${p.probPct ?? 0}%</div>
          `;
        } else {
          const err = (p.forecast ?? 0) - (p.actual ?? 0);
          const acc = this.pointAccuracy(p);
          this.tooltipEl.innerHTML = `
            <div><strong>${p.date || p.label}</strong></div>
            <div>Actual: ${formatMm(p.actual)}</div>
            <div>Forecast: ${formatMm(p.forecast)}</div>
            <div>Error: ${err >= 0 ? '+' : '−'}${Math.abs(err).toFixed(1)} mm · Acc ${acc.toFixed(1)}%</div>
          `;
        }
        this.tooltipEl.classList.remove('is-hidden');
      });

      hit.addEventListener('mouseleave', () => {
        crosshair.setAttribute('opacity', '0');
        this.tooltipEl.classList.add('is-hidden');
      });

      this.svgEl.appendChild(hit);
    });
  }
}

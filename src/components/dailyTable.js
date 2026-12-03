import { formatMm, getDailyRainIntensity } from '../utils/metrics.js';

function formatDayLabel(dateStr) {
  try {
    const dt = new Date(dateStr + 'T00:00:00+05:30');
    const wd = new Intl.DateTimeFormat('en-IN', { weekday: 'short' }).format(dt);
    return `${dateStr} (${wd})`;
  } catch {
    return dateStr;
  }
}

/**
 * Renders the searchable, month-filterable Every-Day Rainfall Data Log table.
 */
export class DailyTableComponent {
  constructor({ tbodyEl, monthFilterEl, rainyOnlyEl, sortOrderBtn }) {
    this.tbodyEl = tbodyEl;
    this.monthFilterEl = monthFilterEl;
    this.rainyOnlyEl = rainyOnlyEl;
    this.sortOrderBtn = sortOrderBtn;

    this.monthFilter = 'ALL';
    this.rainyOnly = false;
    this.newestFirst = true;
    this.rows = [];

    this.bindEvents();
  }

  bindEvents() {
    this.monthFilterEl.addEventListener('change', (e) => {
      this.monthFilter = e.target.value;
      this.renderRows();
    });
    this.rainyOnlyEl.addEventListener('change', (e) => {
      this.rainyOnly = e.target.checked;
      this.renderRows();
    });
    this.sortOrderBtn.addEventListener('click', () => {
      this.newestFirst = !this.newestFirst;
      this.sortOrderBtn.textContent = this.newestFirst ? 'Newest ↓' : 'Oldest ↑';
      this.renderRows();
    });
  }

  setData(daysList) {
    this.rows = daysList || [];
    if (
      this.monthFilter !== 'ALL' &&
      this.monthFilter !== 'FUTURE' &&
      !this.rows.some((d) => d.date.startsWith(this.monthFilter))
    ) {
      this.monthFilter = 'ALL';
      this.monthFilterEl.value = 'ALL';
    }
    this.renderRows();
  }

  getFilteredRows() {
    const filtered = this.rows.filter((d) => {
      if (this.monthFilter === 'FUTURE' && !d.isFuture) return false;
      if (this.monthFilter !== 'ALL' && this.monthFilter !== 'FUTURE') {
        if (!d.date.startsWith(this.monthFilter)) return false;
      }
      if (this.rainyOnly) {
        const act = d.actual ?? 0;
        const fc = d.forecast ?? 0;
        if (act < 0.1 && fc < 0.1) return false;
      }
      return true;
    });

    return this.newestFirst ? [...filtered].reverse() : filtered;
  }

  renderRows() {
    const list = this.getFilteredRows();
    this.tbodyEl.innerHTML = '';

    if (list.length === 0) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td colspan="6" style="text-align:center;color:#68635A;padding:18px 8px;">No daily rainfall rows match this filter.</td>`;
      this.tbodyEl.appendChild(tr);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const d of list) {
      const tr = document.createElement('tr');
      if (d.isFuture) tr.classList.add('is-future-row');

      const actText = d.isFuture ? '—' : formatMm(d.actual);
      const fcText = formatMm(d.forecast);

      let errText = '—';
      let errClass = '';
      let accText = '—';
      if (!d.isFuture) {
        const err = d.forecast - d.actual;
        errText = `${err > 0.05 ? '+' : err < -0.05 ? '−' : ''}${Math.abs(err).toFixed(1)} mm`;
        errClass = err > 0.05 ? 'is-ochre' : err < -0.05 ? 'is-blue' : '';
        const denom = Math.max(d.actual, d.forecast, 1) + 4;
        const acc = Math.max(0, Math.min(100, 100 - (Math.abs(err) / denom) * 100));
        accText = `${acc.toFixed(1)}%`;
      } else if (Number.isFinite(d.probPct)) {
        accText = `${d.probPct}% prob`;
      }

      const intensity = d.isFuture
        ? { label: '7D Forecast', level: 'outlook' }
        : getDailyRainIntensity(d.actual);

      tr.innerHTML = `
        <td class="mono-cell">${formatDayLabel(d.date)}</td>
        <td class="num">${actText}</td>
        <td class="num">${fcText}</td>
        <td class="num ${errClass}">${errText}</td>
        <td class="num">${accText}</td>
        <td><span class="intensity-tag level-${intensity.level}">${intensity.label}</span></td>
      `;
      frag.appendChild(tr);
    }

    this.tbodyEl.appendChild(frag);
  }
}

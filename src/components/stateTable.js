import { formatMm, formatSignedPct } from '../utils/metrics.js';

/**
 * Renders the sortable, searchable State Departure & Accuracy table with diverging bars.
 */
export class StateTableComponent {
  constructor({ tbodyEl, tableEl, onSelectState }) {
    this.tbodyEl = tbodyEl;
    this.tableEl = tableEl;
    this.onSelectState = onSelectState;

    this.sortKey = 'departure';
    this.sortDir = 'desc';
    this.filterQuery = '';

    this.bindHeaders();
  }

  bindHeaders() {
    const headers = this.tableEl.querySelectorAll('th.sortable');
    headers.forEach((th) => {
      th.addEventListener('click', () => {
        const key = th.getAttribute('data-sort');
        if (this.sortKey === key) {
          this.sortDir = this.sortDir === 'desc' ? 'asc' : 'desc';
        } else {
          this.sortKey = key;
          this.sortDir = key === 'name' ? 'asc' : 'desc';
        }
        if (this.lastData) {
          this.render(this.lastData.rows, this.lastData.selectedState);
        }
      });
    });
  }

  setFilter(query) {
    this.filterQuery = query.trim().toLowerCase();
    if (this.lastData) {
      this.render(this.lastData.rows, this.lastData.selectedState);
    }
  }

  render(rows, selectedState) {
    this.lastData = { rows, selectedState };

    const filtered = rows.filter((r) =>
      r.name.toLowerCase().includes(this.filterQuery) ||
      r.station.toLowerCase().includes(this.filterQuery)
    );

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      if (this.sortKey === 'name') {
        cmp = a.name.localeCompare(b.name);
      } else if (this.sortKey === 'actual') {
        cmp = a.actualTotal - b.actualTotal;
      } else if (this.sortKey === 'forecast') {
        cmp = a.forecastTotal - b.forecastTotal;
      } else if (this.sortKey === 'accuracy') {
        cmp = a.accuracyPct - b.accuracyPct;
      } else {
        cmp = a.departurePct - b.departurePct;
      }
      return this.sortDir === 'asc' ? cmp : -cmp;
    });

    this.tbodyEl.innerHTML = '';

    for (const row of sorted) {
      const tr = document.createElement('tr');
      if (row.name === selectedState) {
        tr.classList.add('is-selected-row');
      }
      tr.addEventListener('click', () => {
        const next = selectedState === row.name ? 'ALL' : row.name;
        this.onSelectState(next);
      });

      const pctClamped = Math.max(-60, Math.min(60, row.departurePct));
      const barWidthPct = (Math.abs(pctClamped) / 60) * 50;
      const isPos = row.departurePct >= 0;
      const barStyle = isPos
        ? `left: 50%; width: ${barWidthPct.toFixed(1)}%; background: #0F626A;`
        : `left: ${(50 - barWidthPct).toFixed(1)}%; width: ${barWidthPct.toFixed(1)}%; background: #991B1B;`;

      tr.innerHTML = `
        <td>${row.name}</td>
        <td class="num">${formatMm(row.actualTotal)}</td>
        <td class="num">${formatMm(row.forecastTotal)}</td>
        <td class="num">${row.accuracyPct.toFixed(1)}%</td>
        <td>
          <div class="div-bar-cell">
            <div class="div-bar-track" aria-hidden="true">
              <div class="div-bar-zero"></div>
              <div class="div-bar-fill" style="${barStyle}"></div>
            </div>
            <span class="div-bar-label ${isPos ? 'is-pos' : 'is-neg'}">${formatSignedPct(row.departurePct)}</span>
          </div>
        </td>
      `;
      this.tbodyEl.appendChild(tr);
    }
  }
}

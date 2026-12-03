import { formatMm, formatSignedPct } from '../utils/metrics.js';

/**
 * Renders the sortable, searchable CWC River Basins performance table with diverging bars.
 */
export class BasinTableComponent {
  constructor({ tbodyEl, tableEl, onSelectBasin }) {
    this.tbodyEl = tbodyEl;
    this.tableEl = tableEl;
    this.onSelectBasin = onSelectBasin;

    this.sortKey = 'area';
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
          this.render(this.lastData.rows, this.lastData.selectedBasin);
        }
      });
    });
  }

  setFilter(query) {
    this.filterQuery = query.trim().toLowerCase();
    if (this.lastData) {
      this.render(this.lastData.rows, this.lastData.selectedBasin);
    }
  }

  render(rows, selectedBasin) {
    this.lastData = { rows, selectedBasin };

    const filtered = rows.filter(
      (r) =>
        r.name.toLowerCase().includes(this.filterQuery) ||
        (r.states && r.states.toLowerCase().includes(this.filterQuery)) ||
        (r.bacode && r.bacode.toLowerCase().includes(this.filterQuery))
    );

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      if (this.sortKey === 'name') cmp = a.name.localeCompare(b.name);
      else if (this.sortKey === 'area') cmp = (a.areaSqKm || 0) - (b.areaSqKm || 0);
      else if (this.sortKey === 'runoff') cmp = (a.runoffBcm ?? -1) - (b.runoffBcm ?? -1);
      else if (this.sortKey === 'actual') cmp = a.actualTotal - b.actualTotal;
      else if (this.sortKey === 'forecast') cmp = a.forecastTotal - b.forecastTotal;
      else if (this.sortKey === 'accuracy') cmp = a.accuracyPct - b.accuracyPct;
      else cmp = a.departurePct - b.departurePct;
      return this.sortDir === 'asc' ? cmp : -cmp;
    });

    this.tbodyEl.innerHTML = '';

    for (const row of sorted) {
      const tr = document.createElement('tr');
      if (row.name === selectedBasin) {
        tr.classList.add('is-selected-row');
      }
      tr.title = `States: ${row.states}`;
      tr.addEventListener('click', () => {
        const next = selectedBasin === row.name ? 'ALL' : row.name;
        this.onSelectBasin(next);
      });

      const pctClamped = Math.max(-60, Math.min(60, row.departurePct));
      const barWidthPct = (Math.abs(pctClamped) / 60) * 50;
      const isPos = row.departurePct >= 0;
      const barStyle = isPos
        ? `left: 50%; width: ${barWidthPct.toFixed(1)}%; background: #0F626A;`
        : `left: ${(50 - barWidthPct).toFixed(1)}%; width: ${barWidthPct.toFixed(1)}%; background: #991B1B;`;

      const areaTxt = row.areaSqKm ? Math.round(row.areaSqKm).toLocaleString('en-IN') : '—';
      const runoffTxt = row.runoffBcm !== null && row.runoffBcm !== undefined ? row.runoffBcm.toFixed(1) : '—';

      tr.innerHTML = `
        <td>
          <strong>${row.name}</strong>
          <span class="basin-sub-states">${row.stationsLabel}</span>
        </td>
        <td class="num">${areaTxt}</td>
        <td class="num">${runoffTxt}</td>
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

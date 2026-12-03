import { wmoToLabel } from '../utils/metrics.js';

function shortDayName(dateStr) {
  try {
    const dt = new Date(dateStr + 'T00:00:00+05:30');
    return new Intl.DateTimeFormat('en-IN', { weekday: 'short' }).format(dt);
  } catch {
    return dateStr.slice(5);
  }
}

/**
 * Renders the Live Station Telemetry table and 7-day station outlook strip.
 */
export class LiveWeatherComponent {
  constructor({ tbodyEl, outlookGridEl, stripTitleEl, stripMetaEl, onSelectStation }) {
    this.tbodyEl = tbodyEl;
    this.outlookGridEl = outlookGridEl;
    this.stripTitleEl = stripTitleEl;
    this.stripMetaEl = stripMetaEl;
    this.onSelectStation = onSelectStation;
  }

  render({ stationsList, liveMap, activeStationName }) {
    this.tbodyEl.innerHTML = '';

    for (const item of stationsList) {
      const live = liveMap[item.station];
      const tr = document.createElement('tr');
      if (item.station === activeStationName) {
        tr.classList.add('is-active-station');
      }
      tr.setAttribute('tabindex', '0');
      tr.addEventListener('click', () => this.onSelectStation(item));
      tr.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.onSelectStation(item);
        }
      });

      if (!live) {
        tr.innerHTML = `
          <td>${item.station}</td>
          <td class="num">—</td>
          <td>Loading…</td>
          <td class="num">—</td>
          <td class="num">—</td>
        `;
      } else {
        const reachBadge = item.reach ? `<span class="reach-tag">${item.reach}</span>` : '';
        tr.innerHTML = `
          <td><strong>${live.station}</strong>${reachBadge}</td>
          <td class="num">${live.tempC.toFixed(1)}°C</td>
          <td>${wmoToLabel(live.weatherCode)}</td>
          <td class="num">${live.rain24hMm.toFixed(1)} mm</td>
          <td class="num">${Math.round(live.humidity)}% · ${Math.round(live.windKmh)} km/h</td>
        `;
      }
      this.tbodyEl.appendChild(tr);
    }

    const activeLive = liveMap[activeStationName];
    this.renderOutlook(activeStationName, activeLive);
  }

  renderOutlook(stationName, live) {
    this.stripTitleEl.textContent = `7-DAY LIVE OUTLOOK · ${stationName.toUpperCase()}`;

    if (!live || !live.outlook || live.outlook.length === 0) {
      this.stripMetaEl.textContent = 'Awaiting Open-Meteo 7-day forecast…';
      this.outlookGridEl.innerHTML = '';
      return;
    }

    this.stripMetaEl.textContent = `Pressure ${Math.round(live.pressureHpa)} hPa · Current rain ${live.currentRainMm.toFixed(1)} mm`;
    this.outlookGridEl.innerHTML = live.outlook
      .map(
        (day, i) => `
          <div class="outlook-day">
            <div class="outlook-day-name">${i === 0 ? 'Today' : shortDayName(day.date)}</div>
            <div class="outlook-rain">${day.rainMm.toFixed(1)} mm</div>
            <div class="outlook-prob">${day.probPct}% prob</div>
            <div class="outlook-temp">${Math.round(day.tempMax)}° / ${Math.round(day.tempMin)}°</div>
          </div>
        `
      )
      .join('');
  }
}

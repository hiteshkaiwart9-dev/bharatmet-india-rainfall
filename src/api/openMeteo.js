/**
 * Open-Meteo live telemetry, Previous-Runs (24h/72h forecast vs. actual),
 * and Indian city geocoding client with in-memory + localStorage caching.
 */

const CACHE_PREFIX = 'bharatmet_v1_';
const LIVE_TTL_MS = 10 * 60 * 1000; // 10 minutes

const memCache = new Map();

function readCache(key, ttlMs) {
  const fullKey = CACHE_PREFIX + key;
  const mem = memCache.get(fullKey);
  if (mem && Date.now() - mem.ts < ttlMs) {
    return mem.data;
  }
  try {
    const raw = localStorage.getItem(fullKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.ts < ttlMs) {
      memCache.set(fullKey, parsed);
      return parsed.data;
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
  return null;
}

function writeCache(key, data) {
  const fullKey = CACHE_PREFIX + key;
  const record = { ts: Date.now(), data };
  memCache.set(fullKey, record);
  try {
    localStorage.setItem(fullKey, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearLiveCache() {
  memCache.clear();
  try {
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith(CACHE_PREFIX)) localStorage.removeItem(k);
    });
  } catch {
    // Ignore
  }
}

/**
 * Fetches live current weather + 7-day forecast for an array of stations in batched Open-Meteo calls.
 * @param {Array<{name: string, station: string, lat: number, lon: number}>} stations
 */
export async function fetchLiveStations(stations, { bypassCache = false } = {}) {
  const key = 'stations_' + stations.map((s) => `${s.lat.toFixed(2)},${s.lon.toFixed(2)}`).join(';');
  if (!bypassCache) {
    const cached = readCache(key, LIVE_TTL_MS);
    if (cached) return cached;
  }

  const chunkSize = 12;
  const out = {};

  for (let i = 0; i < stations.length; i += chunkSize) {
    const chunk = stations.slice(i, i + chunkSize);
    const lats = chunk.map((s) => s.lat).join(',');
    const lons = chunk.map((s) => s.lon).join(',');
    const url =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${encodeURIComponent(lats)}` +
      `&longitude=${encodeURIComponent(lons)}` +
      `&current=temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m,surface_pressure` +
      `&daily=precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min,weather_code` +
      `&timezone=Asia%2FKolkata&past_days=1&forecast_days=7`;

    const res = await fetch(url);
    if (!res.ok) throw new Error(`Open-Meteo live error ${res.status}`);
    const payload = await res.json();
    const list = Array.isArray(payload) ? payload : [payload];

    chunk.forEach((st, idx) => {
      const entry = list[idx];
      if (!entry) return;
      const cur = entry.current || {};
      const daily = entry.daily || {};
      const times = daily.time || [];
      // First entry is yesterday (past_days=1), index 1 is today, followed by next 6 days
      const todayIdx = Math.min(1, Math.max(0, times.length - 1));
      const rain24h = Number(daily.precipitation_sum?.[todayIdx] ?? cur.precipitation ?? 0);

      const outlook = times.slice(todayIdx, todayIdx + 7).map((dateStr, j) => {
        const dIdx = todayIdx + j;
        return {
          date: dateStr,
          rainMm: Number(daily.precipitation_sum?.[dIdx] ?? 0),
          probPct: Number(daily.precipitation_probability_max?.[dIdx] ?? 0),
          tempMax: Number(daily.temperature_2m_max?.[dIdx] ?? 0),
          tempMin: Number(daily.temperature_2m_min?.[dIdx] ?? 0),
          weatherCode: Number(daily.weather_code?.[dIdx] ?? 0)
        };
      });

      out[st.station] = {
        station: st.station,
        state: st.name,
        lat: st.lat,
        lon: st.lon,
        tempC: Number(cur.temperature_2m ?? 0),
        humidity: Number(cur.relative_humidity_2m ?? 0),
        windKmh: Number(cur.wind_speed_10m ?? 0),
        pressureHpa: Number(cur.surface_pressure ?? 1013),
        currentRainMm: Number(cur.precipitation ?? 0),
        rain24hMm: Number(rain24h.toFixed(1)),
        weatherCode: Number(cur.weather_code ?? 0),
        updatedAt: cur.time || new Date().toISOString(),
        outlook
      };
    });
  }

  writeCache(key, out);
  return out;
}

/**
 * Fetches 14-day past Forecast vs. Actual (24h & 72h leads via Previous-Runs API)
 * plus 7-day upcoming live forecast for one or multiple coordinates (averaged when multiple).
 * @param {Array<{lat: number, lon: number}>} coords
 * @param {string} cacheKey
 */
export async function fetchDailyVerification(coords, cacheKey, { bypassCache = false } = {}) {
  const key = 'daily_' + cacheKey;
  if (!bypassCache) {
    const cached = readCache(key, LIVE_TTL_MS);
    if (cached) return cached;
  }

  const lats = coords.map((c) => c.lat).join(',');
  const lons = coords.map((c) => c.lon).join(',');

  const prevUrl =
    `https://previous-runs-api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(lats)}` +
    `&longitude=${encodeURIComponent(lons)}` +
    `&hourly=precipitation,precipitation_previous_day1,precipitation_previous_day3` +
    `&timezone=Asia%2FKolkata&past_days=14&forecast_days=1`;

  const fwdUrl =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(lats)}` +
    `&longitude=${encodeURIComponent(lons)}` +
    `&daily=precipitation_sum,precipitation_probability_max` +
    `&timezone=Asia%2FKolkata&past_days=0&forecast_days=7`;

  const [prevRes, fwdRes] = await Promise.all([fetch(prevUrl), fetch(fwdUrl)]);
  if (!prevRes.ok) throw new Error(`Previous-Runs API error ${prevRes.status}`);
  if (!fwdRes.ok) throw new Error(`Forecast API error ${fwdRes.status}`);

  const prevRaw = await prevRes.json();
  const fwdRaw = await fwdRes.json();

  const prevList = Array.isArray(prevRaw) ? prevRaw : [prevRaw];
  const fwdList = Array.isArray(fwdRaw) ? fwdRaw : [fwdRaw];

  const byDay = new Map();
  const count = prevList.length || 1;

  for (const entry of prevList) {
    const h = entry.hourly || {};
    const times = h.time || [];
    const act = h.precipitation || [];
    const f1 = h.precipitation_previous_day1 || [];
    const f3 = h.precipitation_previous_day3 || [];

    for (let i = 0; i < times.length; i++) {
      const ymd = times[i].slice(0, 10);
      if (!byDay.has(ymd)) {
        byDay.set(ymd, { actual: 0, forecast24: 0, forecast72: 0 });
      }
      const bucket = byDay.get(ymd);
      const av = Number(act[i] ?? 0);
      const p1 = f1[i] !== null && f1[i] !== undefined ? Number(f1[i]) : av;
      const p3 = f3[i] !== null && f3[i] !== undefined ? Number(f3[i]) : p1;
      bucket.actual += av / count;
      bucket.forecast24 += p1 / count;
      bucket.forecast72 += p3 / count;
    }
  }

  const pastSeries = Array.from(byDay.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([ymd, vals]) => ({
      date: ymd,
      label: ymd.slice(5),
      actual: Number(vals.actual.toFixed(1)),
      forecast24: Number(vals.forecast24.toFixed(1)),
      forecast72: Number(vals.forecast72.toFixed(1)),
      isFuture: false
    }));

  const lastPastDate = pastSeries.length ? pastSeries[pastSeries.length - 1].date : '';
  const fwdByDay = new Map();
  const fwdCount = fwdList.length || 1;

  for (const entry of fwdList) {
    const d = entry.daily || {};
    const times = d.time || [];
    const rain = d.precipitation_sum || [];
    const prob = d.precipitation_probability_max || [];
    for (let i = 0; i < times.length; i++) {
      const ymd = times[i];
      if (ymd <= lastPastDate) continue;
      if (!fwdByDay.has(ymd)) {
        fwdByDay.set(ymd, { forecast: 0, prob: 0 });
      }
      const b = fwdByDay.get(ymd);
      b.forecast += Number(rain[i] ?? 0) / fwdCount;
      b.prob += Number(prob[i] ?? 0) / fwdCount;
    }
  }

  const futureSeries = Array.from(fwdByDay.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([ymd, vals]) => ({
      date: ymd,
      label: ymd.slice(5),
      actual: null,
      forecast24: Number(vals.forecast.toFixed(1)),
      forecast72: Number(vals.forecast.toFixed(1)),
      probPct: Math.round(vals.prob),
      isFuture: true
    }));

  const result = {
    past: pastSeries,
    future: futureSeries
  };
  writeCache(key, result);
  return result;
}

/**
 * Fetches 14-day past Forecast vs. Actual totals for all 36 states in 3 compact batched calls
 * so the Choropleth Map and State Table show real live daily departures in Daily mode.
 * @param {Array<{name: string, lat: number, lon: number}>} states
 */
export async function fetchAllStatesDailySummary(states, { bypassCache = false } = {}) {
  const key = 'all_states_daily_v1';
  if (!bypassCache) {
    const cached = readCache(key, LIVE_TTL_MS);
    if (cached) return cached;
  }

  const chunkSize = 12;
  const out = {};

  for (let i = 0; i < states.length; i += chunkSize) {
    const chunk = states.slice(i, i + chunkSize);
    const lats = chunk.map((s) => s.lat).join(',');
    const lons = chunk.map((s) => s.lon).join(',');
    const url =
      `https://previous-runs-api.open-meteo.com/v1/forecast` +
      `?latitude=${encodeURIComponent(lats)}` +
      `&longitude=${encodeURIComponent(lons)}` +
      `&hourly=precipitation,precipitation_previous_day1,precipitation_previous_day3` +
      `&timezone=Asia%2FKolkata&past_days=14&forecast_days=1`;

    const res = await fetch(url);
    if (!res.ok) throw new Error(`Batch daily error ${res.status}`);
    const payload = await res.json();
    const list = Array.isArray(payload) ? payload : [payload];

    chunk.forEach((st, idx) => {
      const entry = list[idx];
      if (!entry) return;
      const h = entry.hourly || {};
      const times = h.time || [];
      const act = h.precipitation || [];
      const f1 = h.precipitation_previous_day1 || [];
      const f3 = h.precipitation_previous_day3 || [];

      const byDay = new Map();
      for (let t = 0; t < times.length; t++) {
        const ymd = times[t].slice(0, 10);
        if (!byDay.has(ymd)) byDay.set(ymd, { actual: 0, forecast24: 0, forecast72: 0 });
        const b = byDay.get(ymd);
        const av = Number(act[t] ?? 0);
        const p1 = f1[t] !== null && f1[t] !== undefined ? Number(f1[t]) : av;
        const p3 = f3[t] !== null && f3[t] !== undefined ? Number(f3[t]) : p1;
        b.actual += av;
        b.forecast24 += p1;
        b.forecast72 += p3;
      }

      out[st.name] = Array.from(byDay.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([ymd, vals]) => ({
          date: ymd,
          label: ymd.slice(5),
          actual: Number(vals.actual.toFixed(1)),
          forecast24: Number(vals.forecast24.toFixed(1)),
          forecast72: Number(vals.forecast72.toFixed(1)),
          isFuture: false
        }));
    });
  }

  writeCache(key, out);
  return out;
}

/**
 * Searches Indian cities via Open-Meteo Geocoding API.
 * @param {string} query
 */
export async function searchIndianCity(query) {
  const clean = query.trim();
  if (!clean) return null;

  const url =
    `https://geocoding-api.open-meteo.com/v1/search` +
    `?name=${encodeURIComponent(clean)}&count=8&language=en&format=json&countryCode=IN`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Geocoding error ${res.status}`);
  const data = await res.json();
  const results = (data.results || []).filter(
    (r) => !r.country_code || r.country_code.toUpperCase() === 'IN'
  );
  if (!results.length) return null;

  const best = results[0];
  return {
    name: best.admin1 || 'India',
    station: best.name,
    admin1: best.admin1 || '',
    lat: best.latitude,
    lon: best.longitude
  };
}

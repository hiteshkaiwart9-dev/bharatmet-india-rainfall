/**
 * Meteorological verification & classification utilities.
 */

export const LEGEND_STOPS = [
  { label: '−60%', color: '#991B1B' },
  { label: '−35%', color: '#C2593F' },
  { label: '−15%', color: '#D99B7E' },
  { label: '0%', color: '#DDD5C1' },
  { label: '+15%', color: '#8BB9B4' },
  { label: '+35%', color: '#2C8286' },
  { label: '+60%', color: '#0F626A' }
];

/**
 * Maps percentage departure from forecast/normal to the 7-bin diverging editorial palette.
 * @param {number} departurePct
 * @returns {string}
 */
export function getDivergingColor(departurePct) {
  if (!Number.isFinite(departurePct)) return '#DDD5C1';
  if (departurePct <= -45) return '#991B1B';
  if (departurePct <= -20) return '#C2593F';
  if (departurePct <= -6) return '#D99B7E';
  if (departurePct < 6) return '#DDD5C1';
  if (departurePct < 20) return '#8BB9B4';
  if (departurePct < 45) return '#2C8286';
  return '#0F626A';
}

/**
 * Official IMD percentage departure band label.
 * @param {number} departurePct
 * @returns {string}
 */
export function getImdCategory(departurePct) {
  if (!Number.isFinite(departurePct)) return 'Normal';
  if (departurePct >= 60) return 'Large Excess';
  if (departurePct >= 20) return 'Excess';
  if (departurePct > -20) return 'Normal';
  if (departurePct > -60) return 'Deficient';
  return 'Large Deficient';
}

/**
 * Official IMD 24-hour rainfall intensity classification.
 * @param {number|null} mm
 * @returns {{label: string, level: string}}
 */
export function getDailyRainIntensity(mm) {
  if (mm === null || mm === undefined || !Number.isFinite(mm)) {
    return { label: 'Outlook', level: 'outlook' };
  }
  if (mm <= 0.05) return { label: 'Dry', level: 'dry' };
  if (mm < 2.5) return { label: 'Very Light', level: 'trace' };
  if (mm <= 15.5) return { label: 'Light', level: 'light' };
  if (mm <= 64.4) return { label: 'Moderate', level: 'moderate' };
  if (mm <= 115.5) return { label: 'Heavy', level: 'heavy' };
  return { label: 'Very Heavy', level: 'extreme' };
}

/**
 * Computes Forecast vs. Actual accuracy and error metrics over paired values.
 * @param {Array<{actual: number, forecast: number}>} pairs
 */
export function computeVerificationStats(pairs) {
  const valid = pairs.filter(
    (p) => Number.isFinite(p.actual) && Number.isFinite(p.forecast)
  );
  if (valid.length === 0) {
    return {
      actualTotal: 0,
      forecastTotal: 0,
      departurePct: 0,
      accuracyPct: 100,
      mae: 0,
      rmse: 0,
      biasPct: 0,
      corr: 0
    };
  }

  const actualTotal = valid.reduce((acc, p) => acc + p.actual, 0);
  const forecastTotal = valid.reduce((acc, p) => acc + p.forecast, 0);
  const absErrors = valid.map((p) => Math.abs(p.forecast - p.actual));
  const sqErrors = valid.map((p) => (p.forecast - p.actual) ** 2);

  const n = valid.length;
  const mae = absErrors.reduce((a, b) => a + b, 0) / n;
  const rmse = Math.sqrt(sqErrors.reduce((a, b) => a + b, 0) / n);

  const departurePct =
    forecastTotal > 0.5
      ? ((actualTotal - forecastTotal) / forecastTotal) * 100
      : actualTotal > 0.5
      ? 100
      : 0;

  const biasPct =
    actualTotal > 0.5
      ? ((forecastTotal - actualTotal) / actualTotal) * 100
      : 0;

  // Normalized skill accuracy (robust even when dry days exist)
  const totalVolume = Math.max(actualTotal, forecastTotal, 1);
  const totalAbsErr = absErrors.reduce((a, b) => a + b, 0);
  const accuracyPct = Math.max(0, Math.min(100, 100 - (totalAbsErr / (totalVolume + 5)) * 100));

  const meanA = actualTotal / n;
  const meanF = forecastTotal / n;
  let num = 0;
  let denA = 0;
  let denF = 0;
  for (const p of valid) {
    const da = p.actual - meanA;
    const df = p.forecast - meanF;
    num += da * df;
    denA += da * da;
    denF += df * df;
  }
  const denom = Math.sqrt(denA) * Math.sqrt(denF);
  const corr = denom > 1e-6 ? num / denom : actualTotal === forecastTotal ? 1 : 0;

  return {
    actualTotal,
    forecastTotal,
    departurePct,
    accuracyPct,
    mae,
    rmse,
    biasPct,
    corr
  };
}

/**
 * WMO weather code to concise meteorological condition text.
 * @param {number} code
 * @returns {string}
 */
export function wmoToLabel(code) {
  if (code === 0) return 'Clear';
  if (code === 1 || code === 2) return 'Partly Cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog / Mist';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code === 61 || code === 80) return 'Light Rain';
  if (code === 63 || code === 81) return 'Rain';
  if (code === 65 || code === 82) return 'Heavy Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 95) return 'Thunderstorm';
  return 'Cloudy';
}

export function formatSignedPct(val, decimals = 1) {
  const num = Number.isFinite(val) ? val : 0;
  const sign = num > 0.05 ? '+' : num < -0.05 ? '−' : '';
  return `${sign}${Math.abs(num).toFixed(decimals)}%`;
}

export function formatMm(val, decimals = 1) {
  const num = Number.isFinite(val) ? val : 0;
  return `${num.toFixed(decimals)} mm`;
}

export function formatIstTimestamp(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(date);
  } catch {
    return 'IST';
  }
}

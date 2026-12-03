# Civil Engineering Project NITRR (`bharatmet-india-rainfall`)

An editorial hydrological and meteorological workbench for **Civil Engineering Project NITRR**, comparing **Forecast vs. Actual** rainfall across all **36 Indian States & Union Territories** and **25 CWC River Basins**, paired with **live Open-Meteo weather telemetry** and **IMD climatological baselines**.

## Features
- **36 States & UTs + 25 Official CWC River Basins**: Toggle between **States (36)** and **River Basins (25 CWC)** using official Central Water Commission / India-WRIS hydrological basin polygons, catchment areas (`km²`), annual runoff (`BCM`), and multi-point Upper/Middle/Lower catchment gauge telemetry (Ganga, Brahmaputra, Godavari, Krishna, Indus, Cauvery, Mahanadi, Narmada, Tapi, etc.).
- **Every-Day Rainfall Data (2026 + Live 7-Day Outlook)**: Inspect day-by-day precipitation from Jan 1, 2026 onward (`14D + 7D Live`, `30 Days`, `90 Days`, `Monsoon 122D`, `All 2026`, or custom date range) with official IMD daily intensity classification (`Dry`, `Very Light`, `Light`, `Moderate`, `Heavy`, `Very Heavy`) and full CSV export.
- **Forecast vs. Actual Comparison**:
  - **Monsoon (Jun–Sep 2026)**: Monthly actual precipitation vs. 24h-ahead and 72h-ahead model forecasts (Open-Meteo Previous-Runs API) and IMD Long-Period Average (LPA) normals.
  - **Yearly (5Y)**: 2022–2026 YTD observed ERA5 archive rainfall vs. climatological normal.
  - **Diagnostic Modes**: Switch between *Comparison*, *Accuracy %*, and *Error Margin (mm)* with Bias, MAE, RMSE, and Pearson correlation `r`.
- **Live Station Telemetry & Indian City Search**: Real-time temperature, WMO weather condition, 24h rainfall, humidity, wind, surface pressure, and 7-day daily rain probability outlook for major cities, river basin catchment stations, and any Indian city via Open-Meteo Geocoding.

## Data Sources
- [Open-Meteo](https://open-meteo.com/) Forecast, Previous-Runs, ERA5 Historical Archive, and Geocoding APIs (no API key required).
- IMD Climatological Normals (Long-Period Average reference values).

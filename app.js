/* ═══════════════════════════════════════════════════════════════
   F1 2026 Data Intelligence Dashboard — app.js
   Pure vanilla JS, no build step required.
   Chart.js loaded from CDN.
═══════════════════════════════════════════════════════════════ */

"use strict";

// ── Global state ────────────────────────────────────────────────
const STATE = {
  metadata: null,
  constructors: null,
  drivers: null,
  driverDirectory: null,
  driverLapStats: null,
  laps: null,
  races: null,
  positionTimeline: null,
  intervals: null,
  pitStops: null,
  tyreStints: null,
  weather: null,
  raceControl: null,
  driverSpeedSummary: null,
  activeSection: "overview",
  explorer: { round: null, session: "R" },
  compare: { driverA: null, driverB: null },
  charts: {},
};

// ── Driver maps (built from driver_directory) ───────────────────
const DRIVER_BY_NUMBER = {}; // {number_str: {name, code, team}}
const DRIVER_BY_CODE = {};   // {code: {number, name, team}}

// ── Tyre compound colours ────────────────────────────────────────
const TYRE_COLORS = {
  SOFT: "#ff6b35", MEDIUM: "#ffe033", HARD: "#f0f0f0",
  INTERMEDIATE: "#39b54a", WET: "#1a78c2",
};

// ── Team colours (approximate) ───────────────────────────────────
const TEAM_COLORS = {
  mercedes: "#00d2be", ferrari: "#dc0000", mclaren: "#ff8000",
  red_bull: "#3671c6", alpine: "#ff87bc", aston_martin: "#358c75",
  williams: "#64c4ff", rb: "#6692ff", haas: "#b6babd",
  audi: "#d2d4d2", cadillac: "#c0c0c0",
};

// ── Palette for position chart lines ────────────────────────────
const LINE_PALETTE = [
  "#e8002d","#4a9eff","#00d084","#ffd700","#ff8000","#ff87bc",
  "#39b54a","#6692ff","#ff6b35","#c0c0c0","#dc0000","#00d2be",
  "#ffe033","#358c75","#64c4ff","#b6babd","#3671c6","#d2d4d2",
  "#f0f0f0","#1a78c2","#ffcc00","#9090aa",
];

// ── Data loader ──────────────────────────────────────────────────
const LOAD_STATUS = {}; // { [filename]: { ok: boolean, error?: string } }

function normalizeData(payload) {
  if (payload && typeof payload === "object" && "data" in payload) return payload.data;
  return payload;
}

function normalizeArray(payload) {
  const data = normalizeData(payload);
  return Array.isArray(data) ? data : [];
}

function getDriversCurrent() {
  const payload = normalizeData(STATE.drivers);
  return Array.isArray(payload?.current) ? payload.current : normalizeArray(payload);
}

function getConstructorsCurrent() {
  const payload = normalizeData(STATE.constructors);
  return Array.isArray(payload?.current) ? payload.current : normalizeArray(payload);
}

async function loadJSON(filename) {
  const url = `./data/${filename}`;
  try {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const payload = await resp.json();
    LOAD_STATUS[filename] = { ok: true };
    return normalizeData(payload);
  } catch (err) {
    LOAD_STATUS[filename] = { ok: false, error: err.message };
    console.warn(`[F1 Dashboard] Failed to load ${url}`, err.message);
    return null;
  }
}

async function loadAllData() {
  const [meta, constr, drv, drvDir, lapStats, races, pos, intv, pits, tyres, wx, rc, speedSummary] =
    await Promise.all([
      loadJSON("metadata.json"),
      loadJSON("constructors.json"),
      loadJSON("drivers.json"),
      loadJSON("driver_directory.json"),
      loadJSON("driver_lap_stats.json"),
      loadJSON("races.json"),
      loadJSON("position_timeline.json"),
      loadJSON("intervals.json"),
      loadJSON("pit_stops.json"),
      loadJSON("tyre_stints.json"),
      loadJSON("weather.json"),
      loadJSON("race_control.json"),
      loadJSON("driver_speed_summary.json"),
    ]);

  STATE.metadata        = meta;
  STATE.constructors    = constr;
  STATE.drivers         = drv;
  STATE.driverDirectory = drvDir;
  STATE.driverLapStats  = lapStats;
  STATE.races           = races;
  STATE.positionTimeline = pos;
  STATE.intervals        = intv;
  STATE.pitStops         = pits;
  STATE.tyreStints       = tyres;
  STATE.weather          = wx;
  STATE.raceControl      = rc;
  STATE.driverSpeedSummary = speedSummary;

  buildDriverMap();

  console.info("[F1 Dashboard] Data load status", LOAD_STATUS);
  renderDataStatus();
}

// Build driver maps from OpenF1 driver directory (best source for numbers)
function buildDriverMap() {
  Object.keys(DRIVER_BY_NUMBER).forEach(k => delete DRIVER_BY_NUMBER[k]);
  Object.keys(DRIVER_BY_CODE).forEach(k => delete DRIVER_BY_CODE[k]);

  const dir = STATE.driverDirectory || [];
  dir.forEach(d => {
    if (!d.driver_number) return;
    const num = String(d.driver_number);
    const code = d.code || d.name_acronym || d.driver_code;
    const name = d.full_name || d.driver_name || d.name || `${d.first_name || ""} ${d.last_name || ""}`.trim();
    const team = d.team_name || d.constructor || d.team;

    DRIVER_BY_NUMBER[num] = { name, code, team, number: num };
    if (code) DRIVER_BY_CODE[code] = { name, team, number: num, code };
  });

  // Backfill from standings (code + name only)
  const currentDrivers = getDriversCurrent();
  currentDrivers.forEach(d => {
    if (!d.code) return;
    if (!DRIVER_BY_CODE[d.code]) {
      DRIVER_BY_CODE[d.code] = {
        code: d.code,
        name: d.driver,
        team: d.team,
        number: null,
      };
    }
  });
}

// ── Utility helpers ──────────────────────────────────────────────
function fmt(v, decimals = 1, unit = "") {
  if (v == null || v === "" || isNaN(Number(v))) return "—";
  return `${Number(v).toFixed(decimals)}${unit}`;
}

function fmtTime(secs) {
  if (secs == null || isNaN(Number(secs))) return "—";
  const s = Number(secs);
  const m = Math.floor(s / 60);
  const rem = (s - m * 60).toFixed(3);
  return `${m}:${rem.padStart(6, "0")}`;
}

function el(id) { return document.getElementById(id); }

function emptyState(msg = "No data available") {
  return `<div class="empty-state"><div class="empty-icon">📭</div><p>${msg}</p></div>`;
}

function compoundBadge(c) {
  if (!c) return "—";
  const cls = `compound-${c.toLowerCase()}`;
  return `<span class="compound ${cls}">${c}</span>`;
}

function flagBadge(flag) {
  if (!flag) return "";
  const cls = `flag-${flag.toLowerCase().replace(/\s+/g, "-")}`;
  return `<span class="flag-badge ${cls}">${flag}</span>`;
}

function destroyChart(key) {
  if (STATE.charts[key]) {
    STATE.charts[key].destroy();
    delete STATE.charts[key];
  }
}

// Lookup driver name by number from position timeline context
function driverLabel(num) {
  const n = String(num);
  return DRIVER_BY_NUMBER[n]?.name || `#${n}`;
}

function normalizeSessionKey(value) {
  const v = String(value || "").trim().toLowerCase();
  if (v === "r" || v === "race") return "race";
  if (v === "q" || v === "qualifying") return "qualifying";
  if (v === "s" || v === "sprint") return "sprint";
  if (v === "sq" || v === "sprint qualifying" || v === "sprint_qualifying") return "sprint qualifying";
  if (v.startsWith("fp")) return v;
  return v;
}

// ── Navigation ───────────────────────────────────────────────────
function showSection(id) {
  document.querySelectorAll(".page-section").forEach(s => s.classList.remove("active"));
  document.querySelectorAll(".nav-link").forEach(l => l.classList.remove("active"));
  const sec = el(id);
  if (sec) sec.classList.add("active");
  const link = document.querySelector(`.nav-link[data-section="${id}"]`);
  if (link) link.classList.add("active");
  STATE.activeSection = id;

  // Lazy-render sections on first visit
  if (id === "overview")      renderOverview();
  if (id === "standings")     renderStandings();
  if (id === "raceExplorer")  renderRaceExplorer();
  if (id === "driverCompare") renderDriverComparison();
  if (id === "trackAnalysis") renderTrackAnalysis();
}

// ── Overview ─────────────────────────────────────────────────────
function renderOverview() {
  const m = STATE.metadata || {};
  const races = normalizeArray(STATE.races);
  const weather = normalizeArray(STATE.weather);
  const raceControl = normalizeArray(STATE.raceControl);
  const timeline = normalizeArray(STATE.positionTimeline);
  const intervals = normalizeArray(STATE.intervals);

  const driversPayload = normalizeData(STATE.drivers);
  const constructorsPayload = normalizeData(STATE.constructors);
  const driversCurrent = Array.isArray(driversPayload?.current) ? driversPayload.current : normalizeArray(driversPayload);
  const constructorsCurrent = Array.isArray(constructorsPayload?.current)
    ? constructorsPayload.current
    : normalizeArray(constructorsPayload);

  const racesCovered = m.rounds_covered ?? (races.length || null);
  const driversCount = driversCurrent.length || null;
  const constructorsCount = constructorsCurrent.length || null;

  const lapFromTimeline = timeline.length;
  const lapFromIntervals = intervals.length;
  const totalLaps = m.total_laps ?? (lapFromTimeline || lapFromIntervals || null);

  const weatherCount = weather.length || null;
  const rcCount = raceControl.length || null;

  const setStat = (id, value) => {
    if (!el(id)) return;
    const num = Number(value);
    el(id).textContent = (value == null || value === "" || Number.isNaN(num))
      ? "No data available"
      : num.toLocaleString();
  };

  setStat("statRaces", racesCovered);
  setStat("statDrivers", driversCount);
  setStat("statTeams", constructorsCount);
  setStat("statLaps", totalLaps);
  setStat("statWeather", weatherCount);
  setStat("statRC", rcCount);

  if (el("generatedAt") && m.generated_at) {
    el("generatedAt").textContent = `Generated ${String(m.generated_at).replace("T", " ").slice(0, 19)} UTC`;
  }

  renderConstructorTable("overviewConstructorWrap", constructorsCurrent || []);
  renderDriverTable("overviewDriverWrap", driversCurrent || []);
}

// ── Data Load Status (debug) ───────────────────────────────────
function getRecordCountFor(filename) {
  switch (filename) {
    case "metadata.json":
      return STATE.metadata ? 1 : 0;
    case "drivers.json": {
      const payload = normalizeData(STATE.drivers);
      if (Array.isArray(payload?.current)) return payload.current.length;
      return normalizeArray(payload).length;
    }
    case "constructors.json": {
      const payload = normalizeData(STATE.constructors);
      if (Array.isArray(payload?.current)) return payload.current.length;
      return normalizeArray(payload).length;
    }
    case "races.json":
      return normalizeArray(STATE.races).length;
    case "position_timeline.json":
      return normalizeArray(STATE.positionTimeline).length;
    case "weather.json":
      return normalizeArray(STATE.weather).length;
    case "race_control.json":
      return normalizeArray(STATE.raceControl).length;
    default:
      return 0;
  }
}

function renderDataStatus() {
  const wrap = el("dataStatus");
  if (!wrap) return;

  const files = [
    "metadata.json",
    "drivers.json",
    "constructors.json",
    "races.json",
    "position_timeline.json",
    "weather.json",
    "race_control.json",
  ];

  const rows = files.map(name => {
    const status = LOAD_STATUS[name];
    const ok = status?.ok === true;
    const count = getRecordCountFor(name);
    const label = ok ? "loaded" : "failed";
    return `
      <div class="compare-stat-row" style="border-bottom:1px solid var(--border);padding:8px 0;">
        <div class="compare-val" style="text-align:left">${name}</div>
        <div class="compare-label">${label}</div>
        <div class="compare-val">${count}</div>
      </div>`;
  }).join("");

  wrap.innerHTML = `
    <div class="card" style="margin-top:24px;">
      <div class="card-title">Data Load Status</div>
      ${rows || emptyState("No data available")}
    </div>`;
}

// ── Standings tables ───────────────────────────────────────────
function renderConstructorTable(targetId, data) {
  const wrap = el(targetId);
  if (!wrap) return;
  if (!data?.length) { wrap.innerHTML = emptyState(); return; }

  wrap.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Pos</th><th>Constructor</th><th>Points</th><th>Wins</th></tr></thead>
        <tbody>${data.map((c, i) => `
          <tr>
            <td class="td-pos ${i === 0 ? "pos-1" : i === 1 ? "pos-2" : i === 2 ? "pos-3" : ""}">${c.position ?? i + 1}</td>
            <td class="td-name">
              ${c.constructor || "—"}
              ${c.position === 1 ? '<span class="badge-leader">🏆 Leader</span>' : ""}
            </td>
            <td class="td-pts">${c.points ?? 0}</td>
            <td>${c.wins ?? 0}</td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>`;
}

function renderDriverTable(targetId, data) {
  const wrap = el(targetId);
  if (!wrap) return;
  if (!data?.length) { wrap.innerHTML = emptyState(); return; }

  wrap.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Pos</th><th>Driver</th><th>Team</th><th>Points</th><th>Wins</th></tr></thead>
        <tbody>${data.map((d, i) => `
          <tr>
            <td class="td-pos ${i === 0 ? "pos-1" : i === 1 ? "pos-2" : i === 2 ? "pos-3" : ""}">${d.position ?? i + 1}</td>
            <td class="td-name">
              ${d.driver || "—"}
              ${d.position === 1 ? '<span class="badge-leader">🏆 Leader</span>' : ""}
            </td>
            <td>${d.team || "—"}</td>
            <td class="td-pts">${d.points ?? 0}</td>
            <td>${d.wins ?? 0}</td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>`;
}

function renderStandings() {
  renderConstructorTable("constructorTableWrap", getConstructorsCurrent());
  renderDriverTable("driverTableWrap", getDriversCurrent());
}

function renderConstructorHistoryChart() {
  const constructorsPayload = normalizeData(STATE.constructors);
  const history = constructorsPayload?.history;
  if (!history?.length) return;

  // Get top constructors by 2026 position
  const current = getConstructorsCurrent();
  const topTeams = current.slice(0, 8).map(c => c.constructor).filter(Boolean);

  // Build dataset: last 5 seasons
  const YEARS = [2022, 2023, 2024, 2025, 2026];
  const datasets = topTeams.map((team, i) => {
    const pts = YEARS.map(yr => {
      const row = history.find(h => h.constructor_name === team && h.season === yr);
      return row?.points ?? null;
    });
    const color = LINE_PALETTE[i % LINE_PALETTE.length];
    return { label: team, data: pts, borderColor: color, backgroundColor: color + "22",
             pointBackgroundColor: color, fill: false, tension: 0.3, borderWidth: 2,
             pointRadius: 4, spanGaps: true };
  });

  destroyChart("constructorHistory");
  const ctx = el("constructor-history-chart")?.getContext("2d");
  if (!ctx) return;
  STATE.charts.constructorHistory = new Chart(ctx, {
    type: "line",
    data: { labels: YEARS, datasets },
    options: chartDefaults("Points", "Season"),
  });
}


// ── Race Explorer ────────────────────────────────────────────────
function renderRaceExplorer() {
  const races = STATE.races || [];
  if (!races.length) {
    ["positionChartWrap","intervalChartWrap","weatherChartWrap","pitTableWrap","tyreTableWrap","speedSummaryWrap","rcTableWrap"].forEach(id => {
      if (el(id)) el(id).innerHTML = emptyState("No race data");
    });
    return;
  }

  const raceSel = el("raceSelect");
  const sessionSel = el("sessionSelect");

  if (raceSel && !raceSel.dataset.populated) {
    raceSel.innerHTML = races.map(r =>
      `<option value="${r.round_number}">${r.event_name}</option>`).join("");
    raceSel.dataset.populated = "1";
    raceSel.addEventListener("change", onExplorerChange);
  }

  if (sessionSel && !sessionSel.dataset.populated) {
    sessionSel.dataset.populated = "1";
    sessionSel.addEventListener("change", onExplorerChange);
  }

  if (!STATE.explorer.round) STATE.explorer.round = races[0]?.round_number;
  if (!STATE.explorer.session) STATE.explorer.session = "R";
  syncExplorerSelectors();
  loadExplorerData();
}

function onExplorerChange(evt) {
  const source = evt?.target?.id;
  if (source === "raceSelect") {
    STATE.explorer.round = Number(el("raceSelect")?.value);
  }

  const sessionSel = el("sessionSelect");
  if (sessionSel) STATE.explorer.session = sessionSel.value || STATE.explorer.session;

  syncExplorerSelectors();
  loadExplorerData();
}

function syncExplorerSelectors() {
  const { round, session } = STATE.explorer;
  const race = (STATE.races || []).find(r => Number(r.round_number) === Number(round));

  const raceSel = el("raceSelect");
  const sessionSel = el("sessionSelect");

  if (raceSel && String(raceSel.value) !== String(round)) raceSel.value = String(round);

  if (sessionSel) {
    const sessions = race?.sessions_available?.length ? race.sessions_available : ["R"];
    const current = sessions.includes(session) ? session : sessions[0];
    sessionSel.innerHTML = sessions.map(s =>
      `<option value="${s}" ${s === current ? "selected" : ""}>${sessionLabel(s)}</option>`).join("");
    STATE.explorer.session = current;
  }
}

function sessionLabel(s) {
  const MAP = { R: "Race", Q: "Qualifying", FP1: "FP1", FP2: "FP2", FP3: "FP3",
                S: "Sprint", SQ: "Sprint Qualifying", Sprint: "Sprint" };
  return MAP[s] || s;
}

function loadExplorerData() {
  const { round, session } = STATE.explorer;
  if (!round) return;

  renderPositionChart(round, session);
  renderIntervalChart(round, session);
  renderPitTable(round, session);
  renderTyreTable(round, session);
  renderWeatherChart(round, session);
  renderRaceControlTable(round, session);
  renderSpeedSummaryTable("speedSummaryWrap", round, session);
}

// Position timeline chart
function renderPositionChart(round, session) {
  const data = STATE.positionTimeline;
  if (!data?.length) { el("positionChartWrap").innerHTML = emptyState(); return; }

  const targetSession = normalizeSessionKey(session);
  const filtered = data.filter(r =>
    Number(r.round) === Number(round) && normalizeSessionKey(r.session) === targetSession);

  if (!filtered.length) {
    el("positionChartWrap").innerHTML = emptyState("No position data for this session");
    return;
  }

  el("positionChartWrap").innerHTML = `<div class="chart-container chart-container-lg"><canvas id="position-chart"></canvas></div>`;

  // Group by driver
  const byDriver = {};
  filtered.forEach(row => {
    const k = String(row.driver_number);
    if (!byDriver[k]) byDriver[k] = [];
    byDriver[k].push(row);
  });

  const drivers = Object.keys(byDriver).sort((a, b) => {
    const lastA = byDriver[a][byDriver[a].length - 1]?.position ?? 99;
    const lastB = byDriver[b][byDriver[b].length - 1]?.position ?? 99;
    return lastA - lastB;
  });

  // Build time axis (use index as x-axis for simplicity)
  const allTimestamps = [...new Set(filtered.map(r => r.timestamp))].sort();

  const datasets = drivers.map((drv, i) => {
    const rows = byDriver[drv];
    // Map timestamps to positions
    const tsMap = {};
    rows.forEach(r => { tsMap[r.timestamp] = r.position; });
    const pts = allTimestamps.map(ts => tsMap[ts] ?? null);
    const color = LINE_PALETTE[i % LINE_PALETTE.length];
    return {
      label: driverLabel(drv),
      data: pts,
      borderColor: color,
      backgroundColor: "transparent",
      pointRadius: 0,
      borderWidth: 1.5,
      spanGaps: true,
      tension: 0.1,
    };
  });

  destroyChart("position");
  const ctx = document.getElementById("position-chart")?.getContext("2d");
  if (!ctx) return;
  STATE.charts.position = new Chart(ctx, {
    type: "line",
    data: { labels: allTimestamps.map((_, i) => i), datasets },
    options: {
      ...chartDefaults("Position"),
      scales: {
        y: {
          reverse: true,
          min: 1,
          ticks: { stepSize: 1, color: "#9090aa" },
          grid: { color: "#2a2a3a" },
          title: { display: true, text: "Position", color: "#9090aa" },
        },
        x: {
          display: false,
          title: { display: true, text: "Time →", color: "#9090aa" },
        },
      },
      plugins: {
        legend: {
          display: true,
          position: "right",
          labels: { color: "#9090aa", boxWidth: 14, font: { size: 11 } },
        },
        tooltip: {
          callbacks: {
            title: items => `Snapshot ${items[0].dataIndex + 1}`,
            label: item => ` ${item.dataset.label}: P${item.raw}`,
          },
        },
      },
    },
  });
}

// Interval / gap chart
function renderIntervalChart(round, session) {
  const wrap = el("intervalChartWrap");
  const data = STATE.intervals;
  if (!wrap) return;
  if (!data?.length) { wrap.innerHTML = emptyState("No interval data"); return; }

  const sample = data[0] || {};
  const keys = Object.keys(sample);
  const roundKey = keys.find(k => /round/i.test(k)) || "round";
  const sessionKey = keys.find(k => /session/i.test(k)) || "session";
  const driverKey = keys.find(k => /driver_number|driver_no|driver/i.test(k)) || "driver_number";
  const dateKey = keys.find(k => /date|time|timestamp/i.test(k)) || "date";
  const gapKey = keys.find(k => /gap_to_leader|gap/i.test(k));
  const intervalKey = keys.find(k => /interval/i.test(k));

  const targetSession = normalizeSessionKey(session);
  let filtered = data.filter(r =>
    Number(r[roundKey]) === Number(round) && normalizeSessionKey(r[sessionKey]) === targetSession);

  if (!filtered.length) {
    filtered = data.filter(r => Number(r[roundKey]) === Number(round));
  }

  if (!filtered.length) {
    filtered = data.filter(r => normalizeSessionKey(r[sessionKey]) === targetSession);
  }

  if (!filtered.length) {
    filtered = data;
  }

  if (!filtered.length || (!gapKey && !intervalKey)) {
    wrap.innerHTML = emptyState("No interval data for this session");
    return;
  }

  const parseGap = v => {
    if (v == null) return null;
    if (typeof v === "number") return v;
    const s = String(v).trim().replace("+", "");
    if (!s || /lap/i.test(s)) return null;
    const n = Number(s);
    return isNaN(n) ? null : n;
  };

  // Group by driver
  const byDriver = {};
  filtered.forEach(row => {
    const k = String(row[driverKey] ?? "");
    if (!k) return;
    if (!byDriver[k]) byDriver[k] = [];
    byDriver[k].push(row);
  });

  let allTimestamps = [...new Set(filtered.map(r => r[dateKey]).filter(Boolean))].sort();
  if (!allTimestamps.length) {
    allTimestamps = filtered.map((_, i) => String(i + 1));
  }

  // Limit to drivers with most samples
  const drivers = Object.keys(byDriver)
    .sort((a, b) => byDriver[b].length - byDriver[a].length)
    .slice(0, 10);

  const datasets = drivers.map((drv, i) => {
    const rows = byDriver[drv];
    const tsMap = {};
    rows.forEach(r => {
      const key = r[dateKey];
      const val = parseGap(gapKey ? r[gapKey] : r[intervalKey]);
      tsMap[key] = val;
    });
    const pts = allTimestamps.map(ts => tsMap[ts] ?? null);
    const color = LINE_PALETTE[i % LINE_PALETTE.length];
    return {
      label: driverLabel(drv),
      data: pts,
      borderColor: color,
      backgroundColor: "transparent",
      pointRadius: 0,
      borderWidth: 1.5,
      spanGaps: true,
      tension: 0.1,
    };
  });

  wrap.innerHTML = `<div class="chart-container"><canvas id="interval-chart"></canvas></div>`;
  destroyChart("interval");
  const ctx = document.getElementById("interval-chart")?.getContext("2d");
  if (!ctx) return;
  STATE.charts.interval = new Chart(ctx, {
    type: "line",
    data: { labels: allTimestamps.map((_, i) => i), datasets },
    options: {
      ...chartDefaults("Gap to Leader (s)"),
      scales: {
        y: { ticks: { color: "#9090aa" }, grid: { color: "#2a2a3a" } },
        x: { display: false },
      },
      plugins: {
        legend: { display: true, position: "right", labels: { color: "#9090aa", boxWidth: 14, font: { size: 11 } } },
        tooltip: { callbacks: { title: items => `Snapshot ${items[0].dataIndex + 1}` } },
      },
    },
  });
}

// Pit stop table
function renderPitTable(round, session) {
  const wrap = el("pitTableWrap");
  const targetSession = normalizeSessionKey(session);
  const data = STATE.pitStops?.filter(r =>
    Number(r.round) === Number(round) && normalizeSessionKey(r.session) === targetSession);

  if (!data?.length) { wrap.innerHTML = emptyState("No pit stop data"); return; }

  const sorted = [...data].sort((a, b) => (a.lap_number || 0) - (b.lap_number || 0));
  wrap.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Driver</th><th>Lap</th><th>Pit Duration (s)</th><th>Time</th></tr></thead>
        <tbody>${sorted.map(r => `
          <tr>
            <td class="td-name">${driverLabel(r.driver_number)}</td>
            <td>${r.lap_number ?? "—"}</td>
            <td class="td-pts">${fmt(r.pit_duration, 2, "s")}</td>
            <td class="text-mono" style="font-size:0.8rem">${(r.date || "").substring(11,19) || "—"}</td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>`;
}

// Tyre stint table
function renderTyreTable(round, session) {
  const wrap = el("tyreTableWrap");
  const targetSession = normalizeSessionKey(session);
  const data = STATE.tyreStints?.filter(r =>
    Number(r.round) === Number(round) && normalizeSessionKey(r.session) === targetSession);

  if (!data?.length) { wrap.innerHTML = emptyState("No tyre stint data"); return; }

  const sorted = [...data].sort((a, b) =>
    (a.driver_number - b.driver_number) || (a.stint_number - b.stint_number));
  wrap.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Driver</th><th>Stint</th><th>Compound</th><th>Lap Start</th><th>Lap End</th><th>Laps</th><th>Tyre Age</th></tr></thead>
        <tbody>${sorted.map(r => {
          const laps = (r.lap_end && r.lap_start) ? r.lap_end - r.lap_start + 1 : "—";
          return `<tr>
            <td class="td-name">${driverLabel(r.driver_number)}</td>
            <td>${r.stint_number ?? "—"}</td>
            <td>${compoundBadge(r.compound)}</td>
            <td>${r.lap_start ?? "—"}</td>
            <td>${r.lap_end ?? "—"}</td>
            <td>${laps}</td>
            <td>${r.tyre_age_start ?? "—"}</td>
          </tr>`;
        }).join("")}
        </tbody>
      </table>
    </div>`;
}

// Weather chart
function renderWeatherChart(round, session) {
  const wrap = el("weatherChartWrap");
  const targetSession = normalizeSessionKey(session);
  const data = STATE.weather?.filter(r =>
    Number(r.round) === Number(round) && normalizeSessionKey(r.session) === targetSession);

  if (!data?.length) { wrap.innerHTML = emptyState("No weather data"); return; }
  wrap.innerHTML = `<div class="chart-container"><canvas id="weather-chart"></canvas></div>`;

  const sorted = [...data].sort((a, b) => new Date(a.date) - new Date(b.date));
  const labels = sorted.map(r => (r.date || "").substring(11, 16));
  const airTemp  = sorted.map(r => r.air_temperature);
  const trackTemp = sorted.map(r => r.track_temperature);
  const humidity  = sorted.map(r => r.humidity);

  destroyChart("weather");
  const ctx = document.getElementById("weather-chart")?.getContext("2d");
  if (!ctx) return;
  STATE.charts.weather = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: "Air Temp (°C)", data: airTemp, borderColor: "#4a9eff",
          backgroundColor: "rgba(74,158,255,0.1)", fill: true, tension: 0.3, yAxisID: "y", pointRadius: 0 },
        { label: "Track Temp (°C)", data: trackTemp, borderColor: "#e8002d",
          backgroundColor: "rgba(232,0,45,0.1)", fill: true, tension: 0.3, yAxisID: "y", pointRadius: 0 },
        { label: "Humidity (%)", data: humidity, borderColor: "#00d084",
          backgroundColor: "transparent", tension: 0.3, yAxisID: "y2", pointRadius: 0,
          borderDash: [4,3] },
      ],
    },
    options: {
      ...chartDefaults(""),
      scales: {
        x: { ticks: { color: "#9090aa", maxTicksLimit: 12 }, grid: { color: "#2a2a3a" } },
        y: { position: "left", ticks: { color: "#9090aa" }, grid: { color: "#2a2a3a" },
             title: { display: true, text: "Temperature (°C)", color: "#9090aa" } },
        y2: { position: "right", ticks: { color: "#00d084" }, grid: { display: false },
              title: { display: true, text: "Humidity (%)", color: "#00d084" } },
      },
    },
  });
}

// Race control table
function renderRaceControlTable(round, session) {
  const wrap = el("rcTableWrap");
  const targetSession = normalizeSessionKey(session);
  const data = STATE.raceControl?.filter(r =>
    Number(r.round) === Number(round) && normalizeSessionKey(r.session) === targetSession);

  if (!data?.length) { wrap.innerHTML = emptyState("No race control messages"); return; }

  const sorted = [...data].sort((a, b) => new Date(a.date) - new Date(b.date));
  // Filter to key messages only (skip blue flags for brevity)
  const key = sorted.filter(r =>
    !(r.flag === "BLUE" && r.scope === "Driver") || sorted.length < 30);

  wrap.innerHTML = `
    <div class="table-wrap" style="max-height:400px;overflow-y:auto;">
      <table>
        <thead><tr><th>Time</th><th>Lap</th><th>Category</th><th>Flag</th><th>Message</th></tr></thead>
        <tbody>${key.map(r => `
          <tr>
            <td class="text-mono" style="font-size:0.8rem">${(r.date || "").substring(11,19)}</td>
            <td>${r.lap_number ?? "—"}</td>
            <td>${r.category || "—"}</td>
            <td>${flagBadge(r.flag)}</td>
            <td style="max-width:400px;white-space:normal;font-size:0.8rem">${r.message || "—"}</td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>`;
}

// ── Driver Comparison ────────────────────────────────────────────
function renderDriverComparison() {
  const drivers = getDriversCurrent();
  const wrap = el("compareContent");
  if (!wrap) return;

  if (!drivers.length) {
    wrap.innerHTML = emptyState("No driver data");
    return;
  }

  wrap.innerHTML = `
    <div class="comparison-grid">
      <div class="driver-card driver-a" id="driverCardA"></div>
      <div class="driver-card driver-b" id="driverCardB"></div>
    </div>
    <div class="card mb-16">
      <div class="card-title">Comparison Stats</div>
      <div id="compareStats"></div>
    </div>
    <div class="card">
      <div class="card-title">Lap Time Comparison</div>
      <div class="chart-container"><canvas id="compareChart"></canvas></div>
    </div>`;

  const selA = el("driverA");
  const selB = el("driverB");
  if (!selA || !selB) return;

  if (!selA.dataset.populated) {
    const opts = drivers.map(d =>
      `<option value="${d.code || d.driver_id}">${d.code || ""} – ${d.driver}</option>`).join("");
    selA.innerHTML = opts;
    selB.innerHTML = opts;
    if (drivers.length >= 2) selB.selectedIndex = 1;
    selA.dataset.populated = "1";
    selA.addEventListener("change", runComparison);
    selB.addEventListener("change", runComparison);
  }

  runComparison();
}

function runComparison() {
  const selA = el("driverA");
  const selB = el("driverB");
  const codeA = selA?.value;
  const codeB = selB?.value;

  const drivers = getDriversCurrent();
  const dA = drivers.find(d => (d.code || d.driver_id) === codeA);
  const dB = drivers.find(d => (d.code || d.driver_id) === codeB);

  if (!dA || !dB) return;

  const statsA = findDriverStats(dA.code);
  const statsB = findDriverStats(dB.code);

  el("driverCardA").innerHTML = `
    <div class="driver-number-badge">${dA.code || "?"}</div>
    <div class="td-name" style="font-size:1rem">${dA.driver}</div>
    <div style="color:var(--text-muted);font-size:0.8rem;margin-top:4px">${dA.team || ""}</div>`;
  el("driverCardB").innerHTML = `
    <div class="driver-number-badge">${dB.code || "?"}</div>
    <div class="td-name" style="font-size:1rem">${dB.driver}</div>
    <div style="color:var(--text-muted);font-size:0.8rem;margin-top:4px">${dB.team || ""}</div>`;

  const rows = [
    { label: "Avg Lap Time", a: fmtTime(statsA?.average_lap_time), b: fmtTime(statsB?.average_lap_time), aVal: statsA?.average_lap_time, bVal: statsB?.average_lap_time, lowerBetter: true },
    { label: "Best Lap Time", a: fmtTime(statsA?.best_lap_time), b: fmtTime(statsB?.best_lap_time), aVal: statsA?.best_lap_time, bVal: statsB?.best_lap_time, lowerBetter: true },
    { label: "Total Laps", a: statsA?.total_laps ?? "—", b: statsB?.total_laps ?? "—", aVal: statsA?.total_laps, bVal: statsB?.total_laps, lowerBetter: false },
    { label: "Pit Stops", a: statsA?.pit_stop_count ?? "—", b: statsB?.pit_stop_count ?? "—", aVal: statsA?.pit_stop_count, bVal: statsB?.pit_stop_count, lowerBetter: true },
    { label: "Tyre Compounds", a: (statsA?.tyre_compounds || []).join(", ") || "—", b: (statsB?.tyre_compounds || []).join(", ") || "—", aVal: null, bVal: null, lowerBetter: false },
    { label: "Avg Corner Speed", a: fmt(statsA?.average_corner_speed, 1, " km/h"), b: fmt(statsB?.average_corner_speed, 1, " km/h"), aVal: statsA?.average_corner_speed, bVal: statsB?.average_corner_speed, lowerBetter: false },
  ];

  el("compareStats").innerHTML = rows.map(r => {
    const aNum = Number(r.aVal);
    const bNum = Number(r.bVal);
    const comparable = Number.isFinite(aNum) && Number.isFinite(bNum);
    const aWins = comparable ? (r.lowerBetter ? aNum < bNum : aNum > bNum) : false;
    const bWins = comparable ? (r.lowerBetter ? bNum < aNum : bNum > aNum) : false;
    return `
      <div class="compare-stat-row">
        <div class="compare-val ${aWins ? "winner" : ""}" style="text-align:right">${r.a ?? "—"}</div>
        <div class="compare-label">${r.label}</div>
        <div class="compare-val ${bWins ? "winner" : ""}">${r.b ?? "—"}</div>
      </div>`;
  }).join("");

  renderLapTimeCompareChart(dA, dB, statsA, statsB);
}

function findDriverStats(code) {
  const stats = STATE.driverLapStats || [];
  const map = DRIVER_BY_CODE[code || ""];
  if (map?.number) {
    const row = stats.find(s => String(s.driver_number) === String(map.number));
    if (row) return row;
  }
  return stats.find(s => s.code === code) || null;
}

function renderLapTimeCompareChart(dA, dB, statsA, statsB) {
  const ctx = el("compareChart")?.getContext("2d");
  if (!ctx) return;

  destroyChart("compare");
  STATE.charts.compare = new Chart(ctx, {
    type: "bar",
    data: {
      labels: ["Avg Lap", "Best Lap"],
      datasets: [
        {
          label: dA.code || dA.driver,
          data: [statsA?.average_lap_time ?? null, statsA?.best_lap_time ?? null],
          backgroundColor: "rgba(232,0,45,0.7)",
          borderColor: "#e8002d",
          borderWidth: 1,
        },
        {
          label: dB.code || dB.driver,
          data: [statsB?.average_lap_time ?? null, statsB?.best_lap_time ?? null],
          backgroundColor: "rgba(74,158,255,0.7)",
          borderColor: "#4a9eff",
          borderWidth: 1,
        },
      ],
    },
    options: {
      ...chartDefaults("Seconds", "Metric"),
      plugins: { legend: { labels: { color: "#9090aa" } } },
    },
  });
}

// ── Track Analysis ────────────────────────────────────────────────
function renderTrackAnalysis() {
  const meta = STATE.metadata;
  const maps = meta?.track_maps || [];
  const roundSel = el("trackRoundSelect");

  if (roundSel && !roundSel.dataset.populated) {
    const rounds = (STATE.races || []).map(r => r.round_number);
    roundSel.innerHTML = [
      `<option value="all">All Rounds</option>`,
      ...rounds.map(r => `<option value="${r}">Round ${r}</option>`),
    ].join("");
    roundSel.dataset.populated = "1";
    roundSel.addEventListener("change", () => renderTrackAnalysis());
  }

  const selectedRound = roundSel?.value || "all";
  const filtered = selectedRound === "all" ? maps : maps.filter(fn => {
    const m = fn.match(/round(\d+)/i) || fn.match(/_(\d+)_trackmap/i);
    return m ? String(Number(m[1])) === String(selectedRound) : false;
  });

  const grid = el("trackMapsGrid");
  if (!grid) return;
  if (!filtered.length) {
    grid.innerHTML = emptyState("No track maps found for this round");
  } else {
    grid.innerHTML = filtered.map(fn => {
      const label = fn.replace(".png", "").replace(/_/g, " ").toUpperCase();
      return `
        <div class="track-map-card" onclick="openTrackMap('assets/track_maps/${fn}')">
          <img src="assets/track_maps/${fn}" alt="${label}" loading="lazy"
               onerror="this.parentElement.style.display='none'">
          <div class="track-map-label">${label}</div>
        </div>`;
    }).join("");
  }

  const session = STATE.explorer?.session || "R";
  renderSpeedSummaryTable("cornerTableWrap", selectedRound, session);
}

window.openTrackMap = function(src) {
  const w = window.open("", "_blank", "width=900,height=700");
  w.document.write(`<html><body style="margin:0;background:#000">
    <img src="${src}" style="max-width:100%;max-height:100vh;display:block;margin:auto">
    </body></html>`);
};

function renderSpeedSummaryTable(targetId, round, session) {
  const wrap = el(targetId);
  const data = STATE.driverSpeedSummary;
  if (!wrap) return;

  if (!data?.length) {
    wrap.innerHTML = emptyState("No speed summary data");
    return;
  }

  let filtered = data;
  if (round && round !== "all") {
    filtered = filtered.filter(r => Number(r.round) === Number(round));
  }

  if (session) {
    const targetSession = normalizeSessionKey(session);
    filtered = filtered.filter(r => normalizeSessionKey(r.session) === targetSession);
  }

  if (!filtered.length) {
    wrap.innerHTML = emptyState("No speed summary for this selection");
    return;
  }

  const sorted = [...filtered].sort((a, b) => {
    const aKey = a.driver_code || a.driver_name || "";
    const bKey = b.driver_code || b.driver_name || "";
    return aKey.localeCompare(bKey);
  });

  wrap.innerHTML = `
    <div class="table-wrap" style="max-height:480px;overflow-y:auto;">
      <table>
        <thead><tr>
          <th>Driver</th>
          <th>Team</th>
          <th>Top Straight Speed</th>
          <th>Fastest Corner Speed</th>
        </tr></thead>
        <tbody>${sorted.map(r => {
          const driverLabel = r.driver_code || r.driver_name || `#${r.driver_number}`;
          return `<tr>
            <td class="td-code">${driverLabel}</td>
            <td>${r.team || "—"}</td>
            <td class="text-accent">${fmt(r.max_straight_speed, 1, " km/h")}</td>
            <td>${fmt(r.fastest_corner_speed, 1, " km/h")}</td>
          </tr>`;
        }).join("")}
        </tbody>
      </table>
    </div>`;
}

// ── Chart defaults ────────────────────────────────────────────────
function chartDefaults(yLabel = "", xLabel = "") {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: {
        labels: { color: "#9090aa", boxWidth: 16, font: { size: 11 }, usePointStyle: true },
      },
      tooltip: {
        backgroundColor: "#16161f",
        borderColor: "#2a2a3a",
        borderWidth: 1,
        titleColor: "#f0f0f5",
        bodyColor: "#9090aa",
      },
    },
    scales: {
      x: {
        ticks: { color: "#9090aa", maxTicksLimit: 10 },
        grid: { color: "#2a2a3a" },
        title: xLabel ? { display: true, text: xLabel, color: "#9090aa" } : { display: false },
      },
      y: {
        ticks: { color: "#9090aa" },
        grid: { color: "#2a2a3a" },
        title: yLabel ? { display: true, text: yLabel, color: "#9090aa" } : { display: false },
      },
    },
  };
}

// ── Bootstrap ─────────────────────────────────────────────────────
async function init() {
  // Nav clicks
  document.querySelectorAll(".nav-link").forEach(link => {
    link.addEventListener("click", () => {
      const sec = link.dataset.section;
      if (sec) showSection(sec);
    });
  });

  await loadAllData();
  showSection("overview");
}

document.addEventListener("DOMContentLoaded", init);

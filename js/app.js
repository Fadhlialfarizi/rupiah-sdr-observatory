/**
 * Rupiah Performance — Unslop Obsidian Cockpit Controller
 * Wires the full-bleed 3D globe, real-time elevation-style X̄ control spline,
 * matte obsidian currency focus inspector, Top 10 queue, SDR 5-bar composition,
 * bottom utility dock, all 5 analytical sub-views, bilingual ID/EN support,
 * keyboard accessibility, and paper citation/CSV exports.
 */

import {
  CURRENCIES_155,
  CURRENCY_BY_CODE,
  IDR_MONTHLY_SERIES,
  KEY_FINDINGS,
  PAPER_META,
  SDR_BASKET,
  TABLE1_EXACT,
  TOP10_TABLE2,
  YEARLY_REGIMES,
  classifyZ,
  classifyZLocalized,
  computeBandCounts,
  fmtIDR,
  fmtZ,
  oneSidedConfidencePct,
  twoSidedConfidencePct
} from './paper-data.js?v=unslop16';
import { RupiahGlobe } from './globe.js?v=unslop16';
import {
  renderCapsuleTrajectory,
  renderElevationControlChart,
  renderFullStage1Chart,
  renderFullStage2Chart,
  renderRadialMix
} from './charts.js?v=unslop16';
import { applyLanguage, getSavedLanguage } from './i18n.js?v=unslop16';

const state = {
  view: 'overview',
  layer: 'zscore',
  year: 2026,
  L: 2.0,
  selectedCode: 'IDR',
  mixMode: 'sdr',
  heroChartMode: 'spline', // 'spline' | 'top10'
  s2Filter: 'all',
  sortKey: 'rank',
  sortDir: 'asc',
  playing: false,
  playTimer: null,
  lang: getSavedLanguage()
};

const L_STEPS = [1.5, 2.0, 2.5, 3.0];

let overviewGlobe = null;
let expandedGlobe = null;

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

/* ---------- Live Screen-Reader Announcer ---------- */
function announce(text) {
  const el = $('#sr-announcer');
  if (!el || !text) return;
  el.textContent = '';
  requestAnimationFrame(() => {
    el.textContent = text;
  });
}

/* ---------- GPU Tooltip ---------- */
const tooltip = $('#globe-tooltip');
let tipW = 190;
let tipH = 58;
let lastTipHtml = '';
function showTooltip(html, x, y) {
  if (!html) {
    if (lastTipHtml) {
      tooltip.classList.remove('visible');
      lastTipHtml = '';
    }
    return;
  }
  if (html !== lastTipHtml) {
    tooltip.innerHTML = html;
    lastTipHtml = html;
    tooltip.classList.add('visible');
    tipW = tooltip.offsetWidth || 190;
    tipH = tooltip.offsetHeight || 58;
  }
  const lx = Math.min(window.innerWidth - tipW - 12, Math.max(12, x + 14));
  const ly = Math.min(window.innerHeight - tipH - 12, Math.max(12, y - tipH / 2));
  tooltip.style.transform = `translate3d(${lx}px, ${ly}px, 0)`;
}

function handleGlobeHover(currency, x, y) {
  if (!currency) return showTooltip(null);
  const isId = state.lang === 'id';
  const z = currency.yearly[state.year] ?? currency.z2026;
  const cls = classifyZLocalized(z, state.L, state.lang);
  const prov = currency.paperExact && state.year === 2026
    ? (isId ? 'Eksak Tabel 2' : 'Table 2 Exact')
    : (isId ? 'Rekonstruksi' : 'Reconstructed');
  showTooltip(
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
       <strong class="mono" style="color:${cls.color}">${currency.code}</strong>
       <span style="font-size:10px;color:rgba(245,247,250,0.58)">${prov}</span>
     </div>
     <div style="font-weight:600;margin-top:2px;">${currency.country}</div>
     <div class="mono" style="color:#F5F7FA;margin-top:2px;">Z = ${fmtZ(z, currency.paperExact && state.year === 2026 ? 4 : 2)} · ${cls.glyph} ${cls.text}</div>`,
    x,
    y
  );
}

function handleMonthHover(pt, lim, x, y) {
  if (!pt) return showTooltip(null);
  const isId = state.lang === 'id';
  const over = pt.idr > lim.ucl;
  showTooltip(
    `<strong class="mono" style="color:${over ? '#FCA5A5' : '#93C5FD'}">${pt.date}</strong>
     <div class="mono" style="margin-top:2px;">${fmtIDR(pt.idr, pt.exact ? 2 : 0)} / SDR</div>
     <div style="font-size:10px;color:rgba(245,247,250,0.58);margin-top:2px;">${pt.exact ? (isId ? 'Eksak Tabel 1' : 'Exact Table 1') : (isId ? 'Digitalisasi Gbr. 1' : 'Digitized Fig. 1')}</div>`,
    x,
    y
  );
}

function fmtNumComma(val, decimals = 2, isId = true) {
  const s = fmtZ(val, decimals);
  return isId ? s.replace('.', ',') : s;
}

/* ---------- Navigation ---------- */
function setView(viewName) {
  state.view = viewName;
  $$('.nav-item').forEach((btn) => {
    const active = btn.dataset.view === viewName;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  $$('.view-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `view-${viewName}`);
  });

  // Close mobile search drawer if open
  document.body.classList.remove('mobile-search-open');
  $('#mobile-search-toggle')?.setAttribute('aria-expanded', 'false');

  if (viewName === 'overview') {
    setTimeout(() => {
      overviewGlobe?.resize();
      renderOverviewCharts();
    }, 30);
  } else if (viewName === 'globe') {
    ensureExpandedGlobe();
    setTimeout(() => {
      expandedGlobe?.resize();
      updateExpandedSidePanel();
    }, 30);
  } else if (viewName === 'timeline') {
    setTimeout(renderStage1View, 30);
  } else if (viewName === 'global155') {
    setTimeout(renderStage2View, 30);
  } else if (viewName === 'yearly') {
    setTimeout(renderYearlyView, 30);
  } else if (viewName === 'paper') {
    renderPaperView();
  }
  applyLanguage(state.lang);
}

/* ---------- Central State Sync ---------- */
function syncGlobes(fly = false) {
  overviewGlobe?.setState({ layer: state.layer, year: state.year, L: state.L, selectedCode: state.selectedCode, fly });
  expandedGlobe?.setState({ layer: state.layer, year: state.year, L: state.L, selectedCode: state.selectedCode, fly });
}

/* ---------- Right Panel: Focused Currency Inspector ---------- */
function updateFocusInspector() {
  const isId = state.lang === 'id';
  const c = CURRENCY_BY_CODE[state.selectedCode] || CURRENCY_BY_CODE.IDR;
  const z = c.yearly[state.year] ?? c.z2026;
  const idrZ = CURRENCY_BY_CODE.IDR.yearly[state.year] ?? 2.51927;
  const cls = classifyZLocalized(z, state.L, state.lang);
  const delta = z - idrZ;

  const isoBox = $('#focus-iso-box');
  if (isoBox) {
    isoBox.textContent = c.code;
    isoBox.className = `focus-iso-box mono ${cls.key}`;
  }
  $('#focus-title').textContent = c.name;
  $('#focus-sub').textContent = `${c.country} · ${c.region}${state.year === 2026 ? ` · #${c.rank2026} / 155` : ''}`;
  $('#focus-year-note').textContent = c.isIDR
    ? `${state.year} · ${isId ? 'Mata Uang Fokus' : 'Focal Currency'}`
    : `${state.year} · Δ vs IDR: ${fmtNumComma(delta, 2, isId)}σ`;
  $('#focus-prov-badge').textContent = c.paperExact && state.year === 2026
    ? (isId ? 'Eksak Tabel 2' : 'Table 2 Exact')
    : (isId ? 'Rekon. Gbr. 2–6' : 'Fig. 2–6 Recon.');

  const zVal = $('#focus-z-val');
  if (zVal) {
    zVal.textContent = `${fmtNumComma(z, c.paperExact && state.year === 2026 ? 2 : 2, isId)}σ`;
    zVal.className = `focus-z tabular ${cls.key}`;
  }

  // Update hairline position track (-4σ to +4σ domain)
  const clampPct = (v) => Math.max(2, Math.min(98, ((v + 4) / 8) * 100));
  const dotPct = clampPct(z);
  const uclPct = clampPct(state.L);
  const fillEl = $('#focus-track-fill');
  const dotEl = $('#focus-track-dot');
  const uclEl = $('#focus-track-ucl');
  if (uclEl) uclEl.style.left = `${uclPct}%`;
  if (fillEl) {
    const left = Math.min(50, dotPct);
    const width = Math.abs(dotPct - 50);
    fillEl.style.left = `${left}%`;
    fillEl.style.width = `${width}%`;
    fillEl.style.background = cls.color;
  }
  if (dotEl) {
    dotEl.style.left = `${dotPct}%`;
    dotEl.className = `track-dot ${cls.key}`;
  }
  $('#focus-track-lcl-lbl').textContent = `LCL −${state.L.toFixed(1).replace('.', isId ? ',' : '.')}`;
  $('#focus-track-ucl-lbl').textContent = `UCL +${state.L.toFixed(1).replace('.', isId ? ',' : '.')}`;

  if (c.isIDR) {
    const reg = YEARLY_REGIMES.find((r) => r.year === state.year) || YEARLY_REGIMES[4];
    const headline = isId ? reg.headlineId : reg.headline;
    if (isId) {
      $('#focus-desc').textContent =
        z > state.L
          ? `${headline}. Memperlebar ke L = 3 menggeser UCL ke +3,0σ (99,7%) dan menutupi pelanggaran ini.`
          : state.L >= 3 && z > 2.0
            ? `Tertutupi oleh L = ${state.L.toFixed(1).replace('.', ',')}. Pada L = 2,0 standar paper, IDR melewati UCL.`
            : `${headline}. Berada di dalam batas kendali statistik pada ${state.year}.`;
    } else {
      $('#focus-desc').textContent =
        z > state.L
          ? `${headline}. Widening to L = 3 shifts UCL to +3.0σ (99.7%), masking this breach.`
          : state.L >= 3 && z > 2.0
            ? `Masked at L = ${state.L.toFixed(1)}. At the paper baseline L = 2.0, IDR breaches UCL.`
            : `${headline}. Within statistical control limits for ${state.year}.`;
    }
  } else {
    $('#focus-desc').textContent = isId
      ? delta > 0
        ? `${c.code} (${c.country}) melemah ${fmtNumComma(delta, 2, true)}σ lebih dalam dibanding IDR terhadap SDR pada ${state.year}.`
        : `${c.code} (${c.country}) lebih tangguh ${fmtNumComma(Math.abs(delta), 2, true)}σ dibanding IDR terhadap SDR pada ${state.year}.`
      : delta > 0
        ? `${c.code} (${c.country}) weakened ${fmtZ(delta, 2)}σ more than IDR against SDR in ${state.year}.`
        : `${c.code} (${c.country}) held ${Math.abs(delta).toFixed(2)}σ stronger than IDR against SDR in ${state.year}.`;
  }

  // Sync active highlight inside Top 10 queue
  $$('#top10-queue .queue-row').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.qCode === c.code);
  });
}

function buildTop10Queue() {
  const isId = state.lang === 'id';
  const wrap = $('#top10-queue');
  if (!wrap) return;
  wrap.innerHTML = TOP10_TABLE2.map((d) => {
    const z = CURRENCY_BY_CODE[d.code]?.yearly[state.year] ?? d.z;
    const cls = classifyZLocalized(z, state.L, state.lang);
    const active = state.selectedCode === d.code;
    return `<button type="button" class="queue-row${active ? ' active' : ''}${d.code === 'IDR' ? ' is-idr' : ''}" data-q-code="${d.code}" role="listitem" aria-label="#${d.rank} ${d.code} ${d.country}, Z ${fmtNumComma(z, 2, isId)} sigma, ${cls.text}">
      <span class="q-rank mono">${String(d.rank).padStart(2, '0')}</span>
      <span class="q-badge ${cls.key}" aria-hidden="true">${cls.glyph}</span>
      <span class="q-info">
        <strong class="q-code">${d.code}</strong>
        <span class="q-country">${d.country}</span>
      </span>
      <span class="q-z mono ${cls.key}">${fmtNumComma(z, 2, isId)}σ</span>
    </button>`;
  }).join('');

  $$('#top10-queue .queue-row').forEach((btn) => {
    btn.addEventListener('click', () => selectCurrency(btn.dataset.qCode, true));
  });
}

/* ---------- Hero + Right Panel + Dock State Sync ---------- */
function updateCockpitUI() {
  const isId = state.lang === 'id';
  const idrZ = CURRENCY_BY_CODE.IDR.yearly[state.year] ?? 2.51927;
  const breached = idrZ > state.L;
  const maskedAtL3 = state.L >= 3 && idrZ > 2.0 && idrZ <= state.L;
  const reg = YEARLY_REGIMES.find((r) => r.year === state.year) || YEARLY_REGIMES[4];
  const counts = computeBandCounts(state.year, state.L);
  const lStr = state.L.toFixed(1).replace('.', isId ? ',' : '.');

  $('#globe-chip-text').textContent = isId
    ? `155 FX · 10 Eksak + 145 Rekon. · ${state.year}`
    : `155 FX · 10 Exact + 145 Recon. · ${state.year}`;

  $('#hero-subtitle').textContent = isId
    ? breached
      ? `Peringkat #7 dari 155 mata uang · Melewati UCL (+${lStr}σ) pada ${state.year === 2026 ? 'Apr 2026' : state.year}`
      : maskedAtL3
        ? `Peringkat #7 dari 155 · Tertutupi oleh batas kendali L = ${lStr} (99,7%)`
        : `${reg.positionLabelId} · Dalam kendali statistik (${state.year})`
    : breached
      ? `Rank #7 of 155 global currencies · Above UCL (+${lStr}σ) in ${state.year === 2026 ? 'Apr 2026' : state.year}`
      : maskedAtL3
        ? `Rank #7 of 155 · Masked under widened L = ${lStr} (99.7%)`
        : `${reg.positionLabel} · Within control limits (${state.year})`;

  // Left-edge borderless KPIs
  const rateVal = state.year === 2026 ? 23757 : reg.idrSdrAvg;
  const rateEl = $('.hkpi-val');
  if (rateEl) {
    rateEl.innerHTML = `${Math.round(rateVal).toLocaleString(isId ? 'id-ID' : 'en-US')}<span>Rp/SDR</span>`;
  }
  $('#hkpi-label-rate').textContent = state.year === 2026
    ? (isId ? 'IDR / SDR · Apr 2026' : 'IDR / SDR · Apr 2026')
    : (isId ? `Rata-rata IDR / SDR · ${state.year}` : `Avg IDR / SDR · ${state.year}`);

  $('#kpi-z-val').innerHTML = `${fmtNumComma(idrZ, 2, isId)}<span>σ</span>`;
  $('#kpi-z-val').className = `hkpi-val tabular ${breached ? 'crit-text' : maskedAtL3 ? 'safe-text' : ''}`;
  $('#hkpi-label-z').textContent = state.year === 2026
    ? (isId ? 'Z-Score IDR · Peringkat #7 / 155' : 'IDR Z-Score · Rank #7 / 155')
    : (isId ? `Z-Score IDR · ${state.year}` : `IDR Z-Score · ${state.year}`);

  $('#kpi-breach-val').innerHTML = `${counts.crit}<span>/ 155</span>`;
  $('#hkpi-label-breach').textContent = isId
    ? `Melewati UCL (L = ${lStr})`
    : `Above UCL (L = ${lStr})`;

  // Bottom callout & white CTA
  const calloutIcon = $('#idr-alert-icon');
  if (calloutIcon) {
    calloutIcon.setAttribute('class', `callout-icon ${breached ? 'crit' : 'safe'}`);
    calloutIcon.innerHTML = breached
      ? '<path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />'
      : '<path d="M20 6 9 17l-5-5" />';
  }
  $('#idr-alert-text').textContent = isId
    ? breached
      ? `IDR · Di Luar Kendali (> ${lStr}σ)`
      : maskedAtL3
        ? `IDR · Tertutupi pada L = ${lStr}`
        : `IDR · Terkendali (${state.year})`
    : breached
      ? `IDR · Out of Control (> ${lStr}σ)`
      : maskedAtL3
        ? `IDR · Masked at L = ${lStr}`
        : `IDR · In Control (${state.year})`;
  const posShort = (isId ? reg.positionLabelId : reg.positionLabel)
    .replace('Batas Kendali Atas (UCL)', 'UCL')
    .replace('Garis Pusat (CL)', 'CL')
    .replace('Upper Control Limit (UCL)', 'UCL')
    .replace('Center Line (CL)', 'CL');
  $('#regime-status-text').textContent = `${breached ? '!' : '✓'} ${state.year} · ${posShort} · ${fmtIDR(state.year === 2026 ? 23757.34 : reg.idrSdrAvg, state.year === 2026 ? 2 : 0)}`;

  $('#hero-cta-text').textContent = state.L >= 3
    ? (isId ? 'Kembalikan L = 2' : 'Restore L = 2')
    : (isId ? 'Simulasi L = 3' : 'Simulate L = 3');

  // Dock L stepper & year slider
  const topL = $('#top-l-toggle');
  topL.classList.toggle('masked', !breached);
  $('#top-l-text').textContent = `L = ${state.L.toFixed(1)}`;
  const yrSlider = $('#dock-year-slider');
  if (yrSlider) yrSlider.value = String(state.year);
  const yrLabel = $('#dock-year-label');
  if (yrLabel) yrLabel.textContent = String(state.year);

  // Right-panel 3-dash L selector
  $$('[data-dash-l]').forEach((seg) => {
    const val = Number(seg.dataset.dashL);
    const active = Math.abs(val - state.L) < 0.05;
    seg.classList.toggle('active', active);
    seg.classList.toggle('crit', active && val <= 2.5 && idrZ > val);
    seg.classList.toggle('safe', active && (val >= 3.0 || idrZ <= val));
  });
  $('#dash-conf-val').textContent = `${twoSidedConfidencePct(state.L).toFixed(1).replace('.', isId ? ',' : '.')}%`;

  // Section kickers & labels in active language
  $('#panel-focus-kicker').textContent = isId ? 'Fokus Mata Uang' : 'Currency Focus';
  $('#panel-mix-kicker').textContent = isId ? 'Komposisi SDR & Kendali' : 'SDR & Control Mix';
  $('#queue-title').textContent = isId ? '10 Teratas > UCL (Tabel 2)' : 'Top 10 > UCL (Table 2)';
  $('#queue-view-all').textContent = isId ? 'Semua 155 →' : 'All 155 →';
  $('#dash-l-label').textContent = isId ? 'Sensitivitas (L)' : 'Sensitivity (L)';
  $('#dash-paper-label').textContent = isId ? 'Makalah SNSA V' : 'SNSA V Paper';
  $('#findings-view-all').textContent = isId ? 'Abstrak, Sitasi & CSV →' : 'Abstract, Cite & CSV →';

  $$('[data-hero-chart="spline"]').forEach((b) => { b.textContent = isId ? 'Linimasa' : 'Timeline'; });
  $$('[data-hero-chart="top10"]').forEach((b) => { b.textContent = isId ? '10 Teratas' : 'Top 10'; });

  updateFocusInspector();
  buildTop10Queue();
}

function setYear(yr, userInitiated = false) {
  state.year = Number(yr);
  const s2Sel = $('#s2-year-select');
  if (s2Sel) s2Sel.value = String(state.year);
  syncGlobes(false);
  updateCockpitUI();
  renderOverviewCharts();
  if (state.view === 'global155') renderStage2View();
  if (state.view === 'yearly') renderYearlyView();
  if (state.view === 'globe') updateExpandedSidePanel();
  if (userInitiated) {
    const idrZ = CURRENCY_BY_CODE.IDR.yearly[state.year] ?? 2.52;
    announce(
      state.lang === 'id'
        ? `Tahun diubah ke ${state.year}, IDR Z-score ${fmtNumComma(idrZ, 2, true)} sigma.`
        : `Year changed to ${state.year}, IDR Z-score ${fmtZ(idrZ, 2)} sigma.`
    );
  }
}

function setL(val) {
  state.L = Math.max(1.5, Math.min(3.5, Number(val)));
  const slider = $('#l-slider');
  if (slider) slider.value = String(state.L);
  $$('[data-set-l]').forEach((b) => b.classList.toggle('active', Number(b.dataset.setL) === state.L));
  syncGlobes(false);
  updateCockpitUI();
  renderOverviewCharts();
  if (state.view === 'timeline') renderStage1View();
  if (state.view === 'global155') renderStage2View();
  if (state.view === 'yearly') renderYearlyView();
  if (state.view === 'paper') renderPaperSimStats();
  if (state.view === 'globe') updateExpandedSidePanel();
  const idrZ = CURRENCY_BY_CODE.IDR.yearly[state.year] ?? 2.52;
  const breached = idrZ > state.L;
  announce(
    state.lang === 'id'
      ? `Batas kendali L diubah ke ${state.L.toFixed(1)}. Status IDR: ${breached ? 'di luar kendali' : 'terkendali'}.`
      : `Control limit L changed to ${state.L.toFixed(1)}. IDR status: ${breached ? 'out of control' : 'in control'}.`
  );
}

function stepL(dir) {
  let idx = L_STEPS.findIndex((s) => Math.abs(s - state.L) < 0.05);
  if (idx === -1) idx = state.L < 2 ? 0 : state.L < 2.5 ? 1 : state.L < 3 ? 2 : 3;
  const next = L_STEPS[Math.max(0, Math.min(L_STEPS.length - 1, idx + dir))];
  setL(next);
}

function setLayer(layer) {
  state.layer = layer;
  $$('.layer-tab, #exp-globe-layers .filter-chip').forEach((b) => {
    b.classList.toggle('active', b.dataset.layer === layer);
  });
  syncGlobes(false);
}

function selectCurrency(code, fly = true) {
  if (!CURRENCY_BY_CODE[code]) return;
  state.selectedCode = code;
  syncGlobes(fly);
  updateFocusInspector();
  if (state.view === 'globe') updateExpandedSidePanel();
  if (state.view === 'global155') renderStage2View();
  if (state.heroChartMode === 'top10') renderOverviewCharts();
  const c = CURRENCY_BY_CODE[code];
  const z = c.yearly[state.year] ?? c.z2026;
  announce(
    state.lang === 'id'
      ? `Fokus mata uang: ${c.code} ${c.country}, Z-score ${fmtNumComma(z, 2, true)} sigma.`
      : `Focused currency: ${c.code} ${c.country}, Z-score ${fmtZ(z, 2)} sigma.`
  );
}

/* ---------- Overview Charts ---------- */
function renderOverviewCharts() {
  renderRadialMix($('#radial-svg-wrap'), $('#radial-legend'), state.mixMode, state.year, state.L, state.lang);
  const heroChartEl = $('#elevation-chart-area');
  if (!heroChartEl) return;
  if (state.heroChartMode === 'top10') {
    renderCapsuleTrajectory(heroChartEl, 'top10', state, (_, key) => selectCurrency(key, true));
  } else {
    renderElevationControlChart(
      heroChartEl,
      state,
      (yr) => {
        stopPlay();
        setYear(yr, true);
      },
      handleMonthHover
    );
  }
}

function handleAtlasError() {
  const chip = $('#globe-chip-text');
  const msg =
    state.lang === 'id'
      ? 'Peta offline · menampilkan graticule & 155 titik'
      : 'Map atlas offline · showing graticule & 155 beacons';
  if (chip) chip.textContent = msg;
  announce(msg);
}

/* ---------- Expanded Globe View ---------- */
function ensureExpandedGlobe() {
  if (expandedGlobe) return;
  const mount = $('#expanded-globe-mount');
  expandedGlobe = new RupiahGlobe(mount, {
    scaleTarget: $('#view-globe .globe-collar-wrap'),
    layer: state.layer,
    year: state.year,
    L: state.L,
    selectedCode: state.selectedCode,
    onSelectCurrency: (code) => selectCurrency(code, true),
    onHoverCurrency: handleGlobeHover,
    onAtlasError: handleAtlasError
  });
}

function updateExpandedSidePanel() {
  const isId = state.lang === 'id';
  const c = CURRENCY_BY_CODE[state.selectedCode] || CURRENCY_BY_CODE.IDR;
  const z = c.yearly[state.year] ?? c.z2026;
  const cls = classifyZLocalized(z, state.L, state.lang);
  const prov = c.paperExact && state.year === 2026
    ? (isId ? 'Eksak Tabel 2' : 'Exact Table 2 value')
    : (isId ? 'Rekonstruksi Gbr. 2–6' : 'Reconstructed from Figs. 2–6');
  $('#exp-sel-title').textContent = `${c.code} · ${c.name}`;
  $('#exp-sel-sub').textContent = `${c.country} · ${c.region} · ${prov}`;
  $('#exp-sel-z').textContent = `${fmtNumComma(z, c.paperExact && state.year === 2026 ? 4 : 2, isId)}σ`;
  $('#exp-sel-z').style.color = cls.color;
  $('#exp-sel-status').textContent = `${cls.glyph} ${cls.text}`;
  $('#exp-sel-desc').textContent = c.isIDR
    ? (isId
        ? `Pada 30 April 2026, IDR mencapai Rp 23.757,34/SDR (Z = +2,51927, Peringkat #7 dari 155). Pada L = ${state.L.toFixed(1)}, IDR berstatus ${z > state.L ? 'Di Luar Kendali (> UCL)' : 'di dalam batas kendali yang diperlebar'}.`
        : `At 30 April 2026, IDR hit Rp 23,757.34/SDR (Z = +2.51927, Rank #7 of 155). Under L = ${state.L.toFixed(1)}, IDR is ${z > state.L ? 'Out of Control (> UCL)' : 'within the widened limit'}.`)
    : (isId
        ? `${c.name} (${c.country}) berada pada ${fmtNumComma(z, 2, true)}σ relatif terhadap rata-rata lintas negara tahun ${state.year} (${fmtNumComma(z - (CURRENCY_BY_CODE.IDR.yearly[state.year] ?? 2.52), 2, true)}σ dibanding IDR).`
        : `${c.name} (${c.country}) sits at ${fmtZ(z, 2)}σ relative to the global cross-sectional mean in ${state.year} (${fmtZ(z - (CURRENCY_BY_CODE.IDR.yearly[state.year] ?? 2.52), 2)}σ vs IDR).`);
}

/* ---------- Stage 1 View ---------- */
function renderStage1View() {
  const isId = state.lang === 'id';
  const box = $('#stage1-chart-box');
  const lim = renderFullStage1Chart(box, state.L, handleMonthHover);

  const nBreach = IDR_MONTHLY_SERIES.filter((d) => d.idr > lim.ucl).length;
  $('#stage1-stats').innerHTML = isId
    ? `
    <div class="stat-box"><span>Garis Pusat (CL)</span><strong class="mono">${fmtIDR(lim.cl, 0)}</strong><small>rata-rata 61 bulan</small></div>
    <div class="stat-box"><span>UCL (L = ${state.L.toFixed(1)})</span><strong class="mono" style="color:${state.L >= 3 ? '#4ADE80' : '#FCA5A5'}">${fmtIDR(lim.ucl, 0)}</strong><small>CL + ${state.L.toFixed(1)} × SD</small></div>
    <div class="stat-box"><span>LCL (L = ${state.L.toFixed(1)})</span><strong class="mono" style="color:#4ADE80">${fmtIDR(lim.lcl, 0)}</strong><small>Terendah Agu 2022: Rp 19.240</small></div>
    <div class="stat-box"><span>Pelanggaran &gt; UCL</span><strong class="mono">${nBreach}</strong><small>${nBreach > 0 ? 'Apr 2026 (Rp 23.757)' : 'Tertutupi oleh lebar L'}</small></div>`
    : `
    <div class="stat-box"><span>Center Line (CL)</span><strong class="mono">${fmtIDR(lim.cl, 0)}</strong><small>61-month mean</small></div>
    <div class="stat-box"><span>UCL (L = ${state.L.toFixed(1)})</span><strong class="mono" style="color:${state.L >= 3 ? '#4ADE80' : '#FCA5A5'}">${fmtIDR(lim.ucl, 0)}</strong><small>CL + ${state.L.toFixed(1)} × SD</small></div>
    <div class="stat-box"><span>LCL (L = ${state.L.toFixed(1)})</span><strong class="mono" style="color:#4ADE80">${fmtIDR(lim.lcl, 0)}</strong><small>Aug 2022 trough: Rp 19,240</small></div>
    <div class="stat-box"><span>Breaches &gt; UCL</span><strong class="mono">${nBreach}</strong><small>${nBreach > 0 ? 'Apr 2026 (Rp 23,757)' : 'Masked by L width'}</small></div>`;

  $('#table1-body').innerHTML = TABLE1_EXACT.map((r) => {
    const over = r.idr > lim.ucl;
    const statusText = over
      ? (isId ? '! > Melewati UCL' : '! > UCL Breach')
      : (isId ? '✓ Terkendali' : '✓ In Control');
    return `<tr>
      <td class="mono">${r.date}</td>
      <td class="mono">$${r.usd.toFixed(2)}</td>
      <td class="mono">€${r.eur.toFixed(2)}</td>
      <td class="mono"><strong>${fmtIDR(r.idr, 2)}</strong></td>
      <td><span class="status-pill ${over ? 'crit' : 'safe'}">${statusText}</span></td>
    </tr>`;
  }).join('');
}

/* ---------- Stage 2 View ---------- */
function renderStage2View() {
  const isId = state.lang === 'id';
  const box = $('#stage2-chart-box');
  renderFullStage2Chart(
    box,
    state.year,
    state.L,
    state.selectedCode,
    (c, z, x, y) => {
      if (!c) return showTooltip(null);
      const cls = classifyZLocalized(z, state.L, state.lang);
      const prov = c.paperExact && state.year === 2026
        ? (isId ? 'Eksak Tabel 2' : 'Exact Table 2')
        : (isId ? 'Rekonstruksi' : 'Reconstructed');
      showTooltip(
        `<strong class="mono" style="color:${cls.color}">${c.code} · ${c.country}</strong>
         <div class="mono" style="margin-top:2px;">Z = ${fmtZ(z, c.paperExact && state.year === 2026 ? 4 : 2)} · ${cls.glyph} ${cls.text}</div>
         <div style="font-size:10px;color:rgba(245,247,250,0.58);margin-top:2px;">${prov}</div>`,
        x,
        y
      );
    },
    (code) => {
      state.selectedCode = code;
      setView('overview');
      setTimeout(() => selectCurrency(code, true), 60);
    }
  );

  let rows = [...CURRENCIES_155];
  if (state.s2Filter === 'top10') rows = rows.filter((c) => c.isTop10);
  if (state.s2Filter === 'sdr') rows = rows.filter((c) => c.isSDR || c.isIDR);

  const mul = state.sortDir === 'asc' ? 1 : -1;
  rows.sort((a, b) => {
    const za = a.yearly[state.year] ?? a.z2026;
    const zb = b.yearly[state.year] ?? b.z2026;
    if (state.sortKey === 'rank') return (zb - za) * -mul;
    if (state.sortKey === 'z') return (za - zb) * mul;
    if (state.sortKey === 'code') return a.code.localeCompare(b.code) * mul;
    if (state.sortKey === 'country') return a.country.localeCompare(b.country) * mul;
    return 0;
  });

  const ranked = [...CURRENCIES_155].sort((a, b) => (b.yearly[state.year] ?? b.z2026) - (a.yearly[state.year] ?? a.z2026));
  const rankMap = Object.fromEntries(ranked.map((c, i) => [c.code, i + 1]));

  $('#table155-body').innerHTML = rows
    .map((c) => {
      const z = c.yearly[state.year] ?? c.z2026;
      const cls = classifyZLocalized(z, state.L, state.lang);
      const rank = state.year === 2026 && c.table2Rank ? c.table2Rank : rankMap[c.code];
      const prov = c.paperExact && state.year === 2026
        ? (isId ? 'Eksak Tabel 2' : 'Table 2 Exact')
        : (isId ? 'Rekon. Gbr. 2–6' : 'Fig. 2–6 Recon.');
      return `<tr class="${c.isIDR ? 'is-idr' : ''}" data-row-code="${c.code}" tabindex="0" role="button" aria-label="${c.code} ${c.country}, Z ${fmtZ(z, 2)}, ${cls.text}">
        <td class="mono">#${rank}</td>
        <td class="mono"><strong>${c.code}</strong></td>
        <td>${c.country}</td>
        <td style="color:var(--ink-muted)">${c.region}</td>
        <td class="mono" style="color:${cls.color}"><strong>${fmtZ(z, c.paperExact && state.year === 2026 ? 5 : 3)}</strong></td>
        <td><span class="status-pill ${cls.key}">${cls.glyph} ${cls.text}</span></td>
        <td style="font-size:11px;color:var(--ink-dim)">${prov}</td>
      </tr>`;
    })
    .join('');

  const activateRow = (tr) => {
    const code = tr.dataset.rowCode;
    state.selectedCode = code;
    setView('overview');
    setTimeout(() => selectCurrency(code, true), 60);
  };
  $$('#table155-body tr').forEach((tr) => {
    tr.addEventListener('click', () => activateRow(tr));
    tr.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activateRow(tr);
      }
    });
  });
}

/* ---------- Yearly 2022–2026 View ---------- */
function renderYearlyView() {
  const isId = state.lang === 'id';
  const wrap = $('#yearly-cards');
  wrap.innerHTML = YEARLY_REGIMES.map((r) => {
    const over = r.idrZ > state.L;
    const statusLabel = over ? '! > UCL' : (isId ? r.statusId : r.status);
    const posLabel = isId ? r.positionLabelId : r.positionLabel;
    return `<button type="button" class="year-card${r.year === state.year ? ' active' : ''}" data-yr="${r.year}" aria-pressed="${r.year === state.year}">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="mono" style="font-size:15px;">${r.year}</strong>
        <span class="status-pill ${over ? 'crit' : r.tone}">${statusLabel}</span>
      </div>
      <div class="mono" style="font-size:19px;font-weight:700;color:${over ? '#FCA5A5' : '#93C5FD'}">${fmtNumComma(r.idrZ, 2, isId)}σ</div>
      <div style="font-size:11px;color:var(--ink-muted);">${posLabel}</div>
    </button>`;
  }).join('');

  $$('#yearly-cards .year-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      stopPlay();
      setYear(Number(btn.dataset.yr), true);
    });
  });

  const reg = YEARLY_REGIMES.find((r) => r.year === state.year) || YEARLY_REGIMES[4];
  $('#yearly-detail-card').innerHTML = `
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:center;">
      <h3>${reg.year} — ${isId ? reg.headlineId : reg.headline}</h3>
      <span class="mono" style="font-size:11px;color:var(--ink-muted);">${isId ? 'Rata-rata IDR/SDR' : 'Avg IDR/SDR'} ≈ ${fmtIDR(reg.idrSdrAvg, 0)}</span>
    </div>
    <p>${isId ? reg.summaryId : reg.summary}</p>`;

  renderFullStage2Chart(
    $('#yearly-chart-box'),
    state.year,
    state.L,
    'IDR',
    (c, z, x, y) => {
      if (!c) return showTooltip(null);
      showTooltip(`<strong class="mono">${c.code} (${state.year})</strong><div>Z = ${fmtZ(z, 2)}</div>`, x, y);
    },
    (code) => selectCurrency(code, true)
  );
}

/* ---------- Paper & Method View ---------- */
function renderPaperSimStats() {
  const isId = state.lang === 'id';
  const counts = computeBandCounts(2026, state.L);
  const idrBreach = CURRENCY_BY_CODE.IDR.z2026 > state.L;
  $('#sim-stats').innerHTML = isId
    ? `
    <div class="stat-box"><span>Faktor L</span><strong class="mono">${state.L.toFixed(1)}</strong><small>Paper menggunakan 2,0</small></div>
    <div class="stat-box"><span>Selang Kepercayaan (2 Sisi)</span><strong class="mono">${twoSidedConfidencePct(state.L).toFixed(1)}%</strong><small>1 sisi: ${oneSidedConfidencePct(state.L).toFixed(1)}%</small></div>
    <div class="stat-box"><span>FX &gt; UCL (2026)</span><strong class="mono">${counts.crit}</strong><small>dari 155 mata uang</small></div>
    <div class="stat-box"><span>Status IDR</span><strong style="color:${idrBreach ? '#FCA5A5' : '#4ADE80'}">${idrBreach ? '! Terdeteksi' : '✓ Tertutupi'}</strong><small>Z = +2,52σ</small></div>`
    : `
    <div class="stat-box"><span>L Factor</span><strong class="mono">${state.L.toFixed(1)}</strong><small>Paper uses 2.0</small></div>
    <div class="stat-box"><span>Two-Sided CI</span><strong class="mono">${twoSidedConfidencePct(state.L).toFixed(1)}%</strong><small>1-sided: ${oneSidedConfidencePct(state.L).toFixed(1)}%</small></div>
    <div class="stat-box"><span>FX &gt; UCL (2026)</span><strong class="mono">${counts.crit}</strong><small>out of 155 currencies</small></div>
    <div class="stat-box"><span>IDR Status</span><strong style="color:${idrBreach ? '#FCA5A5' : '#4ADE80'}">${idrBreach ? '! Flagged' : '✓ Masked'}</strong><small>Z = +2.52σ</small></div>`;
}

function renderPaperView() {
  const isId = state.lang === 'id';
  $('#paper-abstract').textContent = PAPER_META.abstractId;
  const simDesc = $('#paper-sim-desc');
  if (simDesc) {
    simDesc.innerHTML = isId
      ? 'Paper menetapkan <strong>L = 2</strong> agar anomali pada skor terstandarisasi (S ≈ 1) tetap terdeteksi. Geser <strong>L</strong> di bawah untuk melihat bagaimana pelebaran ke L = 3 (99,7%) menutupi penyimpangan IDR sebesar +2,52σ di seluruh dashboard.'
      : 'The paper sets <strong>L = 2</strong> so anomalies in standardized scores (S ≈ 1) remain detectable. Slide <strong>L</strong> below to see how widening to L = 3 (99.7%) masks IDR’s +2.52σ deviation across the entire dashboard.';
  }
  const macroDesc = $('#paper-macro-desc');
  if (macroDesc) {
    macroDesc.innerHTML = isId
      ? '<strong>Konteks Makroekonomi (Bag. I Paper):</strong> USD/IDR mencapai <strong>Rp 17.800</strong> (abstrak) / <strong>Rp 17.600</strong> (pendahuluan) pada Mei 2026 — melampaui puncak Krisis Moneter 1998 (~Rp 17.000), rentang 52 minggu Rp 16.085 – Rp 17.800,5 (+8,0% YoY). Bank Indonesia menahan BI-Rate di <strong>4,75%</strong> melalui intervensi Spot, Offshore NDF, dan Domestic DNDF.'
      : '<strong>Macroeconomic Context (Paper Sec. I):</strong> USD/IDR hit <strong>Rp 17,800</strong> (abstract) / <strong>Rp 17,600</strong> (intro) in May 2026 — surpassing the early-1998 Asian Financial Crisis (~Rp 17,000), 52-week range Rp 16,085 – Rp 17,800.5 (+8.0% YoY). Bank Indonesia held BI-Rate at <strong>4.75%</strong> with Spot, Offshore NDF, and Domestic DNDF stabilization.';
  }
  $('#authors-chips').innerHTML = PAPER_META.authors
    .map((a) => `<span class="author-chip${a.highlight ? ' me' : ''}">${a.name}<sup>${a.affil}</sup></span>`)
    .join('');
  $('#paper-sdr-list').innerHTML = SDR_BASKET.map(
    (b) => `
    <div class="paper-sdr-row">
      <span class="mono" style="width:34px;font-weight:700;color:${b.color}">${b.code}</span>
      <div class="mix-bar-track"><div style="width:${b.weight}%;height:100%;background:${b.color};border-radius:99px;"></div></div>
      <span class="mono" style="width:52px;text-align:right;">${b.weight.toFixed(2)}%</span>
    </div>`
  ).join('');
  $('#paper-refs').innerHTML = PAPER_META.references.map((r) => `<li>${r}</li>`).join('');
  renderPaperSimStats();
}

/* ---------- Search Autocomplete ---------- */
function initSearch() {
  const input = $('#currency-search');
  const box = $('#search-results');

  const renderResults = () => {
    const q = input.value.trim().toLowerCase();
    const matches = CURRENCIES_155.filter(
      (c) =>
        !q ||
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q) ||
        c.region.toLowerCase().includes(q)
    ).slice(0, 14);

    if (!matches.length) {
      const empty = document.createElement('div');
      empty.className = 'search-empty';
      const qRaw = input.value.trim();
      empty.textContent =
        state.lang === 'id'
          ? `Tidak ditemukan "${qRaw}" dalam 155 mata uang.`
          : `No match for "${qRaw}" in the 155-currency dataset.`;
      box.innerHTML = '';
      box.appendChild(empty);
    } else {
      box.innerHTML = matches
        .map((c) => {
          const z = c.yearly[state.year] ?? c.z2026;
          const cls = classifyZ(z, state.L);
          return `<button type="button" class="search-item" data-pick-code="${c.code}" role="option">
            <div class="search-item-left">
              <span class="search-code mono">${c.code}</span>
              <div style="min-width:0;">
                <div class="search-name">${c.country}</div>
                <div class="search-meta">${c.name}</div>
              </div>
            </div>
            <span class="search-z mono" style="color:${cls.color}">${fmtZ(z, 2)}</span>
          </button>`;
        })
        .join('');
    }
    box.classList.add('open');

    $$('[data-pick-code]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.pickCode;
        input.value = '';
        box.classList.remove('open');
        document.body.classList.remove('mobile-search-open');
        $('#mobile-search-toggle')?.setAttribute('aria-expanded', 'false');
        state.selectedCode = code;
        if (state.view !== 'overview') setView('overview');
        selectCurrency(code, true);
      });
    });
  };

  input.addEventListener('input', renderResults);
  input.addEventListener('focus', renderResults);
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-wrap') && !e.target.closest('#mobile-search-toggle')) {
      box.classList.remove('open');
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== input && document.activeElement.tagName !== 'INPUT') {
      e.preventDefault();
      document.body.classList.add('mobile-search-open');
      input.focus();
    } else if (e.key === 'Escape') {
      box.classList.remove('open');
      document.body.classList.remove('mobile-search-open');
      $('#mobile-search-toggle')?.setAttribute('aria-expanded', 'false');
    }
  });

  $('#mobile-search-toggle')?.addEventListener('click', () => {
    const open = document.body.classList.toggle('mobile-search-open');
    $('#mobile-search-toggle')?.setAttribute('aria-expanded', String(open));
    if (open) setTimeout(() => input.focus(), 60);
  });
}

/* ---------- Yearly Auto-Play ---------- */
function stopPlay() {
  state.playing = false;
  if (state.playTimer) {
    clearInterval(state.playTimer);
    state.playTimer = null;
  }
  const icon = $('#regime-play-icon');
  if (icon) icon.innerHTML = '<path d="M8 5.5v13l10-6.5L8 5.5Z" />';
  const yp = $('#yearly-play-btn');
  if (yp) yp.textContent = state.lang === 'id' ? '▶ Putar Progres' : '▶ Play Progression';
}

function togglePlay() {
  if (state.playing) return stopPlay();
  state.playing = true;
  const icon = $('#regime-play-icon');
  if (icon) icon.innerHTML = '<rect x="7" y="5" width="3.5" height="14" rx="1"/><rect x="13.5" y="5" width="3.5" height="14" rx="1"/>';
  const yp = $('#yearly-play-btn');
  if (yp) yp.textContent = state.lang === 'id' ? '⏸ Jeda' : '⏸ Pause';

  const years = [2022, 2023, 2024, 2025, 2026];
  let idx = years.indexOf(state.year);
  state.playTimer = setInterval(() => {
    idx = (idx + 1) % years.length;
    setYear(years[idx], false);
  }, 1600);
}

/* ---------- Paper Citation Copy & CSV Export ---------- */
let feedbackTimer = null;
function setPaperFeedback(msg) {
  const el = $('#paper-action-feedback');
  if (el) {
    el.textContent = msg;
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => { el.textContent = ''; }, 2600);
  }
  announce(msg);
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {}
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (_) {
    return false;
  }
}

function downloadCsv(filename, rows) {
  const escape = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = '\uFEFF' + rows.map((r) => r.map(escape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function initPaperActions() {
  const apa = 'Hidayat, Y., Fadani, R. I., Pradana, G. A., Immanuel, F. C., Alfarizi, M. F., Fitria, G., Doelah, N. J., Haq, A. S., Anwar, N. T. A., Nailah, S. Q., Amalia, N., Salwadifina, F., Mauludina, N. S., Manggala, M. F. A., Ghazy, B. S., Pratiwi, R. D., & Sejati, K. P. S. (2026). Analisis Performa Rupiah Terhadap Mata Uang Global Menggunakan X̄ Control Chart. BIAStatistics Special Issue (SNSA V 2026), 6(2), 63–70. https://biastatistics.statistics.unpad.ac.id/?journal=biastatistics-special-issue&page=article&op=view&path%5B%5D=365';
  const bibtex = `@article{hidayat2026rupiah,
  title   = {Analisis Performa Rupiah Terhadap Mata Uang Global Menggunakan X-Bar Control Chart},
  author  = {Hidayat, Yuyun and Fadani, Rayyan Ilyas and Pradana, Gregorius Adiyatma and Immanuel, Febrianggi Caesar and Alfarizi, Muhamad Fadhli and Fitria, Gisyaila and Doelah, Naura Jasmine and Haq, Arini Sabila and Anwar, Nur Tiara Azizah and Nailah, Siti Qanita and Amalia, Navira and Salwadifina, Fathia and Mauludina, Nurul Syfa and Manggala, Mutiara Faza Artha and Ghazy, Bilbina Sya'bania and Pratiwi, Rovita Dwi and Sejati, Kevin Pranandika Saputra},
  journal = {BIAStatistics Special Issue (SNSA V 2026)},
  volume  = {6},
  number  = {2},
  pages   = {63--70},
  year    = {2026},
  issn    = {2087-2590},
  url     = {https://biastatistics.statistics.unpad.ac.id/?journal=biastatistics-special-issue&page=article&op=view&path%5B%5D=365}
}`;

  $('#btn-copy-apa')?.addEventListener('click', async () => {
    const ok = await copyText(apa);
    setPaperFeedback(
      ok
        ? (state.lang === 'id' ? '✓ Sitasi APA disalin' : '✓ APA citation copied')
        : (state.lang === 'id' ? 'Gagal menyalin sitasi' : 'Could not copy citation')
    );
  });

  $('#btn-copy-bibtex')?.addEventListener('click', async () => {
    const ok = await copyText(bibtex);
    setPaperFeedback(
      ok
        ? (state.lang === 'id' ? '✓ BibTeX disalin' : '✓ BibTeX copied')
        : (state.lang === 'id' ? 'Gagal menyalin BibTeX' : 'Could not copy BibTeX')
    );
  });

  $('#btn-dl-csv-155')?.addEventListener('click', () => {
    const header = ['rank_2026', 'code', 'name', 'country', 'region', 'z_2022', 'z_2023', 'z_2024', 'z_2025', 'z_2026', 'status_L2', 'provenance'];
    const sorted = [...CURRENCIES_155].sort((a, b) => a.rank2026 - b.rank2026);
    const data = sorted.map((c) => [
      c.rank2026, c.code, c.name, c.country, c.region,
      c.yearly[2022], c.yearly[2023], c.yearly[2024], c.yearly[2025], c.z2026,
      classifyZ(c.z2026, 2).label,
      c.paperExact ? 'Table 2 Exact' : 'Reconstructed Fig. 2-6'
    ]);
    downloadCsv('rupiah-sdr-155-currencies.csv', [header, ...data]);
    setPaperFeedback(state.lang === 'id' ? '✓ CSV 155 FX diunduh' : '✓ 155-FX CSV downloaded');
  });

  $('#btn-dl-csv-t1')?.addEventListener('click', () => {
    const header = ['date', 'usd_per_sdr', 'eur_per_sdr', 'idr_per_sdr', 'provenance'];
    const data = TABLE1_EXACT.map((r) => [r.date, r.usd, r.eur, r.idr, 'Table 1 Exact']);
    downloadCsv('rupiah-sdr-table1-exact.csv', [header, ...data]);
    setPaperFeedback(state.lang === 'id' ? '✓ CSV Tabel 1 diunduh' : '✓ Table 1 CSV downloaded');
  });
}

/* ---------- Bootstrap ---------- */
function init() {
  overviewGlobe = new RupiahGlobe($('#overview-globe-mount'), {
    scaleTarget: $('#view-overview .globe-collar-wrap'),
    auraCanvas: $('#globe-aura-canvas'),
    layer: state.layer,
    year: state.year,
    L: state.L,
    selectedCode: state.selectedCode,
    onSelectCurrency: (code) => selectCurrency(code, true),
    onHoverCurrency: handleGlobeHover,
    onAtlasError: handleAtlasError
  });

  // Dock navigation
  $$('.nav-item').forEach((btn) => btn.addEventListener('click', () => setView(btn.dataset.view)));
  $('#open-paper-btn')?.addEventListener('click', () => setView('paper'));
  $('#findings-view-all')?.addEventListener('click', () => setView('paper'));
  $('#queue-view-all')?.addEventListener('click', () => setView('global155'));

  // Quick focus chips in expanded globe view
  $$('[data-focus-code]').forEach((btn) => {
    btn.addEventListener('click', () => selectCurrency(btn.dataset.focusCode, true));
  });

  // Layer tabs
  $$('.layer-tab, #exp-globe-layers .filter-chip').forEach((btn) => {
    btn.addEventListener('click', () => setLayer(btn.dataset.layer));
  });

  // Globe zoom & reset
  $('#globe-zoom-in')?.addEventListener('click', () => overviewGlobe?.setZoom(overviewGlobe.targetZoom + 0.14));
  $('#globe-zoom-out')?.addEventListener('click', () => overviewGlobe?.setZoom(overviewGlobe.targetZoom - 0.14));
  $('#globe-reset')?.addEventListener('click', () => {
    state.selectedCode = 'IDR';
    overviewGlobe?.resetView();
    updateFocusInspector();
  });

  // Hero white CTA & bottom dock L stepper & 3-dash preset
  $('#hero-primary-cta')?.addEventListener('click', () => setL(state.L >= 3 ? 2.0 : 3.0));
  $('#top-l-toggle')?.addEventListener('click', () => setL(state.L >= 3 ? 2.0 : 3.0));
  $('#dock-l-dec')?.addEventListener('click', () => stepL(-1));
  $('#dock-l-inc')?.addEventListener('click', () => stepL(1));
  $$('[data-dash-l]').forEach((seg) => seg.addEventListener('click', () => setL(Number(seg.dataset.dashL))));
  $$('[data-set-l]').forEach((btn) => btn.addEventListener('click', () => setL(Number(btn.dataset.setL))));
  $('#l-slider')?.addEventListener('input', (e) => setL(Number(e.target.value)));

  // Hero chart switcher (Timeline spline vs Top 10 bars)
  $$('[data-hero-chart]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.heroChartMode = btn.dataset.heroChart;
      $$('[data-hero-chart]').forEach((b) => b.classList.toggle('active', b === btn));
      renderOverviewCharts();
    });
  });

  // SDR / 155 FX mix toggle
  $$('[data-mix]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mixMode = btn.dataset.mix;
      $$('[data-mix]').forEach((b) => b.classList.toggle('active', b === btn));
      renderOverviewCharts();
    });
  });

  // Bottom dock year scrubber & auto-play
  $('#dock-year-slider')?.addEventListener('input', (e) => {
    stopPlay();
    setYear(Number(e.target.value), true);
  });
  $('#regime-play-btn')?.addEventListener('click', togglePlay);
  $('#yearly-play-btn')?.addEventListener('click', togglePlay);

  // Stage 2 filters & sorting
  $('#s2-year-select')?.addEventListener('change', (e) => setYear(Number(e.target.value), true));
  $$('[data-s2-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.s2Filter = btn.dataset.s2Filter;
      $$('[data-s2-filter]').forEach((b) => b.classList.toggle('active', b === btn));
      renderStage2View();
    });
  });
  $$('[data-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.sort;
      if (state.sortKey === k) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else {
        state.sortKey = k;
        state.sortDir = k === 'z' ? 'desc' : 'asc';
      }
      renderStage2View();
    });
  });

  // Debounced resize for crisp SVG widths
  let rTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(rTimer);
    rTimer = setTimeout(() => {
      if (state.view === 'overview') renderOverviewCharts();
      else if (state.view === 'timeline') renderStage1View();
      else if (state.view === 'global155') renderStage2View();
      else if (state.view === 'yearly') renderYearlyView();
    }, 120);
  });

  initSearch();
  initPaperActions();
  updateCockpitUI();
  renderOverviewCharts();
  renderPaperView();

  // Bilingual ID / EN switcher
  $$('[data-lang-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lang = btn.dataset.langBtn;
      updateCockpitUI();
      renderOverviewCharts();
      if (state.view === 'globe') updateExpandedSidePanel();
      if (state.view === 'timeline') renderStage1View();
      if (state.view === 'global155') renderStage2View();
      if (state.view === 'yearly') renderYearlyView();
      if (state.view === 'paper') renderPaperView();
      applyLanguage(state.lang);
      announce(state.lang === 'id' ? 'Bahasa diubah ke Bahasa Indonesia.' : 'Language switched to English.');
    });
  });
  applyLanguage(state.lang);
}

// Keep unused import check clean
void KEY_FINDINGS;

document.addEventListener('DOMContentLoaded', init);

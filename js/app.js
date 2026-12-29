/**
 * Rupiah SDR Observatory — Application Controller
 * Wires navigation rail, dual globe instances, search autocomplete, interactive L=2/L=3 simulation,
 * yearly progression scrubber, popover comparison card, charts, tables, and paper metadata.
 */

import {
  CURRENCIES_155,
  CURRENCY_BY_CODE,
  IDR_MONTHLY_SERIES,
  IDR_STAGE1_BASE,
  KEY_FINDINGS,
  PAPER_META,
  SDR_BASKET,
  TABLE1_EXACT,
  TOP10_TABLE2,
  YEARLY_REGIMES,
  classifyZ,
  classifyZLocalized,
  computeBandCounts,
  computeControlLimits,
  fmtIDR,
  fmtZ,
  oneSidedConfidencePct,
  twoSidedConfidencePct
} from './paper-data.js?v=polish14';
import { RupiahGlobe } from './globe.js?v=polish14';
import {
  renderCapsuleTrajectory,
  renderConfidenceSemiGauge,
  renderFullStage1Chart,
  renderFullStage2Chart,
  renderMiniSparkline,
  renderPopoverMiniChart,
  renderRadialMix
} from './charts.js?v=polish14';
import { applyLanguage, getSavedLanguage } from './i18n.js?v=polish14';

const state = {
  view: 'overview',
  layer: 'zscore',
  year: 2026,
  L: 2.0,
  selectedCode: 'IDR',
  mixMode: 'sdr',
  trajMode: 'top10',
  s2Filter: 'all',
  sortKey: 'rank',
  sortDir: 'asc',
  playing: false,
  playTimer: null,
   popoverOpen: false,
  lang: getSavedLanguage()
};

let overviewGlobe = null;
let expandedGlobe = null;
let lastPopoverTrigger = null;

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

/* ---------- Tooltip (GPU translate3d, cached dimensions — zero reflow lag) ---------- */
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
       <span style="font-size:9.5px;color:#A1A1AA">${prov}</span>
     </div>
     <div style="font-weight:600;margin-top:2px;">${currency.country}</div>
     <div class="mono" style="color:#F4F4F5;margin-top:2px;">Z = ${fmtZ(z, currency.paperExact && state.year === 2026 ? 4 : 2)} · ${cls.glyph} ${cls.text}</div>`,
    x,
    y
  );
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

  if (viewName === 'overview') {
    setTimeout(() => {
      overviewGlobe?.resize();
      renderOverviewCharts();
    }, 40);
  } else if (viewName === 'globe') {
    ensureExpandedGlobe();
    setTimeout(() => {
      expandedGlobe?.resize();
      updateExpandedSidePanel();
    }, 40);
  } else if (viewName === 'timeline') {
    setTimeout(renderStage1View, 40);
  } else if (viewName === 'global155') {
    setTimeout(renderStage2View, 40);
  } else if (viewName === 'yearly') {
    setTimeout(renderYearlyView, 40);
  } else if (viewName === 'paper') {
    renderPaperView();
  }
  if (state.lang === 'id') applyLanguage('id');
}

/* ---------- Popover Detail Card (Fjora "Pen 04 • Atlantic salmon" flow) ---------- */
function updatePopover() {
  const isId = state.lang === 'id';
  const c = CURRENCY_BY_CODE[state.selectedCode] || CURRENCY_BY_CODE.IDR;
  const z = c.yearly[state.year] ?? c.z2026;
  const idrZ = CURRENCY_BY_CODE.IDR.yearly[state.year] ?? 2.51927;
  const cls = classifyZLocalized(z, state.L, state.lang);
  const delta = z - idrZ;

  $('#pop-badge').className = `pop-badge ${cls.key}`;
  $('#pop-badge').textContent = `${cls.glyph} ${cls.text}`;
  const popMini = $('#pop-mini-chart');
  if (popMini) renderPopoverMiniChart(popMini, c, state.year, state.L);
  $('#pop-title').textContent = `${c.code} · ${c.name}`;
  $('#pop-sub').textContent = `${c.country} · ${c.region}${state.year === 2026 ? ` · ${isId ? 'Peringkat' : 'Rank'} #${c.rank2026} / 155` : ''}`;
  $('#pop-z').textContent = `${fmtZ(z, c.paperExact && state.year === 2026 ? 3 : 2)}σ`;
  $('#pop-z').style.color = cls.color;
  $('#pop-z-note').textContent =
    z > state.L
      ? (isId ? `Di atas UCL (+${state.L.toFixed(1)})` : `Above UCL (+${state.L.toFixed(1)})`)
      : z < -state.L
        ? (isId ? `Di bawah LCL (−${state.L.toFixed(1)})` : `Below LCL (−${state.L.toFixed(1)})`)
        : `UCL +${state.L.toFixed(1)}`;
  $('#pop-year').textContent = String(state.year);
  $('#pop-delta').textContent = c.isIDR ? (isId ? 'Fokus' : 'Focal') : `${fmtZ(delta, 2)}σ`;
  $('#pop-source').textContent = c.paperExact && state.year === 2026
    ? (isId ? 'Tabel 2' : 'Table 2')
    : (isId ? 'Gbr. 2–6' : 'Fig. 2–6');

  if (c.isIDR) {
    const reg = YEARLY_REGIMES.find((r) => r.year === state.year) || YEARLY_REGIMES[4];
    const headline = isId ? reg.headlineId : reg.headline;
    if (isId) {
      $('#pop-desc').textContent =
        z > state.L
          ? `${headline}. Memperlebar L = 3 menggeser UCL ke +3,0σ (99,7%) dan menutupi pelanggaran ini.`
          : state.L >= 3 && z > 2.0
            ? `Tertutupi oleh L = ${state.L.toFixed(1)} (UCL +${state.L.toFixed(1)}σ). Pada L = 2,0 standar paper, IDR menembus UCL.`
            : `${headline}. Berada di dalam batas kendali statistik untuk tahun ${state.year}.`;
      $('#pop-primary-cta').textContent = state.L >= 3 ? 'Kembalikan L = 2,0' : 'Simulasi L = 3 (99,7%)';
    } else {
      $('#pop-desc').textContent =
        z > state.L
          ? `${headline}. Widening to L = 3 shifts UCL to +3.0σ (99.7%), masking this breach.`
          : state.L >= 3 && z > 2.0
            ? `Masked by L = ${state.L.toFixed(1)} (UCL +${state.L.toFixed(1)}σ). At the paper's L = 2.0, IDR breaches UCL.`
            : `${headline}. Within statistical control limits for ${state.year}.`;
      $('#pop-primary-cta').textContent = state.L >= 3 ? 'Restore Paper L = 2.0' : 'Simulate L = 3 (99.7%)';
    }
  } else {
    if (isId) {
      const compare =
        delta > 0
          ? `${c.code} melemah lebih besar daripada IDR terhadap SDR pada ${state.year}.`
          : `${c.code} lebih tangguh daripada IDR terhadap SDR pada ${state.year}.`;
      $('#pop-desc').textContent = compare;
      $('#pop-primary-cta').textContent = state.L >= 3 ? 'Kembalikan L = 2,0' : 'Simulasi L = 3 (99,7%)';
    } else {
      const compare =
        delta > 0
          ? `${c.code} weakened more than IDR vs SDR in ${state.year}.`
          : `${c.code} proved more resilient than IDR vs SDR in ${state.year}.`;
      $('#pop-desc').textContent = `${compare}${c.table2Note ? ` (${c.table2Note})` : ''}`;
      $('#pop-primary-cta').textContent = state.L >= 3 ? 'Restore Paper L = 2.0' : 'Simulate L = 3 (99.7%)';
    }
  }
  $('#pop-secondary-cta').textContent = isId ? 'Lihat di Grafik 155 FX →' : 'Inspect in 155-FX Chart →';
}

function openPopover(code, triggerEl = null) {
  if (code) state.selectedCode = code;
  lastPopoverTrigger = triggerEl || (document.activeElement instanceof HTMLElement ? document.activeElement : $('#idr-alert-pill'));
  state.popoverOpen = true;
  updatePopover();
  $('#detail-popover').classList.add('open');
  $('.globe-hero')?.classList.add('popover-active');
  $('#idr-alert-pill').setAttribute('aria-expanded', 'true');
  syncGlobes(true);
  requestAnimationFrame(() => $('#pop-close-btn')?.focus());
}

function closePopover(restoreFocus = true) {
  if (!state.popoverOpen) return;
  state.popoverOpen = false;
  $('#detail-popover').classList.remove('open');
  $('.globe-hero')?.classList.remove('popover-active');
  $('#idr-alert-pill').setAttribute('aria-expanded', 'false');
  if (restoreFocus && lastPopoverTrigger && typeof lastPopoverTrigger.focus === 'function' && lastPopoverTrigger.isConnected) {
    lastPopoverTrigger.focus();
  }
  lastPopoverTrigger = null;
}

/* ---------- Central State Sync ---------- */
function syncGlobes(fly = false) {
  overviewGlobe?.setState({ layer: state.layer, year: state.year, L: state.L, selectedCode: state.selectedCode, fly });
  expandedGlobe?.setState({ layer: state.layer, year: state.year, L: state.L, selectedCode: state.selectedCode, fly });
}

function updateTopbarAndAlerts() {
  const isId = state.lang === 'id';
  const idrZ = CURRENCY_BY_CODE.IDR.yearly[state.year] ?? 2.51927;
  const breached = idrZ > state.L;
  const maskedAtL3 = state.L >= 3 && idrZ > 2.0 && idrZ <= state.L;

  const topL = $('#top-l-toggle');
  topL.classList.toggle('masked', !breached);
  $('#top-l-text').textContent = isId
    ? `L = ${state.L.toFixed(1)} · ${breached ? 'Melewati UCL' : maskedAtL3 ? 'Tertutupi' : 'Terkendali'}`
    : `L = ${state.L.toFixed(1)} · ${breached ? 'Breach' : maskedAtL3 ? 'Masked' : 'In Control'}`;

  const pill = $('#idr-alert-pill');
  pill.classList.toggle('crit', breached);
  pill.classList.toggle('recovered', !breached);
  const anchorRing = $('#idr-anchor-ring');
  if (anchorRing) anchorRing.classList.toggle('crit', breached);
  $('#idr-alert-text').textContent = isId
    ? breached
      ? `IDR · Di Luar Kendali (> ${state.L.toFixed(1)}σ)`
      : maskedAtL3
        ? `IDR · Tertutupi pada L = ${state.L.toFixed(1)} (99,7%)`
        : `IDR · Terkendali (${state.year})`
    : breached
      ? `IDR · Out of Control (> ${state.L.toFixed(1)}σ)`
      : maskedAtL3
        ? `IDR · Masked at L = ${state.L.toFixed(1)} (99.7%)`
        : `IDR · In Control (${state.year})`;
  $('#idr-alert-icon').innerHTML = breached
    ? '<path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />'
    : '<path d="M20 6 9 17l-5-5" />';

  $('#globe-chip-text').textContent = isId
    ? `155 FX · 10 Eksak + 145 Rekon. · ${state.year}`
    : `155 FX · 10 Exact + 145 Recon. · ${state.year}`;
  $('#kpi-z-year').textContent = String(state.year);
  $('#kpi-z-val').innerHTML = `${fmtZ(idrZ, 2)}<small>σ</small>`;
  $('#kpi-l-label').textContent = `L = ${state.L.toFixed(1)}`;

  const counts = computeBandCounts(state.year, state.L);
  const badge = $('#overview-badge');
  badge.className = `status-pill mono ${counts.crit > 0 ? 'crit' : 'safe'}`;
  badge.textContent = counts.crit > 0 ? `! ${counts.crit} > UCL` : `✓ 0 > UCL`;

  const reg = YEARLY_REGIMES.find((r) => r.year === state.year) || YEARLY_REGIMES[4];
  const regStatus = isId
    ? (breached ? 'Di Luar Kendali' : maskedAtL3 ? 'Tertutupi oleh L' : reg.statusId)
    : (breached ? 'Out of Control' : maskedAtL3 ? 'Masked by L' : reg.status);
  const regPos = (isId ? reg.positionLabelId : reg.positionLabel)
    .replace('Batas Kendali Atas (UCL)', 'UCL')
    .replace('Garis Pusat (CL)', 'CL')
    .replace('Upper Control Limit (UCL)', 'UCL')
    .replace('Center Line (CL)', 'CL');
  const regGlyph = breached ? '!' : maskedAtL3 ? '✓' : reg.tone === 'safe' ? '✓' : '▲';
  $('#regime-status-text').textContent = `${regGlyph} ${reg.year} · ${regStatus} (${regPos})`;
  $('#regime-status-text').style.color = breached ? '#FCA5A5' : maskedAtL3 ? '#4ADE80' : '#93C5FD';

  updateRegimeBars();
  if (state.popoverOpen) updatePopover();
}

function updateRegimeBars() {
  const isId = state.lang === 'id';
  const wrap = $('#regime-bars');
  wrap.innerHTML = '';
  YEARLY_REGIMES.forEach((reg) => {
    const lit = reg.year <= state.year;
    const crit = reg.idrZ > state.L;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `regime-seg${lit ? ' lit' : ''}${crit && lit ? ' crit' : ''}${reg.year === state.year ? ' active' : ''}`;
    btn.setAttribute('aria-pressed', String(reg.year === state.year));
    const pos = isId ? reg.positionLabelId : reg.positionLabel;
    btn.title = `${reg.year}: IDR Z ${fmtZ(reg.idrZ, 2)} (${pos})`;
    btn.setAttribute('aria-label', `${reg.year}, IDR Z ${fmtZ(reg.idrZ, 2)}, ${crit ? (isId ? 'di luar kendali' : 'out of control') : (isId ? 'terkendali' : 'in control')}`);
    btn.innerHTML = `<span class="regime-pill-bar">${lit ? `<span class="regime-glyph" aria-hidden="true">${crit ? '!' : '✓'}</span>` : ''}</span><span class="regime-year mono">${reg.year}</span>`;
    btn.addEventListener('click', () => {
      stopPlay();
      setYear(reg.year, true);
    });
    wrap.appendChild(btn);
  });
}

function setYear(yr, userInitiated = false) {
  state.year = Number(yr);
  const s2Sel = $('#s2-year-select');
  if (s2Sel) s2Sel.value = String(state.year);
  syncGlobes(false);
  buildTop10Matrix();
  updateTopbarAndAlerts();
  renderOverviewCharts();
  if (state.view === 'global155') renderStage2View();
  if (state.view === 'yearly') renderYearlyView();
  if (state.view === 'globe') updateExpandedSidePanel();
  if (userInitiated) {
    const idrZ = CURRENCY_BY_CODE.IDR.yearly[state.year] ?? 2.52;
    announce(
      state.lang === 'id'
        ? `Tahun diubah ke ${state.year}, IDR Z-score ${fmtZ(idrZ, 2)} sigma.`
        : `Year changed to ${state.year}, IDR Z-score ${fmtZ(idrZ, 2)} sigma.`
    );
  }
}

function setL(val) {
  state.L = Number(val);
  const slider = $('#l-slider');
  if (slider) slider.value = String(state.L);
  $$('[data-set-l]').forEach((b) => b.classList.toggle('active', Number(b.dataset.setL) === state.L));
  syncGlobes(false);
  buildTop10Matrix();
  updateTopbarAndAlerts();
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

function setLayer(layer) {
  state.layer = layer;
  $$('.layer-pill, #exp-globe-layers .filter-chip').forEach((b) => {
    b.classList.toggle('active', b.dataset.layer === layer);
  });
  syncGlobes(false);
}

function selectCurrency(code, openPop = true, triggerEl = null) {
  if (!CURRENCY_BY_CODE[code]) return;
  state.selectedCode = code;
  syncGlobes(true);
  if (state.view === 'overview' && openPop) openPopover(code, triggerEl);
  if (state.view === 'globe') updateExpandedSidePanel();
  if (state.view === 'global155') renderStage2View();
  renderOverviewCharts();
}

/* ---------- Overview Charts & Widgets ---------- */
function renderOverviewCharts() {
  const isId = state.lang === 'id';
  renderRadialMix($('#radial-svg-wrap'), $('#radial-legend'), state.mixMode, state.year, state.L, state.lang);
  $('#mix-sub').textContent = state.mixMode === 'sdr'
    ? (isId ? 'Bobot keranjang IMF (Agu 2023)' : 'IMF basket weights (Aug 2023)')
    : (isId ? `Sebaran ${state.year} vs L = ${state.L.toFixed(1)}` : `${state.year} dispersion vs L = ${state.L.toFixed(1)}`);

  const trajSubMap = isId
    ? {
        top10: 'Z-score terstandarisasi Tabel 2 vs UCL',
        annual: 'Perkembangan Z-score tahunan IDR (2022–2026)',
        monthly12: '12 bulan terakhir IDR/SDR (hingga Apr 2026)'
      }
    : {
        top10: 'Exact Table 2 standardized Z-scores vs UCL',
        annual: 'IDR annual Z-score progression (2022–2026)',
        monthly12: 'Latest 12 months IDR/SDR (ends Apr 2026)'
      };
  $('#traj-sub').textContent = trajSubMap[state.trajMode];
  const provBadge = $('#traj-prov-badge');
  if (provBadge) {
    const isExact = state.trajMode === 'top10';
    provBadge.textContent = isExact
      ? (isId ? 'Eksak Tabel 2' : 'Table 2 Exact')
      : (isId ? 'Rekon. Gbr. 1–6' : 'Fig. 1–6 Recon.');
    provBadge.classList.toggle('is-recon', !isExact);
  }
  renderCapsuleTrajectory($('#traj-chart-area'), state.trajMode, state, (mode, key) => {
    if (mode === 'top10') selectCurrency(key, true);
    else if (mode === 'annual') setYear(Number(key), true);
    else setView('timeline');
  });

  renderMiniSparkline(
    $('#spark-idr'),
    IDR_MONTHLY_SERIES.slice(-18).map((d) => d.idr),
    '#60A5FA'
  );
  renderMiniSparkline(
    $('#spark-z'),
    YEARLY_REGIMES.map((y) => y.idrZ),
    (CURRENCY_BY_CODE.IDR.yearly[state.year] ?? 2.52) > state.L ? '#EF4444' : '#4ADE80'
  );
  renderConfidenceSemiGauge($('#conf-gauge'), state.L);
}

function buildTop10Matrix() {
  const mat = $('#top10-matrix');
  mat.innerHTML = '';
  TOP10_TABLE2.forEach((d) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pen-dot mono${d.code === 'IDR' ? ' idr' : d.z > state.L ? ' breach' : ''}`;
    btn.textContent = d.code.slice(0, 2);
    btn.title = `#${d.rank} ${d.code} (${d.country}) · Z = ${d.z.toFixed(4)}`;
    btn.addEventListener('click', () => selectCurrency(d.code, true, btn));
    mat.appendChild(btn);
  });
}

function buildFindingsList() {
  const list = $('#findings-list');
  list.innerHTML = '';
  KEY_FINDINGS.forEach((f) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'finding-row';
    btn.innerHTML = `
      <span class="finding-badge${f.tag === 'Alert' ? ' alert' : ''}" aria-hidden="true">${f.tag === 'Alert' ? '!' : f.tag === 'Stage 1' ? 'S1' : 'L'}</span>
      <div class="finding-content">
        <div class="finding-title-line">
          <strong>${f.title}</strong>
          <span class="mono">${f.date}</span>
        </div>
        <p>${f.summary}</p>
      </div>`;
    btn.addEventListener('click', () => {
      if (f.year) setYear(f.year);
      if (f.focusCode) state.selectedCode = f.focusCode;
      setView(f.targetView);
    });
    list.appendChild(btn);
  });
}

function handleAtlasError() {
  const chip = $('#globe-chip-text');
  const dot = document.querySelector('.globe-status-dot');
  const msg =
    state.lang === 'id'
      ? 'Peta offline · menampilkan graticule & 155 titik'
      : 'Map atlas offline · showing graticule & 155 beacons';
  if (chip) chip.textContent = msg;
  if (dot) {
    dot.style.background = '#f59e0b';
    dot.style.boxShadow = '0 0 8px rgba(245, 158, 11, 0.68)';
  }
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
    onSelectCurrency: (code) => selectCurrency(code, false),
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
  $('#exp-sel-z').textContent = `${fmtZ(z, c.paperExact && state.year === 2026 ? 4 : 2)}σ`;
  $('#exp-sel-z').style.color = cls.color;
  $('#exp-sel-status').textContent = `${cls.glyph} ${cls.text}`;
  $('#exp-sel-desc').textContent = c.isIDR
    ? (isId
        ? `Pada 30 April 2026, IDR mencapai Rp 23.757,34/SDR (Z = +2,51927, Peringkat #7 dari 155). Pada L = ${state.L.toFixed(1)}, IDR berstatus ${z > state.L ? 'Di Luar Kendali (> UCL)' : 'di dalam batas kendali yang diperlebar'}.`
        : `At 30 April 2026, IDR hit Rp 23,757.34/SDR (Z = +2.51927, Rank #7 of 155). Under L = ${state.L.toFixed(1)}, IDR is ${z > state.L ? 'Out of Control (> UCL)' : 'within the widened limit'}.`)
    : (isId
        ? `${c.name} (${c.country}) berada pada ${fmtZ(z, 2)}σ relatif terhadap rata-rata lintas negara tahun ${state.year} (${fmtZ(z - (CURRENCY_BY_CODE.IDR.yearly[state.year] ?? 2.52), 2)}σ dibanding IDR).`
        : `${c.name} (${c.country}) sits at ${fmtZ(z, 2)}σ relative to the global cross-sectional mean in ${state.year} (${fmtZ(z - (CURRENCY_BY_CODE.IDR.yearly[state.year] ?? 2.52), 2)}σ vs IDR).`);
}

/* ---------- Stage 1 View ---------- */
function renderStage1View() {
  const isId = state.lang === 'id';
  const box = $('#stage1-chart-box');
  const lim = renderFullStage1Chart(box, state.L, (pt, limits, x, y) => {
    if (!pt) return showTooltip(null);
    const over = pt.idr > limits.ucl;
    showTooltip(
      `<strong class="mono" style="color:${over ? '#FCA5A5' : '#93C5FD'}">${pt.date}</strong>
       <div class="mono" style="margin-top:2px;">${fmtIDR(pt.idr, pt.exact ? 2 : 0)} / SDR</div>
       <div style="font-size:9.5px;color:#A1A1AA;margin-top:2px;">${pt.note}</div>`,
      x,
      y
    );
  });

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
         <div style="font-size:9.5px;color:#A1A1AA;margin-top:2px;">${prov}</div>`,
        x,
        y
      );
    },
    (code) => selectCurrency(code, true)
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

  // Compute rank for current year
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
    setTimeout(() => openPopover(code, $('#idr-alert-pill')), 80);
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
      <div class="mono" style="font-size:19px;font-weight:800;color:${over ? '#FCA5A5' : '#93C5FD'}">${fmtZ(r.idrZ, 2)}σ</div>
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
  $('#paper-abstract').textContent = PAPER_META.abstractId;
  $('#authors-chips').innerHTML = PAPER_META.authors
    .map((a) => `<span class="author-chip${a.highlight ? ' me' : ''}">${a.name}<sup>${a.affil}</sup></span>`)
    .join('');
  $('#paper-sdr-list').innerHTML = SDR_BASKET.map(
    (b) => `
    <div style="display:flex;align-items:center;gap:10px;font-size:12px;">
      <span class="mono" style="width:34px;font-weight:700;color:${b.color}">${b.code}</span>
      <div style="flex:1;height:8px;border-radius:99px;background:rgba(255,255,255,0.08);overflow:hidden;">
        <div style="width:${b.weight}%;height:100%;background:${b.color};border-radius:99px;"></div>
      </div>
      <span class="mono" style="width:48px;text-align:right;">${b.weight.toFixed(2)}%</span>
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
      empty.style.cssText = 'padding:12px 10px;font-size:12px;color:var(--ink-muted);text-align:center;line-height:1.45;';
      const qRaw = input.value.trim();
      empty.textContent =
        state.lang === 'id'
          ? `Tidak ditemukan "${qRaw}" dalam 155 mata uang — coba kode ISO seperti IDR, USD, atau PHP.`
          : `No match for "${qRaw}" in the 155-currency dataset — try an ISO code like IDR, USD, or PHP.`;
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
        selectCurrency(code, true, input);
      });
    });
  };

  input.addEventListener('input', renderResults);
  input.addEventListener('focus', renderResults);
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-wrap')) box.classList.remove('open');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== input && document.activeElement.tagName !== 'INPUT') {
      e.preventDefault();
      input.focus();
    } else if (e.key === 'Escape') {
      box.classList.remove('open');
      closePopover();
    }
  });
}

/* ---------- Yearly Auto-Play ---------- */
function stopPlay() {
  state.playing = false;
  if (state.playTimer) {
    clearInterval(state.playTimer);
    state.playTimer = null;
  }
  $('#regime-play-icon').innerHTML = '<path d="M8 5.5v13l10-6.5L8 5.5Z" />';
  const yp = $('#yearly-play-btn');
  if (yp) yp.textContent = state.lang === 'id' ? '▶ Putar Progres' : '▶ Play Progression';
}

function togglePlay() {
  if (state.playing) return stopPlay();
  state.playing = true;
  $('#regime-play-icon').innerHTML = '<rect x="7" y="5" width="3.5" height="14" rx="1"/><rect x="13.5" y="5" width="3.5" height="14" rx="1"/>';
  const yp = $('#yearly-play-btn');
  if (yp) yp.textContent = state.lang === 'id' ? '⏸ Jeda' : '⏸ Pause';

  const years = [2022, 2023, 2024, 2025, 2026];
  let idx = years.indexOf(state.year);
  state.playTimer = setInterval(() => {
    idx = (idx + 1) % years.length;
    setYear(years[idx], false);
  }, 1500);
}

/* ---------- Paper Citation Copy & CSV Export (P2) ---------- */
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
      c.rank2026,
      c.code,
      c.name,
      c.country,
      c.region,
      c.yearly[2022],
      c.yearly[2023],
      c.yearly[2024],
      c.yearly[2025],
      c.z2026,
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
  // Mount Overview Globe immediately (with radiating 3D particle aura canvas & physical ring zoom)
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

  // Left-rail navigation
  $$('.nav-item').forEach((btn) => btn.addEventListener('click', () => setView(btn.dataset.view)));
  $('#brand-home').addEventListener('click', (e) => {
    e.preventDefault();
    setView('overview');
  });
  $('#open-paper-btn').addEventListener('click', () => setView('paper'));
  $('#findings-view-all').addEventListener('click', () => setView('paper'));
  $('#traj-expand-btn').addEventListener('click', () => {
    setView(state.trajMode === 'monthly12' ? 'timeline' : state.trajMode === 'annual' ? 'yearly' : 'global155');
  });

  // Callout pills & quick focus chips
  $$('[data-focus-code]').forEach((btn) => {
    btn.addEventListener('click', () => selectCurrency(btn.dataset.focusCode, true, btn));
  });

  // Globe layer pills
  $$('.layer-pill, #exp-globe-layers .filter-chip').forEach((btn) => {
    btn.addEventListener('click', () => setLayer(btn.dataset.layer));
  });

  // Zoom controls (scales entire circular globe ring + collar)
  $('#globe-zoom-in').addEventListener('click', () => overviewGlobe?.setZoom(overviewGlobe.targetZoom + 0.15));
  $('#globe-zoom-out').addEventListener('click', () => overviewGlobe?.setZoom(overviewGlobe.targetZoom - 0.15));
  $('#globe-reset').addEventListener('click', () => {
    state.selectedCode = 'IDR';
    overviewGlobe?.resetView();
    if (state.popoverOpen) updatePopover();
  });

  // Alert pill & Popover
  const alertPill = $('#idr-alert-pill');
  alertPill.addEventListener('click', () => {
    if (state.popoverOpen && state.selectedCode === 'IDR') closePopover(true);
    else openPopover('IDR', alertPill);
  });
  $('#pop-close-btn').addEventListener('click', () => closePopover(true));
  $('#pop-primary-cta').addEventListener('click', () => setL(state.L >= 3 ? 2.0 : 3.0));
  $('#pop-secondary-cta').addEventListener('click', () => {
    closePopover();
    setView('global155');
  });

  // Top L=2 / L=3 toggle
  $('#top-l-toggle').addEventListener('click', () => setL(state.L >= 3 ? 2.0 : 3.0));
  $$('[data-set-l]').forEach((btn) => btn.addEventListener('click', () => setL(Number(btn.dataset.setL))));
  $('#l-slider').addEventListener('input', (e) => setL(Number(e.target.value)));

  // Radial mix switch & trajectory selector
  $$('[data-mix]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mixMode = btn.dataset.mix;
      $$('[data-mix]').forEach((b) => b.classList.toggle('active', b === btn));
      renderOverviewCharts();
    });
  });
  $('#traj-mode-select').addEventListener('change', (e) => {
    state.trajMode = e.target.value;
    renderOverviewCharts();
    if (state.lang === 'id') applyLanguage('id');
  });

  // Play progression buttons
  $('#regime-play-btn').addEventListener('click', togglePlay);
  $('#yearly-play-btn').addEventListener('click', togglePlay);

  // Stage 2 filters & sorting
  $('#s2-year-select').addEventListener('change', (e) => setYear(Number(e.target.value)));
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

  // Resize debounce for crisp SVG widths
  let rTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(rTimer);
    rTimer = setTimeout(() => {
      if (state.view === 'overview') renderOverviewCharts();
      else if (state.view === 'timeline') renderStage1View();
      else if (state.view === 'global155') renderStage2View();
      else if (state.view === 'yearly') renderYearlyView();
      if (state.lang === 'id') applyLanguage('id');
    }, 120);
  });

  initSearch();
  initPaperActions();
  buildTop10Matrix();
  buildFindingsList();
  updateTopbarAndAlerts();
  renderOverviewCharts();
  renderPaperView();

  // Bilingual ID / EN switcher (lightweight direct calls, NO MutationObserver lag)
  const syncLang = () => applyLanguage(state.lang);
  $$('[data-lang-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lang = btn.dataset.langBtn;
      updateTopbarAndAlerts();
      renderOverviewCharts();
      if (state.popoverOpen) updatePopover();
      if (state.view === 'globe') updateExpandedSidePanel();
      if (state.view === 'timeline') renderStage1View();
      if (state.view === 'global155') renderStage2View();
      if (state.view === 'yearly') renderYearlyView();
      if (state.view === 'paper') renderPaperView();
      syncLang();
      announce(state.lang === 'id' ? 'Bahasa diubah ke Bahasa Indonesia.' : 'Language switched to English.');
    });
  });
  syncLang();
}

document.addEventListener('DOMContentLoaded', init);

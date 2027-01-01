/**
 * Rupiah SDR Observatory — Interactive SVG Charts & Telemetry Gauges
 * Combines Fjora's luminous capsule bars / concentric radial arcs with publication-grade
 * Statistical Process Control (SPC) clarity: dynamic L bounds, zero-distortion scales,
 * crisp direct annotations, and transparent exact-vs-digitized markers.
 */

import {
  CURRENCIES_FIG2_ORDER,
  IDR_MONTHLY_SERIES,
  SDR_BASKET,
  TOP10_TABLE2,
  YEARLY_REGIMES,
  classifyZ,
  computeBandCounts,
  computeControlLimits,
  fmtIDR,
  fmtZ,
  twoSidedConfidencePct
} from './paper-data.js?v=unslop16';

function el(tag, attrs = {}, text = null) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (tag === 'text') {
    const existingStyle = node.getAttribute('style') || '';
    const numStyle = 'font-variant-numeric: tabular-nums slashed-zero; font-feature-settings: "tnum" 1, "zero" 1;';
    node.setAttribute('style', existingStyle ? `${existingStyle} ${numStyle}` : numStyle);
  }
  if (text !== null) node.textContent = text;
  return node;
}

/**
 * 1. Accurate Horizontal Composition Bars + 100% Stacked Strip
 * Replaces the old 4-arc concentric gauge (which dropped GBP 7.4% and distorted arc radii).
 */
export function renderRadialMix(svgContainer, legendContainer, mode = 'sdr', year = 2026, L = 2, lang = 'id') {
  const isId = lang === 'id';
  let items = [];

  if (mode === 'sdr') {
    items = SDR_BASKET.map((b) => ({
      key: b.code,
      label: `${b.code} · ${b.name}`,
      short: b.code,
      glyph: '',
      pct: b.weight,
      valueText: `${b.weight.toFixed(1)}%`,
      color: b.color,
      crit: false
    }));
  } else {
    const counts = computeBandCounts(year, L);
    const lFmt = L.toFixed(1);
    items = [
      {
        key: 'safe',
        label: isId ? 'Tangguh (≤ CL)' : 'Resilient (≤ CL)',
        short: isId ? 'Tangguh' : 'Resilient',
        glyph: '✓',
        pct: (counts.safe / counts.total) * 100,
        count: counts.safe,
        valueText: `${counts.safe} · ${((counts.safe / counts.total) * 100).toFixed(0)}%`,
        color: '#22C55E',
        crit: false
      },
      {
        key: 'warn',
        label: isId ? 'Waspada (CL–UCL)' : 'Elevated (CL–UCL)',
        short: isId ? 'Waspada' : 'Elevated',
        glyph: '▲',
        pct: (counts.warn / counts.total) * 100,
        count: counts.warn,
        valueText: `${counts.warn} · ${((counts.warn / counts.total) * 100).toFixed(0)}%`,
        color: '#60A5FA',
        crit: false
      },
      {
        key: 'crit',
        label: isId ? `Di Luar Kendali (> ${lFmt}σ)` : `Out of Control (> ${lFmt}σ)`,
        short: isId ? `> UCL (${lFmt}σ)` : `> UCL (${lFmt}σ)`,
        glyph: '!',
        pct: (counts.crit / counts.total) * 100,
        count: counts.crit,
        valueText: `${counts.crit} · ${((counts.crit / counts.total) * 100).toFixed(1)}%`,
        color: '#EF4444',
        crit: true
      },
      {
        key: 'strong',
        label: isId ? `Sangat Kuat (< −${lFmt}σ)` : `Strong Outlier (< −${lFmt}σ)`,
        short: isId ? `< LCL (−${lFmt}σ)` : `< LCL (−${lFmt}σ)`,
        glyph: '★',
        pct: (counts.strong / counts.total) * 100,
        count: counts.strong,
        valueText: `${counts.strong} · ${((counts.strong / counts.total) * 100).toFixed(1)}%`,
        color: '#4ADE80',
        crit: false
      }
    ].filter((x) => x.count > 0 || x.key === 'crit');
  }

  // 100% proportional stacked composition strip (renders ALL 5 SDR currencies or all active bands)
  const stackedAria = mode === 'sdr'
    ? (isId ? 'Proporsi 100% keranjang IMF SDR (5 mata uang)' : '100% IMF SDR basket proportion (5 currencies)')
    : (isId ? `Distribusi kendali 155 mata uang tahun ${year}` : `Control distribution of 155 currencies in ${year}`);
  svgContainer.innerHTML = `<div class="mix-stacked-bar" role="img" aria-label="${stackedAria}">${items
    .map((it) => {
      const wPct = Math.max(0, it.pct);
      if (wPct <= 0) return '';
      return `<span class="mix-seg${it.crit ? ' bar-crit' : ''}" style="width:${wPct.toFixed(2)}%;background-color:${it.color};" title="${it.label}: ${it.valueText}"></span>`;
    })
    .join('')}</div>`;

  // Zero-based individual horizontal bars (accurate length comparison for every item incl. GBP 7.4%)
  legendContainer.innerHTML = items
    .map(
      (it) => `
      <div class="mix-bar-row" data-mix-code="${it.key}">
        <div class="mix-bar-label" title="${it.label}">
          <span class="mix-dot${it.crit ? ' is-crit' : ''}" style="background:${it.color};" aria-hidden="true"></span>
          ${it.glyph ? `<span class="mix-glyph${it.crit ? ' is-crit' : ''}" aria-hidden="true">${it.glyph}</span>` : ''}
          <span class="mix-name">${it.short}</span>
        </div>
        <div class="mix-bar-track" aria-hidden="true">
          <span class="mix-bar-fill${it.crit ? ' bar-crit' : ''}" style="width:${Math.max(it.pct > 0 ? 2 : 0, Math.min(100, it.pct)).toFixed(2)}%;background-color:${it.color};"></span>
        </div>
        <span class="mix-bar-val tabular">${it.valueText}</span>
      </div>`
    )
    .join('');
}

/**
 * 2. Glowing Capsule Bar Chart (Fjora "Harvest Plan" twin)
 */
export function renderCapsuleTrajectory(container, mode, state, onSelect) {
  const w = Math.max(280, Math.round(container.clientWidth || 420));
  const h = Math.max(146, Math.min(220, Math.round(container.clientHeight || 168)));
  const padL = 34;
  const padR = 12;
  const padT = 26;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  let bars = [];
  let maxVal = 4.2;
  let minVal = 0;
  let uclVal = state.L;
  let showZero = false;

  if (mode === 'top10') {
    bars = TOP10_TABLE2.map((d) => ({
      key: d.code,
      label: d.code,
      value: d.z,
      active: d.code === (state.selectedCode && TOP10_TABLE2.some((x) => x.code === state.selectedCode) ? state.selectedCode : 'IDR'),
      isIDR: d.code === 'IDR',
      tip: `${d.code} · Z ${fmtZ(d.z, 2)}`,
      crit: d.z > state.L
    }));
    maxVal = 4.15;
    minVal = 0;
    uclVal = state.L;
  } else if (mode === 'annual') {
    bars = YEARLY_REGIMES.map((y) => ({
      key: String(y.year),
      label: String(y.year),
      value: y.idrZ,
      active: y.year === state.year,
      isIDR: true,
      tip: `${y.year} · Z ${fmtZ(y.idrZ, 2)}`,
      crit: y.idrZ > state.L
    }));
    maxVal = 3.1;
    minVal = -1.2;
    uclVal = state.L;
    showZero = true;
  } else {
    // monthly12: last 12 months through Apr 2026
    const slice = IDR_MONTHLY_SERIES.slice(-12);
    const baseLimits = computeControlLimits(IDR_MONTHLY_SERIES.map((d) => d.idr), state.L);
    bars = slice.map((m) => ({
      key: m.date,
      label: m.shortLabel,
      value: m.idr,
      active: m.date === '2026-04-30',
      isIDR: true,
      tip: `${m.label} · ${Math.round(m.idr).toLocaleString()}`,
      crit: m.idr > baseLimits.ucl
    }));
    minVal = 21200;
    maxVal = Math.max(24500, baseLimits.ucl + 350);
    uclVal = baseLimits.ucl;
  }

  const yMap = (v) => padT + plotH - ((v - minVal) / (maxVal - minVal)) * plotH;
  const zeroY = showZero ? yMap(0) : padT + plotH;

  const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, width: '100%', height: '100%', style: 'overflow:visible;' });
  const defs = el('defs');
  const gradCyan = el('linearGradient', { id: 'capCyan', x1: 0, y1: 0, x2: 0, y2: 1 });
  gradCyan.appendChild(el('stop', { offset: '0%', 'stop-color': '#93C5FD' }));
  gradCyan.appendChild(el('stop', { offset: '100%', 'stop-color': '#3B82F6' }));
  const gradCrit = el('linearGradient', { id: 'capCrit', x1: 0, y1: 0, x2: 0, y2: 1 });
  gradCrit.appendChild(el('stop', { offset: '0%', 'stop-color': '#FCA5A5' }));
  gradCrit.appendChild(el('stop', { offset: '100%', 'stop-color': '#EF4444' }));
  const gradDim = el('linearGradient', { id: 'capDim', x1: 0, y1: 0, x2: 0, y2: 1 });
  gradDim.appendChild(el('stop', { offset: '0%', 'stop-color': 'rgba(212,212,216,0.58)' }));
  gradDim.appendChild(el('stop', { offset: '100%', 'stop-color': 'rgba(113,113,122,0.38)' }));
  defs.appendChild(gradCyan);
  defs.appendChild(gradCrit);
  defs.appendChild(gradDim);
  svg.appendChild(defs);

  // Subtle horizontal grid ticks
  const ticks = mode === 'monthly12' ? [22000, 23000, 24000] : mode === 'annual' ? [-1, 0, 1, 2, 3] : [0, 1, 2, 3, 4];
  ticks.forEach((tv) => {
    const ty = yMap(tv);
    if (ty < padT - 4 || ty > padT + plotH + 2) return;
    svg.appendChild(
      el('line', {
        x1: padL,
        x2: w - padR,
        y1: ty,
        y2: ty,
        stroke: tv === 0 && showZero ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.055)',
        'stroke-width': 1
      })
    );
    svg.appendChild(
      el('text', {
        x: padL - 6,
        y: ty + 3,
        'text-anchor': 'end',
        fill: '#A1A1AA',
        'font-size': 9.5,
        'font-weight': 600,
        'font-family': 'JetBrains Mono, monospace'
      }, mode === 'monthly12' ? `${(tv / 1000).toFixed(0)}k` : `${tv}`)
    );
  });

  // Dynamic UCL dashed reference line
  const uclY = yMap(uclVal);
  if (uclY >= padT - 2 && uclY <= padT + plotH + 2) {
    svg.appendChild(
      el('line', {
        x1: padL,
        x2: w - padR,
        y1: uclY,
        y2: uclY,
        stroke: state.L >= 3 ? 'rgba(34, 197, 94, 0.7)' : 'rgba(239, 68, 68, 0.72)',
        'stroke-width': 1.2,
        'stroke-dasharray': '4 3'
      })
    );
    svg.appendChild(
      el('text', {
        x: w - padR,
        y: uclY - 4,
        'text-anchor': 'end',
        fill: state.L >= 3 ? '#22C55E' : '#FCA5A5',
        'font-size': 9.5,
        'font-weight': 700,
        'font-family': 'JetBrains Mono, monospace'
      }, `UCL ${mode === 'monthly12' ? Math.round(uclVal).toLocaleString() : `(+${state.L.toFixed(1)}σ)`}`)
    );
  }

  const slotW = plotW / bars.length;
  const barW = Math.min(20, Math.max(8, slotW * 0.44));
  let activeTipInfo = null;

  bars.forEach((b, i) => {
    const cx = padL + slotW * i + slotW / 2;
    const x = cx - barW / 2;

    // Full-height capsule background track
    svg.appendChild(
      el('rect', {
        x,
        y: padT,
        width: barW,
        height: plotH,
        rx: barW / 2,
        fill: 'rgba(255, 255, 255, 0.045)'
      })
    );

    const valY = yMap(b.value);
    const barTop = Math.min(valY, zeroY);
    const barH = Math.max(5, Math.abs(zeroY - valY));

    const rect = el('rect', {
      x,
      y: barTop,
      width: barW,
      height: barH,
      rx: barW / 2,
      fill: b.active ? (b.crit ? 'url(#capCrit)' : 'url(#capCyan)') : 'url(#capDim)',
      style: 'cursor:pointer; transition: opacity 0.2s;'
    });
    rect.addEventListener('click', () => onSelect?.(mode, b.key));
    svg.appendChild(rect);

    const label = el('text', {
      x: cx,
      y: h - 5,
      'text-anchor': 'middle',
      fill: b.active ? '#F4F4F5' : '#A1A1AA',
      'font-size': 9.5,
      'font-weight': b.active ? 700 : 600,
      'font-family': 'JetBrains Mono, monospace',
      style: 'cursor:pointer;'
    }, b.label);
    label.addEventListener('click', () => onSelect?.(mode, b.key));
    svg.appendChild(label);

    if (b.active) {
      activeTipInfo = { cx, y: Math.max(4, barTop - 19), text: b.tip, crit: b.crit };
    }
  });

  // Floating pill tooltip on the active bar (signature Fjora "Dec • 420 t")
  if (activeTipInfo) {
    const tw = Math.max(76, activeTipInfo.text.length * 5.8 + 16);
    const tx = Math.max(padL, Math.min(w - padR - tw, activeTipInfo.cx - tw / 2));
    svg.appendChild(
      el('rect', {
        x: tx,
        y: activeTipInfo.y,
        width: tw,
        height: 17,
        rx: 8.5,
        fill: activeTipInfo.crit ? '#EF4444' : '#D4D4D8'
      })
    );
    svg.appendChild(
      el('text', {
        x: tx + tw / 2,
        y: activeTipInfo.y + 11.5,
        'text-anchor': 'middle',
        fill: activeTipInfo.crit ? '#FFFFFF' : '#09090B',
        'font-size': 9.5,
        'font-weight': 800,
        'font-family': 'JetBrains Mono, monospace'
      }, activeTipInfo.text)
    );
  }

  container.innerHTML = '';
  container.appendChild(svg);
}


/**
 * 3. Sparkline Area Mini-Chart for 2×2 Study Overview KPI tiles
 */
export function renderMiniSparkline(container, values, color = '#60A5FA') {
  const w = 130;
  const h = 38;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const x = 2 + (i / (values.length - 1)) * (w - 8);
    const y = h - 4 - ((v - min) / span) * (h - 9);
    return [x, y];
  });
  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  const areaD = `${lineD} L${last[0].toFixed(1)},${h} L2,${h} Z`;
  const id = `sp-${Math.random().toString(36).slice(2, 7)}`;

  const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, width: '100%', height: 38, preserveAspectRatio: 'none' });
  const defs = el('defs');
  const g = el('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
  g.appendChild(el('stop', { offset: '0%', 'stop-color': color, 'stop-opacity': 0.38 }));
  g.appendChild(el('stop', { offset: '100%', 'stop-color': color, 'stop-opacity': 0.02 }));
  defs.appendChild(g);
  svg.appendChild(defs);
  svg.appendChild(el('path', { d: areaD, fill: `url(#${id})` }));
  svg.appendChild(el('path', { d: lineD, fill: 'none', stroke: color, 'stroke-width': 2.1, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  svg.appendChild(el('circle', { cx: last[0].toFixed(1), cy: last[1].toFixed(1), r: 3.1, fill: '#F4F4F5', stroke: color, 'stroke-width': 1.5 }));
  container.innerHTML = '';
  container.appendChild(svg);
}


/**
 * 4. Semi-Circular Confidence Gauge (Fjora "Survival rate 96%" twin)
 */
export function renderConfidenceSemiGauge(container, L = 2) {
  const pct = twoSidedConfidencePct(L);
  const r = 42;
  const cx = 56;
  const cy = 54;
  const semi = Math.PI * r;
  const valLen = (Math.min(100, pct) / 100) * semi;
  const svg = el('svg', { viewBox: '0 0 112 64', width: '100%', height: 62 });

  // Subtle radial tick notches inside semi-circular gauge
  for (let i = 0; i <= 10; i++) {
    const ang = Math.PI + (i / 10) * Math.PI;
    const x1 = cx + (r - 10) * Math.cos(ang);
    const y1 = cy + (r - 10) * Math.sin(ang);
    const x2 = cx + (r - 6) * Math.cos(ang);
    const y2 = cy + (r - 6) * Math.sin(ang);
    svg.appendChild(
      el('line', {
        x1: x1.toFixed(1),
        y1: y1.toFixed(1),
        x2: x2.toFixed(1),
        y2: y2.toFixed(1),
        stroke: 'rgba(255,255,255,0.26)',
        'stroke-width': i % 5 === 0 ? 1.5 : 1.0
      })
    );
  }
  svg.appendChild(
    el('path', {
      d: `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`,
      fill: 'none',
      stroke: 'rgba(255,255,255,0.1)',
      'stroke-width': 8.5,
      'stroke-linecap': 'round'
    })
  );
  svg.appendChild(
    el('path', {
      d: `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`,
      fill: 'none',
      stroke: L >= 3 ? '#22C55E' : '#60A5FA',
      'stroke-width': 8.5,
      'stroke-linecap': 'round',
      'stroke-dasharray': `${valLen} ${semi}`,
      style: 'transition: stroke-dasharray 0.28s ease-out;'
    })
  );
  svg.appendChild(
    el('text', {
      x: cx,
      y: cy - 8,
      'text-anchor': 'middle',
      fill: '#F4F4F5',
      'font-size': 17,
      'font-weight': 800,
      'font-family': 'Inter, sans-serif'
    }, `${pct.toFixed(pct >= 99 ? 1 : 0)}%`)
  );
  svg.appendChild(
    el('text', {
      x: cx,
      y: cy + 6,
      'text-anchor': 'middle',
      fill: '#A1A1AA',
      'font-size': 9.5,
      'font-weight': 600,
      'font-family': 'JetBrains Mono, monospace'
    }, `L = ${L.toFixed(1)}`)
  );

  container.innerHTML = '';
  container.appendChild(svg);
}


/**
 * 5. Full Stage 1 Internal X-Bar Control Chart (61 months, Apr 2021 – Apr 2026)
 */
export function renderFullStage1Chart(container, L = 2, onHoverPoint = () => {}) {
  const data = IDR_MONTHLY_SERIES;
  const lim = computeControlLimits(data.map((d) => d.idr), L);
  const w = Math.max(540, Math.round(container.clientWidth - 20 || 860));
  const h = 320;
  const padL = 62;
  const padR = 54;
  const padT = 26;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const yMin = Math.min(18000, lim.lcl - 400);
  const yMax = Math.max(24500, lim.ucl + 450);
  const xMap = (i) => padL + (i / (data.length - 1)) * plotW;
  const yMap = (v) => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

  const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, width: '100%', height: h });

  // Shaded In-Control Band (LCL–UCL)
  svg.appendChild(
    el('rect', {
      x: padL,
      y: yMap(lim.ucl),
      width: plotW,
      height: Math.max(2, yMap(lim.lcl) - yMap(lim.ucl)),
      fill: 'rgba(59, 130, 246, 0.06)'
    })
  );

  // Horizontal grid + Y ticks
  for (let v = 18000; v <= 25000; v += 1000) {
    if (v < yMin || v > yMax) continue;
    const yy = yMap(v);
    svg.appendChild(el('line', { x1: padL, x2: padL + plotW, y1: yy, y2: yy, stroke: 'rgba(255,255,255,0.055)' }));
    svg.appendChild(
      el('text', { x: padL - 8, y: yy + 3.5, 'text-anchor': 'end', fill: '#A1A1AA', 'font-size': 10, 'font-weight': 600, 'font-family': 'JetBrains Mono, monospace' }, `Rp ${(v / 1000).toFixed(0)}k`)
    );
  }

  // UCL, CL, LCL lines
  const lines = [
    { val: lim.ucl, label: `UCL ${Math.round(lim.ucl).toLocaleString()}`, color: L >= 3 ? '#22C55E' : '#EF4444', dash: '6 4' },
    { val: lim.cl, label: `CL  ${Math.round(lim.cl).toLocaleString()}`, color: '#D4D4D8', dash: '4 4' },
    { val: lim.lcl, label: `LCL ${Math.round(lim.lcl).toLocaleString()}`, color: '#22C55E', dash: '6 4' }
  ];
  lines.forEach((ln) => {
    const yy = yMap(ln.val);
    svg.appendChild(el('line', { x1: padL, x2: padL + plotW, y1: yy, y2: yy, stroke: ln.color, 'stroke-width': 1.4, 'stroke-dasharray': ln.dash, opacity: 0.9 }));
    svg.appendChild(
      el('text', { x: padL + plotW + 6, y: yy + 3.5, fill: ln.color, 'font-size': 10, 'font-weight': 700, 'font-family': 'JetBrains Mono, monospace' }, ln.label.split(' ')[1])
    );
    svg.appendChild(
      el('text', { x: padL + 6, y: yy - 5, fill: ln.color, 'font-size': 9.5, 'font-weight': 700, 'font-family': 'JetBrains Mono, monospace' }, ln.label.split(' ')[0])
    );
  });

  // Main series path
  const dPath = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${xMap(i).toFixed(1)},${yMap(d.idr).toFixed(1)}`).join(' ');
  svg.appendChild(el('path', { d: dPath, fill: 'none', stroke: '#60A5FA', 'stroke-width': 2.2, 'stroke-linejoin': 'round' }));

  // X-axis labels every 6 months
  data.forEach((d, i) => {
    if (i % 6 === 0 || i === data.length - 1) {
      svg.appendChild(
        el('text', {
          x: xMap(i),
          y: h - 10,
          'text-anchor': i === data.length - 1 ? 'end' : 'middle',
          fill: '#A1A1AA',
          'font-size': 9.5,
          'font-weight': 600,
          'font-family': 'JetBrains Mono, monospace'
        }, d.label)
      );
    }
  });

  // Key annotations (Aug 2022 trough & Apr 2026 breach)
  const aug22 = data.find((d) => d.date === '2022-08-31');
  if (aug22) {
    const ax = xMap(aug22.idx);
    const ay = yMap(aug22.idr);
    svg.appendChild(el('line', { x1: ax, x2: ax, y1: ay + 6, y2: ay + 24, stroke: '#22C55E', 'stroke-width': 1 }));
    svg.appendChild(
      el('text', { x: ax, y: ay + 34, 'text-anchor': 'middle', fill: '#22C55E', 'font-size': 9.2, 'font-weight': 700 }, 'Aug 2022 Peak Strength')
    );
  }
  const apr26 = data[data.length - 1];
  {
    const ax = xMap(apr26.idx);
    const ay = yMap(apr26.idr);
    const breached = apr26.idr > lim.ucl;
    svg.appendChild(
      el('text', {
        x: ax - 10,
        y: ay - 12,
        'text-anchor': 'end',
        fill: breached ? '#FCA5A5' : '#22C55E',
        'font-size': 9.5,
        'font-weight': 800
      }, breached ? 'Apr 2026: Rp 23,757 (> UCL)' : 'Apr 2026: Masked at L = ' + L.toFixed(1))
    );
  }

  // Interactive data points
  data.forEach((d, i) => {
    const px = xMap(i);
    const py = yMap(d.idr);
    const breached = d.idr > lim.ucl;
    const isPeak = d.date === '2022-08-31';
    const dot = el('circle', {
      cx: px,
      cy: py,
      r: breached || isPeak ? 5.2 : d.exact ? 3.8 : 2.6,
      fill: breached ? '#EF4444' : isPeak ? '#22C55E' : d.exact ? '#FFFFFF' : '#60A5FA',
      stroke: '#0D0E11',
      'stroke-width': 1.2,
      style: 'cursor:pointer;'
    });
    dot.addEventListener('mouseenter', (ev) => onHoverPoint(d, lim, ev.clientX, ev.clientY));
    dot.addEventListener('mouseleave', () => onHoverPoint(null, lim, 0, 0));
    svg.appendChild(dot);
  });

  container.innerHTML = '';
  container.appendChild(svg);
  return lim;
}

/**
 * 6. Full Stage 2 Cross-Country 155-Currency Standardized X-Bar Chart (Gambar 2 / Figs. 3–6)
 */
export function renderFullStage2Chart(container, year = 2026, L = 2, selectedCode = 'IDR', onHover = () => {}, onSelect = () => {}) {
  const list = CURRENCIES_FIG2_ORDER;
  const w = Math.max(600, Math.round(container.clientWidth - 20 || 900));
  const h = 300;
  const padL = 46;
  const padR = 52;
  const padT = 24;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const yMin = -2.6;
  const yMax = Math.max(4.15, L + 0.55);
  const xMap = (i) => padL + (i / (list.length - 1)) * plotW;
  const yMap = (v) => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

  const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, width: '100%', height: h });

  // Normal control band
  svg.appendChild(
    el('rect', {
      x: padL,
      y: yMap(L),
      width: plotW,
      height: Math.max(2, yMap(-L) - yMap(L)),
      fill: 'rgba(59, 130, 246, 0.055)'
    })
  );

  for (let z = -2; z <= 4; z += 1) {
    const yy = yMap(z);
    svg.appendChild(el('line', { x1: padL, x2: padL + plotW, y1: yy, y2: yy, stroke: 'rgba(255,255,255,0.05)' }));
    svg.appendChild(
      el('text', { x: padL - 8, y: yy + 3.5, 'text-anchor': 'end', fill: '#A1A1AA', 'font-size': 10, 'font-weight': 600, 'font-family': 'JetBrains Mono, monospace' }, fmtZ(z, 0))
    );
  }

  // UCL / CL / LCL lines
  [
    { val: L, label: `UCL +${L.toFixed(1)}`, color: '#EF4444', dash: '6 4' },
    { val: 0, label: 'CL 0.0', color: '#D4D4D8', dash: '3 4' },
    { val: -L, label: `LCL −${L.toFixed(1)}`, color: '#22C55E', dash: '6 4' }
  ].forEach((ln) => {
    const yy = yMap(ln.val);
    svg.appendChild(el('line', { x1: padL, x2: padL + plotW, y1: yy, y2: yy, stroke: ln.color, 'stroke-width': 1.3, 'stroke-dasharray': ln.dash }));
    svg.appendChild(
      el('text', { x: padL + plotW + 6, y: yy + 3.5, fill: ln.color, 'font-size': 9, 'font-weight': 700, 'font-family': 'JetBrains Mono, monospace' }, ln.label)
    );
  });

  // Connecting polyline across all 155 currencies (echoes Gambar 2)
  const pathD = list
    .map((c, i) => {
      const z = c.yearly[year] ?? c.z2026;
      return `${i === 0 ? 'M' : 'L'}${xMap(i).toFixed(1)},${yMap(z).toFixed(1)}`;
    })
    .join(' ');
  svg.appendChild(el('path', { d: pathD, fill: 'none', stroke: 'rgba(161, 161, 170, 0.45)', 'stroke-width': 1.25 }));

  // Sample x-axis labels so text never overlaps
  list.forEach((c, i) => {
    if (c.isIDR || i % 15 === 0) {
      svg.appendChild(
        el('text', {
          x: xMap(i),
          y: h - 10,
          'text-anchor': 'middle',
          fill: c.isIDR ? '#FCA5A5' : '#A1A1AA',
          'font-size': c.isIDR ? 10 : 9,
          'font-weight': c.isIDR ? 800 : 600,
          'font-family': 'JetBrains Mono, monospace'
        }, c.code)
      );
    }
  });

  // Dots for all 155 currencies
  list.forEach((c, i) => {
    const z = c.yearly[year] ?? c.z2026;
    const cls = classifyZ(z, L);
    const isSel = c.code === selectedCode;
    const px = xMap(i);
    const py = yMap(z);

    const dot = el('circle', {
      cx: px,
      cy: py,
      r: c.isIDR ? 5.8 : isSel ? 5.2 : c.isTop10 ? 3.8 : 2.3,
      fill: c.isIDR ? '#EF4444' : isSel ? '#FFFFFF' : cls.color,
      stroke: c.isIDR || isSel ? '#FFFFFF' : 'rgba(9,9,11,0.72)',
      'stroke-width': c.isIDR || isSel ? 1.6 : 0.7,
      opacity: c.isIDR || isSel || c.isTop10 ? 1 : 0.72,
      style: 'cursor:pointer;'
    });
    dot.addEventListener('mouseenter', (ev) => onHover(c, z, ev.clientX, ev.clientY));
    dot.addEventListener('mouseleave', () => onHover(null, 0, 0, 0));
    dot.addEventListener('click', () => onSelect(c.code));
    svg.appendChild(dot);

    if (c.isIDR) {
      svg.appendChild(
        el('text', {
          x: px,
          y: py - 10,
          'text-anchor': 'middle',
          fill: z > L ? '#FCA5A5' : '#D4D4D8',
          'font-size': 9.8,
          'font-weight': 800,
          'font-family': 'JetBrains Mono, monospace'
        }, `IDR ${fmtZ(z, 2)}`)
      );
    }
  });

  container.innerHTML = '';
  container.appendChild(svg);
}

/**
 * 7. Mini X̄ Control Chart Header for Currency Detail Popover (Fjora photo-banner equivalent)
 */
export function renderPopoverMiniChart(container, currency, activeYear = 2026, L = 2) {
  const years = [2022, 2023, 2024, 2025, 2026];
  const values = years.map((yr) => currency.yearly[yr] ?? currency.z2026);
  const w = 274;
  const h = 92;
  const padL = 16;
  const padR = 16;
  const padT = 34;
  const padB = 18;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const yMin = Math.min(-1.5, ...values) - 0.35;
  const yMax = Math.max(L + 0.5, ...values) + 0.35;
  const xMap = (i) => padL + (i / (years.length - 1)) * plotW;
  const yMap = (v) => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

  const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, width: '100%', height: '100%', preserveAspectRatio: 'none' });
  const defs = el('defs');
  const grad = el('linearGradient', { id: 'popAreaGrad', x1: 0, y1: 0, x2: 0, y2: 1 });
  const curZ = currency.yearly[activeYear] ?? currency.z2026;
  const strokeColor = curZ > L ? '#EF4444' : '#60A5FA';
  grad.appendChild(el('stop', { offset: '0%', 'stop-color': strokeColor, 'stop-opacity': 0.36 }));
  grad.appendChild(el('stop', { offset: '100%', 'stop-color': strokeColor, 'stop-opacity': 0.02 }));
  defs.appendChild(grad);
  svg.appendChild(defs);

  // Subtle horizontal UCL + CL reference lines
  const uclY = yMap(L);
  svg.appendChild(el('line', { x1: padL, x2: w - padR, y1: uclY, y2: uclY, stroke: L >= 3 ? 'rgba(34,197,94,0.58)' : 'rgba(239,68,68,0.62)', 'stroke-width': 1, 'stroke-dasharray': '4 3' }));
  const clY = yMap(0);
  svg.appendChild(el('line', { x1: padL, x2: w - padR, y1: clY, y2: clY, stroke: 'rgba(255,255,255,0.22)', 'stroke-width': 0.9 }));

  const pts = values.map((v, i) => [xMap(i), yMap(v)]);
  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const areaD = `${lineD} L${xMap(years.length - 1).toFixed(1)},${h - padB} L${xMap(0).toFixed(1)},${h - padB} Z`;

  svg.appendChild(el('path', { d: areaD, fill: 'url(#popAreaGrad)' }));
  svg.appendChild(el('path', { d: lineD, fill: 'none', stroke: strokeColor, 'stroke-width': 2.1, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));

  years.forEach((yr, i) => {
    const [px, py] = pts[i];
    const isAct = yr === activeYear;
    if (isAct || i === years.length - 1) {
      svg.appendChild(el('circle', { cx: px, cy: py, r: isAct ? 4.2 : 2.6, fill: values[i] > L ? '#EF4444' : '#D4D4D8', stroke: '#0D0E11', 'stroke-width': 1.2 }));
    }
    svg.appendChild(el('text', { x: px, y: h - 5, 'text-anchor': 'middle', fill: isAct ? '#F4F4F5' : '#A1A1AA', 'font-size': 9, 'font-weight': isAct ? 700 : 600, 'font-family': 'JetBrains Mono, monospace' }, String(yr).slice(2)));
  });

  container.innerHTML = '';
  container.appendChild(svg);
}

/**
 * 8. Unslop Elevation-Style Real-Time X̄ Control Spline Chart
 * Inspired by pierredelcourr's Stelvio Pass elevation profile: minimal dark area fill,
 * active glowing dot, vertical hairline milestone pins, and drag/click scrubbing across years.
 */
export function renderElevationControlChart(container, state, onScrubYear = () => {}, onHoverPoint = () => {}) {
  const data = IDR_MONTHLY_SERIES;
  const lim = computeControlLimits(data.map((d) => d.idr), state.L);
  const isId = state.lang === 'id';
  const w = Math.max(320, Math.round(container.clientWidth || 760));
  const h = Math.max(96, Math.min(132, Math.round(container.clientHeight || 118)));
  const padL = 16;
  const padR = 16;
  const padT = 22;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const yMin = Math.min(18600, lim.lcl - 250);
  const yMax = Math.max(24200, lim.ucl + 350);
  const xMap = (i) => padL + (i / (data.length - 1)) * plotW;
  const yMap = (v) => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

  const yearEndIdx = { 2022: 20, 2023: 32, 2024: 44, 2025: 56, 2026: 60 };
  const activeIdx = yearEndIdx[state.year] ?? 60;
  const activePt = data[activeIdx];
  const activeYearZ = { 2022: -0.78, 2023: -0.14, 2024: 0.58, 2025: 2.14, 2026: 2.51927 }[state.year] ?? 2.51927;
  const breached = activeYearZ > state.L;

  const svg = el('svg', {
    viewBox: `0 0 ${w} ${h}`,
    width: '100%',
    height: h,
    role: 'img',
    'aria-label': isId
      ? 'Grafik kurva nilai tukar IDR terhadap SDR 2021 sampai 2026 dengan penanda batas kendali UCL'
      : 'IDR to SDR control curve from 2021 to 2026 with UCL reference line',
    style: 'display:block; cursor:ew-resize; touch-action:pan-y; user-select:none;'
  });

  const defs = el('defs');
  const areaGrad = el('linearGradient', { id: 'elevArea', x1: 0, y1: 0, x2: 0, y2: 1 });
  areaGrad.appendChild(el('stop', { offset: '0%', 'stop-color': '#F5F7FA', 'stop-opacity': 0.14 }));
  areaGrad.appendChild(el('stop', { offset: '100%', 'stop-color': '#F5F7FA', 'stop-opacity': 0.0 }));
  defs.appendChild(areaGrad);

  const glowFilter = el('radialGradient', { id: 'elevDotGlow', cx: '50%', cy: '50%', r: '50%' });
  const glowColor = breached ? '#EF4444' : '#4ADE80';
  glowFilter.appendChild(el('stop', { offset: '0%', 'stop-color': glowColor, 'stop-opacity': 0.65 }));
  glowFilter.appendChild(el('stop', { offset: '100%', 'stop-color': glowColor, 'stop-opacity': 0 }));
  defs.appendChild(glowFilter);
  svg.appendChild(defs);

  // Subtle horizontal CL & UCL hairlines
  const clY = yMap(lim.cl);
  svg.appendChild(el('line', { x1: padL, x2: w - padR, y1: clY, y2: clY, stroke: 'rgba(255,255,255,0.10)', 'stroke-width': 1, 'stroke-dasharray': '2 5' }));
  svg.appendChild(el('text', { x: padL + 2, y: clY - 4, fill: 'rgba(245,247,250,0.34)', 'font-size': 9, 'font-weight': 600, 'font-family': 'JetBrains Mono, monospace' }, 'CL'));

  const uclY = yMap(lim.ucl);
  if (uclY >= padT - 12 && uclY <= padT + plotH) {
    svg.appendChild(
      el('line', {
        x1: padL,
        x2: w - padR,
        y1: uclY,
        y2: uclY,
        stroke: state.L >= 3 ? 'rgba(74, 222, 128, 0.45)' : 'rgba(239, 68, 68, 0.50)',
        'stroke-width': 1,
        'stroke-dasharray': '4 4'
      })
    );
    svg.appendChild(
      el('text', {
        x: w - padR - 14,
        y: uclY - 4,
        'text-anchor': 'end',
        fill: state.L >= 3 ? 'rgba(74, 222, 128, 0.85)' : 'rgba(252, 165, 165, 0.88)',
        'font-size': 9,
        'font-weight': 600,
        'font-family': 'JetBrains Mono, monospace'
      }, `UCL (L=${state.L.toFixed(1)})`)
    );
  }

  // Smooth curve path helper (quadratic midpoint smoothing)
  const pts = data.map((d, i) => [xMap(i), yMap(d.idr)]);
  const buildSmooth = (slicePts) => {
    if (slicePts.length < 2) return '';
    let dStr = `M${slicePts[0][0].toFixed(1)},${slicePts[0][1].toFixed(1)}`;
    for (let i = 1; i < slicePts.length - 1; i++) {
      const mx = (slicePts[i][0] + slicePts[i + 1][0]) / 2;
      const my = (slicePts[i][1] + slicePts[i + 1][1]) / 2;
      dStr += ` Q${slicePts[i][0].toFixed(1)},${slicePts[i][1].toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}`;
    }
    const last = slicePts[slicePts.length - 1];
    dStr += ` L${last[0].toFixed(1)},${last[1].toFixed(1)}`;
    return dStr;
  };

  const fullPath = buildSmooth(pts);
  const bottomY = padT + plotH;
  const areaPath = `${fullPath} L${pts[pts.length - 1][0].toFixed(1)},${bottomY} L${pts[0][0].toFixed(1)},${bottomY} Z`;
  svg.appendChild(el('path', { d: areaPath, fill: 'url(#elevArea)' }));

  // Inactive tail spline
  const tailPts = pts.slice(activeIdx);
  if (tailPts.length >= 2) {
    svg.appendChild(
      el('path', {
        d: buildSmooth(tailPts),
        fill: 'none',
        stroke: 'rgba(245, 247, 250, 0.28)',
        'stroke-width': 1.35,
        'stroke-linecap': 'round'
      })
    );
  }

  // Active bright white spline
  const headPts = pts.slice(0, activeIdx + 1);
  if (headPts.length >= 2) {
    svg.appendChild(
      el('path', {
        d: buildSmooth(headPts),
        fill: 'none',
        stroke: '#F5F7FA',
        'stroke-width': 1.9,
        'stroke-linecap': 'round'
      })
    );
  }

  // Baseline axis hairline
  svg.appendChild(el('line', { x1: padL, x2: w - padR, y1: bottomY, y2: bottomY, stroke: 'rgba(255,255,255,0.08)', 'stroke-width': 1 }));

  // Milestone pins (Apr 2021 start, Aug 2022 peak strength, Apr 2026 final breach)
  const drawPin = (idx, title, valStr, align, dotColor) => {
    const [px, py] = pts[idx];
    if (Math.abs(idx - activeIdx) < 4 && idx !== activeIdx) return;
    svg.appendChild(el('line', { x1: px, x2: px, y1: py, y2: bottomY, stroke: 'rgba(255,255,255,0.14)', 'stroke-width': 1 }));
    svg.appendChild(el('circle', { cx: px, cy: py, r: 2.6, fill: dotColor, stroke: '#07080A', 'stroke-width': 1.1 }));
    svg.appendChild(
      el('text', {
        x: px,
        y: bottomY + 12,
        'text-anchor': align,
        fill: 'rgba(245,247,250,0.48)',
        'font-size': 9.5,
        'font-weight': 500,
        'font-family': 'Inter, sans-serif'
      }, title)
    );
    svg.appendChild(
      el('text', {
        x: px,
        y: bottomY + 23,
        'text-anchor': align,
        fill: 'rgba(245,247,250,0.72)',
        'font-size': 9.5,
        'font-weight': 600,
        'font-family': 'JetBrains Mono, monospace'
      }, valStr)
    );
  };

  drawPin(0, "Apr '21", '20.699', 'start', 'rgba(245,247,250,0.62)');
  drawPin(16, isId ? "Agu '22 · Kuat" : "Aug '22 · Peak", '19.240', 'middle', '#4ADE80');
  if (activeIdx !== 60) {
    drawPin(60, "Apr '26", '23.757', 'end', state.L >= 3 ? '#4ADE80' : '#EF4444');
  }

  // Glowing live active dot + vertical hairline stem
  const [ax, ay] = pts[activeIdx];
  svg.appendChild(el('line', { x1: ax, x2: ax, y1: ay, y2: bottomY, stroke: glowColor, 'stroke-width': 1, 'stroke-opacity': 0.48 }));
  svg.appendChild(el('circle', { cx: ax, cy: ay, r: 12, fill: 'url(#elevDotGlow)' }));
  svg.appendChild(el('circle', { cx: ax, cy: ay, r: 4.3, fill: glowColor, stroke: '#F5F7FA', 'stroke-width': 1.5 }));

  const activeAnchor = activeIdx <= 12 ? 'start' : activeIdx >= 50 ? 'end' : 'middle';
  const activeTopLabel = isId
    ? `${state.year} · ${fmtZ(activeYearZ, 2).replace('.', ',')}σ`
    : `${state.year} · ${fmtZ(activeYearZ, 2)}σ`;
  svg.appendChild(
    el('text', {
      x: ax,
      y: bottomY + 12,
      'text-anchor': activeAnchor,
      fill: '#F5F7FA',
      'font-size': 9.8,
      'font-weight': 700,
      'font-family': 'Inter, sans-serif'
    }, activeTopLabel)
  );
  svg.appendChild(
    el('text', {
      x: ax,
      y: bottomY + 23,
      'text-anchor': activeAnchor,
      fill: breached ? '#FCA5A5' : '#86EFAC',
      'font-size': 9.5,
      'font-weight': 600,
      'font-family': 'JetBrains Mono, monospace'
    }, `Rp ${Math.round(activePt.idr).toLocaleString(isId ? 'id-ID' : 'en-US')}`)
  );

  // Subtle interactive scrub overlay across the full chart width
  const pickIndex = (clientX) => {
    const rect = svg.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left - (padL / w) * rect.width) / ((plotW / w) * rect.width)));
    return Math.round(frac * (data.length - 1));
  };
  const nearestYearForIdx = (idx) => {
    if (idx <= 26) return 2022;
    if (idx <= 38) return 2023;
    if (idx <= 50) return 2024;
    if (idx <= 58) return 2025;
    return 2026;
  };

  let scrubbing = false;
  const hitRect = el('rect', { x: 0, y: 0, width: w, height: h, fill: 'transparent' });
  hitRect.addEventListener('pointerdown', (e) => {
    scrubbing = true;
    hitRect.setPointerCapture?.(e.pointerId);
    const yr = nearestYearForIdx(pickIndex(e.clientX));
    onScrubYear(yr);
  });
  hitRect.addEventListener('pointermove', (e) => {
    const idx = pickIndex(e.clientX);
    if (scrubbing) {
      const yr = nearestYearForIdx(idx);
      if (yr !== state.year) onScrubYear(yr);
    } else {
      onHoverPoint(data[idx], lim, e.clientX, e.clientY);
    }
  });
  hitRect.addEventListener('pointerup', (e) => {
    scrubbing = false;
    hitRect.releasePointerCapture?.(e.pointerId);
  });
  hitRect.addEventListener('pointerleave', () => {
    scrubbing = false;
    onHoverPoint(null, lim, 0, 0);
  });
  svg.appendChild(hitRect);

  container.innerHTML = '';
  container.appendChild(svg);
  return lim;
}

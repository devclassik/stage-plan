(function (global) {
  'use strict';

  const {
    STAGE_CONFIG,
    VOICE_SECTIONS,
    INSTRUMENT_SECTIONS,
    ALL_SECTIONS,
    SECTION_MAP,
    FAMILIES,
    PRESETS,
  } = global.StagePlanConfig;

  const { computeStageLayout, polarToXY } = global.StageLayoutEngine;

  const STORAGE_KEY = 'stageplan_app_state_v1';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const THEMES = {
    hall: {
      bg: '#181c24',
      stageFill: '#202530',
      stageStroke: '#384154',
      shellStroke: '#4c5770',
      grid: 'rgba(255,255,255,0.045)',
      riserFill: 'rgba(212, 168, 83, 0.08)',
      riserStroke: 'rgba(212, 168, 83, 0.32)',
      arcStroke: 'rgba(148, 163, 184, 0.18)',
      textPrimary: '#edf2f7',
      textMuted: '#8e9ab0',
      podiumFill: '#2d3444',
      podiumStroke: '#d4a853',
      pianoFill: '#12151c',
      pianoStroke: '#6b7a99',
      seatStroke: '#0f1218',
      labelPillBg: 'rgba(17, 20, 27, 0.84)',
    },
    light: {
      bg: '#ffffff',
      stageFill: '#f8fafc',
      stageStroke: '#cbd5e1',
      shellStroke: '#94a3b8',
      grid: 'rgba(15, 23, 42, 0.06)',
      riserFill: 'rgba(217, 164, 65, 0.12)',
      riserStroke: 'rgba(180, 128, 35, 0.45)',
      arcStroke: 'rgba(100, 116, 139, 0.28)',
      textPrimary: '#0f172a',
      textMuted: '#64748b',
      podiumFill: '#e2e8f0',
      podiumStroke: '#b45309',
      pianoFill: '#1e293b',
      pianoStroke: '#475569',
      seatStroke: '#ffffff',
      labelPillBg: 'rgba(255, 255, 255, 0.92)',
    },
    blueprint: {
      bg: '#0c203d',
      stageFill: '#10294d',
      stageStroke: '#3b82f6',
      shellStroke: '#60a5fa',
      grid: 'rgba(147, 197, 253, 0.1)',
      riserFill: 'rgba(59, 130, 246, 0.12)',
      riserStroke: 'rgba(147, 197, 253, 0.48)',
      arcStroke: 'rgba(147, 197, 253, 0.25)',
      textPrimary: '#eff6ff',
      textMuted: '#93c5fd',
      podiumFill: '#1e3a5f',
      podiumStroke: '#93c5fd',
      pianoFill: '#0a1930',
      pianoStroke: '#60a5fa',
      seatStroke: '#09192f',
      labelPillBg: 'rgba(10, 25, 48, 0.88)',
    },
  };

  function getDefaultCounts(mode) {
    const counts = {};
    VOICE_SECTIONS.forEach((s) => {
      counts[s.id] = mode === 'combined' ? s.defaultCombined : s.defaultChoir;
    });
    INSTRUMENT_SECTIONS.forEach((s) => {
      counts[s.id] = mode === 'combined' ? s.defaultCombined : s.defaultOrchestra;
    });
    return counts;
  }

  function createInitialState() {
    const defaultState = {
      title: 'Concert Stage Plan',
      mode: 'combined', // 'choir' | 'orchestra' | 'combined'
      choirFormation: 'satb',
      choirTiers: 4,
      riserShape: 'curved',
      includeOrgan: true,
      includePiano: true,
      orchestraSeating: 'american',
      stageWidthM: 18,
      stageDepthM: 12,
      theme: 'hall',
      showLabels: true,
      showNumbers: false,
      showGrid: true,
      snapToGrid: false,
      counts: getDefaultCounts('combined'),
      seatOverrides: {},
    };

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...defaultState,
          ...parsed,
          counts: { ...defaultState.counts, ...(parsed.counts || {}) },
          seatOverrides: parsed.seatOverrides || {},
        };
      }
    } catch (_) {
      // Ignore storage errors
    }
    return defaultState;
  }

  let state = createInitialState();
  let currentLayout = null;
  let selectedSeatId = null;

  // Viewport zoom/pan state
  let zoom = 1;
  let panX = 0;
  let panY = 0;

  // Dragging state
  let dragSeat = null;
  let dragMoved = false;
  let panDrag = null;

  // DOM Elements
  const els = {
    appShell: document.querySelector('.app-shell'),
    modeBtns: document.querySelectorAll('.mode-btn'),
    presetSelect: document.getElementById('presetSelect'),
    choirFormation: document.getElementById('choirFormation'),
    choirTiers: document.getElementById('choirTiers'),
    riserShape: document.getElementById('riserShape'),
    includeOrgan: document.getElementById('includeOrgan'),
    includePiano: document.getElementById('includePiano'),
    orchestraSeating: document.getElementById('orchestraSeating'),
    stageWidthM: document.getElementById('stageWidthM'),
    stageDepthM: document.getElementById('stageDepthM'),
    familiesContainer: document.getElementById('familiesContainer'),
    btnResetCounts: document.getElementById('btnResetCounts'),
    btnClearAll: document.getElementById('btnClearAll'),
    planTitle: document.getElementById('planTitle'),
    themeBtns: document.querySelectorAll('.seg-btn[data-theme]'),
    toggleLabels: document.getElementById('toggleLabels'),
    toggleNumbers: document.getElementById('toggleNumbers'),
    toggleGrid: document.getElementById('toggleGrid'),
    toggleSnap: document.getElementById('toggleSnap'),
    btnZoomOut: document.getElementById('btnZoomOut'),
    btnZoomIn: document.getElementById('btnZoomIn'),
    btnZoomFit: document.getElementById('btnZoomFit'),
    zoomLabel: document.getElementById('zoomLabel'),
    btnResetLayout: document.getElementById('btnResetLayout'),
    btnSaveJson: document.getElementById('btnSaveJson'),
    btnLoadJson: document.getElementById('btnLoadJson'),
    fileLoadJson: document.getElementById('fileLoadJson'),
    btnExportSvg: document.getElementById('btnExportSvg'),
    btnExportPng: document.getElementById('btnExportPng'),
    btnPrint: document.getElementById('btnPrint'),
    canvasViewport: document.getElementById('canvasViewport'),
    stageTransformLayer: document.getElementById('stageTransformLayer'),
    stageSvg: document.getElementById('stageSvg'),
    seatTooltip: document.getElementById('seatTooltip'),
    seatInspector: document.getElementById('seatInspector'),
    inspectorDot: document.getElementById('inspectorDot'),
    inspectorTitle: document.getElementById('inspectorTitle'),
    inspectorLabelInput: document.getElementById('inspectorLabelInput'),
    inspectorPrincipal: document.getElementById('inspectorPrincipal'),
    btnCloseInspector: document.getElementById('btnCloseInspector'),
    btnResetSeatPos: document.getElementById('btnResetSeatPos'),
    statsPills: document.getElementById('statsPills'),
    legendStrip: document.getElementById('legendStrip'),
    printRoster: document.getElementById('printRoster'),
  };

  function persistState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // Ignore quota errors
    }
  }

  function svgEl(tag, attrs = {}, textContent = null) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) {
        node.setAttribute(k, String(v));
      }
    }
    if (textContent !== null) {
      node.textContent = textContent;
    }
    return node;
  }

  function populatePresets() {
    PRESETS.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      els.presetSelect.appendChild(opt);
    });
  }

  function syncControlsFromState() {
    els.appShell.dataset.mode = state.mode;
    els.planTitle.value = state.title;
    els.choirFormation.value = state.choirFormation;
    els.choirTiers.value = String(state.choirTiers);
    els.riserShape.value = state.riserShape;
    els.includeOrgan.checked =
      state.mode === 'choir' ? Boolean(state.includeOrgan) : (state.counts.organ || 0) > 0;
    els.includePiano.checked =
      state.mode === 'choir' ? Boolean(state.includePiano) : (state.counts.piano || 0) > 0;
    els.orchestraSeating.value = state.orchestraSeating;
    els.stageWidthM.value = state.stageWidthM;
    els.stageDepthM.value = state.stageDepthM;

    els.modeBtns.forEach((btn) => {
      const isActive = btn.dataset.mode === state.mode;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });

    els.themeBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.theme === state.theme);
    });
    els.canvasViewport.className = `canvas-viewport theme-${state.theme}`;

    els.toggleLabels.classList.toggle('active', state.showLabels);
    els.toggleNumbers.classList.toggle('active', state.showNumbers);
    els.toggleGrid.classList.toggle('active', state.showGrid);
    els.toggleSnap.classList.toggle('active', state.snapToGrid);
  }

  function buildFamilyAccordions() {
    els.familiesContainer.innerHTML = '';

    FAMILIES.forEach((family) => {
      if (!family.modes.includes(state.mode)) return;

      const sections = ALL_SECTIONS.filter((s) => s.family === family.id);
      const familyTotal = sections.reduce((sum, s) => sum + (state.counts[s.id] || 0), 0);

      const details = document.createElement('details');
      details.className = 'accordion';
      details.open = true;

      const summary = document.createElement('summary');
      summary.className = 'accordion-header';
      summary.innerHTML = `<span>${family.label}</span><span class="family-badge" data-family-badge="${family.id}">${familyTotal}</span>`;
      details.appendChild(summary);

      const body = document.createElement('div');
      body.className = 'accordion-body counter-list';

      sections.forEach((sec) => {
        const count = state.counts[sec.id] || 0;
        const row = document.createElement('div');
        row.className = `counter-row${count === 0 ? ' is-zero' : ''}`;
        row.dataset.rowSection = sec.id;
        row.innerHTML = `
          <div class="counter-info">
            <span class="color-dot" style="background:${sec.color};color:${sec.color}"></span>
            <span class="counter-name" title="${sec.name}">${sec.name}</span>
            <span class="counter-code">${sec.code}</span>
          </div>
          <div class="stepper">
            <button type="button" class="step-btn" data-step="-1" data-section="${sec.id}" aria-label="Decrease ${sec.name}">−</button>
            <input type="number" class="step-input" data-section="${sec.id}" min="0" max="${sec.max}" value="${count}" aria-label="${sec.name} count" />
            <button type="button" class="step-btn" data-step="1" data-section="${sec.id}" aria-label="Increase ${sec.name}">+</button>
          </div>
        `;
        body.appendChild(row);
      });

      details.appendChild(body);
      els.familiesContainer.appendChild(details);
    });
  }

  function updateFamilyBadges() {
    FAMILIES.forEach((family) => {
      const badge = els.familiesContainer.querySelector(`[data-family-badge="${family.id}"]`);
      if (!badge) return;
      const sections = ALL_SECTIONS.filter((s) => s.family === family.id);
      const total = sections.reduce((sum, s) => sum + (state.counts[s.id] || 0), 0);
      badge.textContent = String(total);
    });
  }

  function setSectionCount(sectionId, value) {
    const sec = SECTION_MAP[sectionId];
    if (!sec) return;
    const clamped = Math.max(0, Math.min(sec.max, Number.isFinite(value) ? Math.round(value) : 0));
    state.counts[sectionId] = clamped;

    const input = els.familiesContainer.querySelector(`input.step-input[data-section="${sectionId}"]`);
    if (input && Number(input.value) !== clamped) {
      input.value = String(clamped);
    }
    const row = els.familiesContainer.querySelector(`.counter-row[data-row-section="${sectionId}"]`);
    if (row) {
      row.classList.toggle('is-zero', clamped === 0);
    }

    if (sectionId === 'organ') {
      state.includeOrgan = clamped > 0;
      els.includeOrgan.checked = state.includeOrgan;
    } else if (sectionId === 'piano') {
      state.includePiano = clamped > 0;
      els.includePiano.checked = state.includePiano;
    }

    updateFamilyBadges();
    persistState();
    renderStage();
  }

  function renderGrandPiano(prop, theme) {
    const g = svgEl('g', {
      transform: `translate(${prop.x.toFixed(1)}, ${prop.y.toFixed(1)}) rotate(${prop.rotation || 0})`,
      filter: 'url(#softShadow)',
    });
    const bodyG = svgEl('g', prop.mirror ? { transform: 'scale(-1, 1)' } : {});
    // Classic grand piano silhouette
    bodyG.appendChild(
      svgEl('path', {
        d: 'M -36 -18 L 30 -18 C 46 -18, 52 -4, 38 10 C 26 22, 16 32, -8 34 L -36 34 Z',
        fill: theme.pianoFill,
        stroke: theme.pianoStroke,
        'stroke-width': 2,
      })
    );
    // Keyboard strip
    bodyG.appendChild(
      svgEl('rect', {
        x: -36,
        y: -15,
        width: 8,
        height: 46,
        rx: 1.5,
        fill: '#e2e8f0',
        opacity: 0.9,
      })
    );
    g.appendChild(bodyG);
    g.appendChild(
      svgEl(
        'text',
        {
          x: 0,
          y: 10,
          'text-anchor': 'middle',
          fill: theme.textMuted,
          'font-size': 10,
          'font-weight': 600,
          'font-family': 'system-ui, sans-serif',
        },
        prop.label || 'Piano'
      )
    );
    return g;
  }

  function renderOrganConsole(prop, theme) {
    const g = svgEl('g', {
      transform: `translate(${prop.x.toFixed(1)}, ${prop.y.toFixed(1)}) rotate(${prop.rotation || 0})`,
      filter: 'url(#softShadow)',
    });
    // Organ console body
    g.appendChild(
      svgEl('rect', {
        x: -34,
        y: -22,
        width: 68,
        height: 44,
        rx: 5,
        fill: theme.pianoFill,
        stroke: '#7e6fa8',
        'stroke-width': 2,
      })
    );
    // Dual manual keyboards
    g.appendChild(
      svgEl('rect', {
        x: -26,
        y: 6,
        width: 52,
        height: 5,
        rx: 1,
        fill: '#e2e8f0',
        opacity: 0.9,
      })
    );
    g.appendChild(
      svgEl('rect', {
        x: -26,
        y: 13,
        width: 52,
        height: 5,
        rx: 1,
        fill: '#cbd5e1',
        opacity: 0.85,
      })
    );
    // Organ pipes accent along top edge
    for (let px = -24; px <= 24; px += 8) {
      g.appendChild(
        svgEl('circle', {
          cx: px,
          cy: -14,
          r: 2.2,
          fill: '#d4a853',
          opacity: 0.8,
        })
      );
    }
    g.appendChild(
      svgEl(
        'text',
        {
          x: 0,
          y: -1,
          'text-anchor': 'middle',
          fill: theme.textMuted,
          'font-size': 10,
          'font-weight': 600,
          'font-family': 'system-ui, sans-serif',
        },
        prop.label || 'Organ'
      )
    );
    return g;
  }

  function renderPodium(podium, theme) {
    const g = svgEl('g', {
      transform: `translate(${podium.x}, ${podium.y})`,
      filter: 'url(#softShadow)',
    });
    // Podium platform
    g.appendChild(
      svgEl('rect', {
        x: -38,
        y: -20,
        width: 76,
        height: 40,
        rx: 7,
        fill: theme.podiumFill,
        stroke: theme.podiumStroke,
        'stroke-width': 2,
      })
    );
    // Music stand front edge
    g.appendChild(
      svgEl('path', {
        d: 'M -16 -24 L 16 -24 L 12 -18 L -12 -18 Z',
        fill: theme.podiumStroke,
      })
    );
    g.appendChild(
      svgEl(
        'text',
        {
          x: 0,
          y: 5,
          'text-anchor': 'middle',
          fill: theme.textPrimary,
          'font-size': 11,
          'font-weight': 700,
          'letter-spacing': '0.06em',
          'font-family': 'system-ui, sans-serif',
        },
        'CONDUCTOR'
      )
    );
    return g;
  }

  function renderStage(overrideThemeKey) {
    currentLayout = computeStageLayout(state);
    const theme = THEMES[overrideThemeKey || state.theme] || THEMES.hall;
    const svg = els.stageSvg;
    svg.innerHTML = '';

    const W = STAGE_CONFIG.viewWidth;
    const H = STAGE_CONFIG.viewHeight;

    // 0. SVG Defs: Concert Spotlight, Stage Depth & Soft Shadows
    const defs = svgEl('defs');
    const stageGrad = svgEl('radialGradient', { id: 'stageSpotlight', cx: '50%', cy: '46%', r: '62%' });
    if ((overrideThemeKey || state.theme) === 'hall') {
      stageGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#2c3347' }));
      stageGrad.appendChild(svgEl('stop', { offset: '55%', 'stop-color': '#1f2432' }));
      stageGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#151923' }));
    } else if ((overrideThemeKey || state.theme) === 'blueprint') {
      stageGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#163866' }));
      stageGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#0d2342' }));
    } else {
      stageGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#ffffff' }));
      stageGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#f1f5f9' }));
    }
    defs.appendChild(stageGrad);

    // Subtle glossy bevel overlay for seats
    const seatSheen = svgEl('radialGradient', { id: 'seatSheen', cx: '32%', cy: '28%', r: '72%' });
    seatSheen.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#ffffff', 'stop-opacity': '0.35' }));
    seatSheen.appendChild(svgEl('stop', { offset: '55%', 'stop-color': '#ffffff', 'stop-opacity': '0' }));
    seatSheen.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#000000', 'stop-opacity': '0.26' }));
    defs.appendChild(seatSheen);

    // Drop shadow filter for podium, props, and seats
    const shadow = svgEl('filter', { id: 'softShadow', x: '-25%', y: '-25%', width: '150%', height: '150%' });
    shadow.appendChild(svgEl('feDropShadow', { dx: 0, dy: 2.5, stdDeviation: 2.6, 'flood-color': '#000000', 'flood-opacity': '0.35' }));
    defs.appendChild(shadow);

    svg.appendChild(defs);

    // 1. Background & Stage Frame
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 18, fill: theme.bg }));

    // Stage Floor with spotlight gradient
    svg.appendChild(
      svgEl('rect', {
        x: 42,
        y: 54,
        width: W - 84,
        height: H - 108,
        rx: 22,
        fill: 'url(#stageSpotlight)',
        stroke: theme.stageStroke,
        'stroke-width': 2,
      })
    );

    // Proscenium / Front Stage Apron Lip Curve
    svg.appendChild(
      svgEl('path', {
        d: `M 96 ${H - 54} Q ${W / 2} ${H - 34} ${W - 96} ${H - 54}`,
        fill: 'none',
        stroke: theme.podiumStroke,
        'stroke-width': 2,
        opacity: 0.45,
      })
    );

    // Subtle Grid
    if (state.showGrid) {
      const gridG = svgEl('g', { stroke: theme.grid, 'stroke-width': 1 });
      for (let x = 80; x <= W - 80; x += 40) {
        gridG.appendChild(svgEl('line', { x1: x, y1: 56, x2: x, y2: H - 56 }));
      }
      for (let y = 80; y <= H - 80; y += 40) {
        gridG.appendChild(svgEl('line', { x1: 44, y1: y, x2: W - 44, y2: y }));
      }
      svg.appendChild(gridG);
    }

    // Acoustic Rear Wall Shell Curve
    svg.appendChild(
      svgEl('path', {
        d: `M 90 120 Q ${W / 2} 36 ${W - 90} 120`,
        fill: 'none',
        stroke: theme.shellStroke,
        'stroke-width': 2,
        'stroke-dasharray': '6 6',
        opacity: 0.65,
      })
    );

    // Stage Header (Title & Dimensions)
    const modeTitleMap = {
      choir: 'Full Choir',
      orchestra: 'Full Orchestra',
      combined: 'Choir & Orchestra',
    };
    svg.appendChild(
      svgEl(
        'text',
        {
          x: 64,
          y: 36,
          fill: theme.textPrimary,
          'font-size': 17,
          'font-weight': 700,
          'font-family': 'system-ui, sans-serif',
        },
        state.title || 'Concert Stage Plan'
      )
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x: W - 64,
          y: 36,
          'text-anchor': 'end',
          fill: theme.textMuted,
          'font-size': 12.5,
          'font-family': 'ui-monospace, monospace',
        },
        `${modeTitleMap[state.mode]} • ${currentLayout.stats.totalPerformers} Performers • ${state.stageWidthM}m × ${state.stageDepthM}m`
      )
    );

    // Directional Stage Labels
    svg.appendChild(
      svgEl(
        'text',
        {
          x: W / 2,
          y: 78,
          'text-anchor': 'middle',
          fill: theme.textMuted,
          'font-size': 11,
          'font-weight': 600,
          'letter-spacing': '0.14em',
          'font-family': 'system-ui, sans-serif',
        },
        'UPSTAGE / ACOUSTIC SHELL'
      )
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x: W / 2,
          y: H - 22,
          'text-anchor': 'middle',
          fill: theme.textMuted,
          'font-size': 12,
          'font-weight': 700,
          'letter-spacing': '0.2em',
          'font-family': 'system-ui, sans-serif',
        },
        '▼   AUDIENCE / CONCERT HALL   ▼'
      )
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x: 62,
          y: H / 2,
          transform: `rotate(-90 62 ${H / 2})`,
          'text-anchor': 'middle',
          fill: theme.textMuted,
          'font-size': 10.5,
          'letter-spacing': '0.14em',
          'font-family': 'system-ui, sans-serif',
        },
        'STAGE RIGHT (CONDUCTOR LEFT)'
      )
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x: W - 62,
          y: H / 2,
          transform: `rotate(90 ${W - 62} ${H / 2})`,
          'text-anchor': 'middle',
          fill: theme.textMuted,
          'font-size': 10.5,
          'letter-spacing': '0.14em',
          'font-family': 'system-ui, sans-serif',
        },
        'STAGE LEFT (CONDUCTOR RIGHT)'
      )
    );

    // 2. Orchestra Guide Arcs
    if (currentLayout.arcs.length > 0) {
      const arcsG = svgEl('g', { class: 'orchestra-arcs' });
      currentLayout.arcs.forEach((arc) => {
        const pStart = polarToXY(arc.cx, arc.cy, arc.r, arc.angleStart);
        const pEnd = polarToXY(arc.cx, arc.cy, arc.r, arc.angleEnd);
        arcsG.appendChild(
          svgEl('path', {
            d: `M ${pStart.x.toFixed(1)} ${pStart.y.toFixed(1)} A ${arc.r.toFixed(1)} ${arc.r.toFixed(1)} 0 0 1 ${pEnd.x.toFixed(1)} ${pEnd.y.toFixed(1)}`,
            fill: 'none',
            stroke: theme.arcStroke,
            'stroke-width': 1.4,
            'stroke-dasharray': '5 5',
          })
        );
      });
      svg.appendChild(arcsG);
    }

    // 3. Choir Risers (stepped elevation shading)
    if (currentLayout.risers.length > 0) {
      const risersG = svgEl('g', { class: 'choir-risers' });
      const activeThemeKey = overrideThemeKey || state.theme;
      currentLayout.risers.forEach((r, idx) => {
        const stepOpacity = 0.07 + idx * 0.032;
        const fill =
          activeThemeKey === 'blueprint'
            ? `rgba(59, 130, 246, ${(0.08 + idx * 0.035).toFixed(3)})`
            : `rgba(224, 179, 90, ${stepOpacity.toFixed(3)})`;
        if (r.type === 'arc') {
          risersG.appendChild(
            svgEl('path', {
              d: r.path,
              fill,
              stroke: theme.riserStroke,
              'stroke-width': 1.4,
            })
          );
        } else {
          risersG.appendChild(
            svgEl('rect', {
              x: r.x,
              y: r.y,
              width: r.width,
              height: r.height,
              rx: 7,
              fill,
              stroke: theme.riserStroke,
              'stroke-width': 1.4,
            })
          );
        }

        // Tier label
        risersG.appendChild(
          svgEl(
            'text',
            {
              x: r.labelPos.x.toFixed(1),
              y: r.labelPos.y.toFixed(1),
              'text-anchor': 'middle',
              fill: theme.textMuted,
              'font-size': 10.5,
              'font-weight': 600,
              'font-family': 'ui-monospace, monospace',
            },
            `T${r.tier}`
          )
        );
      });
      svg.appendChild(risersG);
    }

    // 4. Props (Organ, Grand Piano, etc.)
    if (currentLayout.props.length > 0) {
      const propsG = svgEl('g', { class: 'stage-props' });
      currentLayout.props.forEach((prop) => {
        if (prop.type === 'piano') {
          propsG.appendChild(renderGrandPiano(prop, theme));
        } else if (prop.type === 'organ') {
          propsG.appendChild(renderOrganConsole(prop, theme));
        }
      });
      svg.appendChild(propsG);
    }

    // 5. Conductor Podium
    svg.appendChild(renderPodium(currentLayout.podium, theme));

    // 6. Seats
    const seatsG = svgEl('g', { class: 'stage-seats' });
    currentLayout.seats.forEach((seat) => {
      const isSelected = seat.id === selectedSeatId;
      const g = svgEl('g', {
        class: `seat-group${isSelected ? ' selected' : ''}`,
        'data-seat-id': seat.id,
        transform: `translate(${seat.x.toFixed(1)}, ${seat.y.toFixed(1)})`,
      });

      // Principal / Leader outer halo
      if (seat.isPrincipal && seat.customLabel) {
        g.appendChild(
          svgEl('circle', {
            r: seat.radius + 3.5,
            fill: 'none',
            stroke: '#facc15',
            'stroke-width': 1.6,
            'stroke-dasharray': '3 2',
          })
        );
      }

      // Main seat circle + glossy tactile bevel
      g.appendChild(
        svgEl('circle', {
          class: 'seat-circle',
          r: seat.radius,
          fill: seat.color,
          stroke: isSelected ? '#fef08a' : theme.seatStroke,
          'stroke-width': isSelected ? 2.8 : 1.5,
          filter: 'url(#softShadow)',
        })
      );
      g.appendChild(
        svgEl('circle', {
          r: seat.radius - 0.6,
          fill: 'url(#seatSheen)',
          'pointer-events': 'none',
        })
      );

      // Inside text (code or number)
      const labelText = state.showNumbers ? String(seat.number) : seat.code;
      const fontSize = seat.radius <= 12 ? 8.5 : 9.5;
      g.appendChild(
        svgEl(
          'text',
          {
            y: 3.3,
            'text-anchor': 'middle',
            fill: '#ffffff',
            'font-size': fontSize,
            'font-weight': 700,
            'font-family': 'system-ui, sans-serif',
            'pointer-events': 'none',
          },
          labelText
        )
      );

      // Custom player/soloist name tag below seat
      if (seat.customLabel) {
        const tagW = Math.max(42, seat.customLabel.length * 6.2 + 10);
        g.appendChild(
          svgEl('rect', {
            x: -tagW / 2,
            y: seat.radius + 3,
            width: tagW,
            height: 15,
            rx: 4,
            fill: theme.labelPillBg,
            stroke: seat.color,
            'stroke-width': 0.9,
          })
        );
        g.appendChild(
          svgEl(
            'text',
            {
              y: seat.radius + 13.5,
              'text-anchor': 'middle',
              fill: theme.textPrimary,
              'font-size': 9.5,
              'font-weight': 600,
              'font-family': 'system-ui, sans-serif',
              'pointer-events': 'none',
            },
            seat.customLabel
          )
        );
      }

      seatsG.appendChild(g);
    });
    svg.appendChild(seatsG);

    // 7. Section Labels Overlay
    if (state.showLabels && currentLayout.sectionLabels.length > 0) {
      const labelsG = svgEl('g', { class: 'section-labels', 'pointer-events': 'none' });
      currentLayout.sectionLabels.forEach((lbl) => {
        const text = lbl.text;
        const pillW = Math.max(54, text.length * 6.4 + 14);
        const yPos = Math.max(88, lbl.y);
        labelsG.appendChild(
          svgEl('rect', {
            x: lbl.x - pillW / 2,
            y: yPos - 11,
            width: pillW,
            height: 18,
            rx: 9,
            fill: theme.labelPillBg,
            stroke: lbl.color,
            'stroke-width': 1,
          })
        );
        labelsG.appendChild(
          svgEl(
            'text',
            {
              x: lbl.x,
              y: yPos + 1.5,
              'text-anchor': 'middle',
              fill: theme.textPrimary,
              'font-size': 10,
              'font-weight': 700,
              'font-family': 'system-ui, sans-serif',
            },
            text
          )
        );
      });
      svg.appendChild(labelsG);
    }

    renderStatusBar();
    renderPrintRoster();
  }

  function renderStatusBar() {
    const { stats } = currentLayout;
    const pills = [
      `<span class="stat-pill">Total <strong>${stats.totalPerformers}</strong></span>`,
    ];
    if (state.mode !== 'orchestra') {
      pills.push(`<span class="stat-pill">Choir <strong>${stats.choirCount}</strong></span>`);
      pills.push(`<span class="stat-pill">Risers <strong>${stats.riserTiers} tiers</strong></span>`);
    }
    if (state.mode !== 'choir') {
      pills.push(`<span class="stat-pill">Orchestra <strong>${stats.orchestraCount}</strong></span>`);
      pills.push(`<span class="stat-pill">Est. Stands <strong>${stats.standsEstimate}</strong></span>`);
    }
    els.statsPills.innerHTML = pills.join('');

    // Active section legend
    const activeSections = ALL_SECTIONS.filter((s) => {
      if (state.mode === 'choir' && s.family !== 'voices') return false;
      if (state.mode === 'orchestra' && s.family === 'voices') return false;
      return (state.counts[s.id] || 0) > 0;
    });

    els.legendStrip.innerHTML = activeSections
      .map(
        (s) =>
          `<span class="legend-item"><span class="legend-swatch" style="background:${s.color}"></span>${s.name} (${state.counts[s.id]})</span>`
      )
      .join('');
  }

  function renderPrintRoster() {
    const activeSections = ALL_SECTIONS.filter((s) => {
      if (state.mode === 'choir' && s.family !== 'voices') return false;
      if (state.mode === 'orchestra' && s.family === 'voices') return false;
      return (state.counts[s.id] || 0) > 0;
    });

    const dateStr = new Date().toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });

    const itemsHtml = activeSections
      .map(
        (s) => `<div class="print-roster-item"><span>${s.name} (${s.code})</span><strong>${state.counts[s.id]}</strong></div>`
      )
      .join('');

    els.printRoster.innerHTML = `
      <h2>${escapeHtml(state.title || 'Concert Stage Plan')} — Ensemble Roster (${dateStr})</h2>
      <p style="margin:0 0 8px;color:#475569;">
        Total Performers: <strong>${currentLayout.stats.totalPerformers}</strong>
        ${state.mode !== 'orchestra' ? ` • Choir: <strong>${currentLayout.stats.choirCount}</strong> (${state.choirTiers} ${state.riserShape} tiers)` : ''}
        ${state.mode !== 'choir' ? ` • Orchestra: <strong>${currentLayout.stats.orchestraCount}</strong> (Est. ${currentLayout.stats.standsEstimate} music stands)` : ''}
        • Stage: ${state.stageWidthM}m × ${state.stageDepthM}m
      </p>
      <div class="print-roster-grid">${itemsHtml}</div>
    `;
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  /* =========================================================
     ZOOM & PAN
     ========================================================= */
  function applyViewportTransform() {
    els.stageTransformLayer.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    els.zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
  }

  function setZoom(nextZoom) {
    zoom = Math.max(0.55, Math.min(2.6, nextZoom));
    applyViewportTransform();
  }

  function resetView() {
    zoom = 1;
    panX = 0;
    panY = 0;
    applyViewportTransform();
  }

  /* =========================================================
     SEAT INSPECTOR & DRAG-AND-DROP
     ========================================================= */
  function clientToSvgPoint(clientX, clientY) {
    const pt = els.stageSvg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = els.stageSvg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const svgPt = pt.matrixTransform(ctm.inverse());
    return { x: svgPt.x, y: svgPt.y };
  }

  function openInspector(seatId) {
    const seat = currentLayout.seats.find((s) => s.id === seatId);
    if (!seat) return;
    selectedSeatId = seatId;
    els.inspectorDot.style.background = seat.color;
    els.inspectorTitle.textContent = `${seat.name} #${seat.number}`;
    els.inspectorLabelInput.value = seat.customLabel || '';
    els.inspectorPrincipal.checked = Boolean(seat.isPrincipal);
    els.seatInspector.hidden = false;
    renderStage();
  }

  function closeInspector() {
    selectedSeatId = null;
    els.seatInspector.hidden = true;
    renderStage();
  }

  function initStageInteractions() {
    // Pointer down on seat or empty stage (pan)
    els.stageSvg.addEventListener('pointerdown', (e) => {
      const seatGroup = e.target.closest('.seat-group');
      if (seatGroup) {
        const seatId = seatGroup.dataset.seatId;
        const seat = currentLayout.seats.find((s) => s.id === seatId);
        if (!seat) return;
        const pt = clientToSvgPoint(e.clientX, e.clientY);
        dragSeat = {
          seatId,
          offsetX: seat.x - pt.x,
          offsetY: seat.y - pt.y,
          startClientX: e.clientX,
          startClientY: e.clientY,
          node: seatGroup,
        };
        dragMoved = false;
        seatGroup.classList.add('dragging');
        els.stageSvg.setPointerCapture(e.pointerId);
        e.preventDefault();
        return;
      }

      // Pan background
      panDrag = {
        startX: e.clientX - panX,
        startY: e.clientY - panY,
        moved: false,
      };
      els.stageSvg.setPointerCapture(e.pointerId);
    });

    els.stageSvg.addEventListener('pointermove', (e) => {
      if (dragSeat) {
        const dx = e.clientX - dragSeat.startClientX;
        const dy = e.clientY - dragSeat.startClientY;
        if (Math.hypot(dx, dy) > 3) dragMoved = true;

        const pt = clientToSvgPoint(e.clientX, e.clientY);
        let nx = pt.x + dragSeat.offsetX;
        let ny = pt.y + dragSeat.offsetY;

        if (state.snapToGrid) {
          nx = Math.round(nx / 10) * 10;
          ny = Math.round(ny / 10) * 10;
        }
        nx = Math.max(60, Math.min(STAGE_CONFIG.viewWidth - 60, nx));
        ny = Math.max(70, Math.min(STAGE_CONFIG.viewHeight - 70, ny));

        state.seatOverrides[dragSeat.seatId] = {
          ...(state.seatOverrides[dragSeat.seatId] || {}),
          x: nx,
          y: ny,
        };
        dragSeat.node.setAttribute('transform', `translate(${nx.toFixed(1)}, ${ny.toFixed(1)})`);
        els.seatTooltip.hidden = true;
        return;
      }

      if (panDrag) {
        panX = e.clientX - panDrag.startX;
        panY = e.clientY - panDrag.startY;
        panDrag.moved = true;
        applyViewportTransform();
        return;
      }

      // Hover tooltip
      const seatGroup = e.target.closest('.seat-group');
      if (seatGroup && currentLayout) {
        const seat = currentLayout.seats.find((s) => s.id === seatGroup.dataset.seatId);
        if (seat) {
          const rect = els.canvasViewport.getBoundingClientRect();
          els.seatTooltip.innerHTML = `<strong>${seat.name} #${seat.number}</strong>${seat.customLabel ? ` — ${escapeHtml(seat.customLabel)}` : ''}`;
          els.seatTooltip.style.left = `${e.clientX - rect.left + 14}px`;
          els.seatTooltip.style.top = `${e.clientY - rect.top - 10}px`;
          els.seatTooltip.hidden = false;
          return;
        }
      }
      els.seatTooltip.hidden = true;
    });

    els.stageSvg.addEventListener('pointerup', (e) => {
      if (dragSeat) {
        dragSeat.node.classList.remove('dragging');
        const seatId = dragSeat.seatId;
        const wasDragged = dragMoved;
        dragSeat = null;
        if (wasDragged) {
          persistState();
          renderStage();
        } else {
          openInspector(seatId);
        }
        return;
      }

      if (panDrag) {
        const moved = panDrag.moved;
        panDrag = null;
        if (!moved && selectedSeatId) {
          closeInspector();
        }
      }
    });

    els.stageSvg.addEventListener('pointerleave', () => {
      els.seatTooltip.hidden = true;
    });

    // Mouse wheel zoom
    els.canvasViewport.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.1 : -0.1;
        setZoom(zoom + delta);
      },
      { passive: false }
    );
  }

  /* =========================================================
     EXPORT, SAVE, LOAD, PRINT
     ========================================================= */
  function safeFileSlug(title) {
    return (title || 'stage-plan').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'stage-plan';
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportSvg() {
    const serializer = new XMLSerializer();
    const svgString = '<?xml version="1.0" encoding="UTF-8"?>\n' + serializer.serializeToString(els.stageSvg);
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    downloadBlob(blob, `${safeFileSlug(state.title)}.svg`);
  }

  function exportPng() {
    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(els.stageSvg);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = STAGE_CONFIG.viewWidth * scale;
      canvas.height = STAGE_CONFIG.viewHeight * scale;
      const ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, STAGE_CONFIG.viewWidth, STAGE_CONFIG.viewHeight);
      URL.revokeObjectURL(url);

      canvas.toBlob((blob) => {
        if (blob) downloadBlob(blob, `${safeFileSlug(state.title)}.png`);
      }, 'image/png');
    };
    img.src = url;
  }

  function saveJson() {
    const payload = JSON.stringify(state, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    downloadBlob(blob, `${safeFileSlug(state.title)}.json`);
  }

  function loadJsonFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed !== 'object' || !parsed.counts) {
          throw new Error('Invalid stage plan file');
        }
        state = {
          ...createInitialState(),
          ...parsed,
          counts: { ...getDefaultCounts(parsed.mode || 'combined'), ...parsed.counts },
          seatOverrides: parsed.seatOverrides || {},
        };
        selectedSeatId = null;
        els.seatInspector.hidden = true;
        persistState();
        syncControlsFromState();
        buildFamilyAccordions();
        renderStage();
      } catch (err) {
        alert('Could not load JSON file. Please select a valid StagePlan JSON export.');
      }
    };
    reader.readAsText(file);
  }

  function printStagePlan() {
    const prevTheme = state.theme;
    // Render crisp light theme for printing
    renderStage('light');
    setTimeout(() => {
      window.print();
      renderStage(prevTheme);
    }, 60);
  }

  /* =========================================================
     EVENT BINDINGS
     ========================================================= */
  function bindEvents() {
    // Mode switching
    els.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.mode;
        if (nextMode === state.mode) return;
        state.mode = nextMode;
        selectedSeatId = null;
        els.seatInspector.hidden = true;
        els.presetSelect.value = '';
        persistState();
        syncControlsFromState();
        buildFamilyAccordions();
        renderStage();
      });
    });

    // Presets
    els.presetSelect.addEventListener('change', (e) => {
      const preset = PRESETS.find((p) => p.id === e.target.value);
      if (!preset) return;
      state.mode = preset.mode;
      state.title = preset.name;
      if (preset.choirFormation) state.choirFormation = preset.choirFormation;
      if (preset.choirTiers) state.choirTiers = preset.choirTiers;
      if (preset.riserShape) state.riserShape = preset.riserShape;
      if (typeof preset.includeOrgan === 'boolean') state.includeOrgan = preset.includeOrgan;
      if (typeof preset.includePiano === 'boolean') state.includePiano = preset.includePiano;
      if (preset.orchestraSeating) state.orchestraSeating = preset.orchestraSeating;

      // Apply preset counts (zeroing unspecified sections in that mode)
      const nextCounts = { ...state.counts };
      ALL_SECTIONS.forEach((s) => {
        if (Object.prototype.hasOwnProperty.call(preset.counts, s.id)) {
          nextCounts[s.id] = preset.counts[s.id];
        }
      });
      state.counts = nextCounts;
      state.seatOverrides = {};
      selectedSeatId = null;
      els.seatInspector.hidden = true;

      persistState();
      syncControlsFromState();
      buildFamilyAccordions();
      renderStage();
    });

    // Formation & stage settings
    els.choirFormation.addEventListener('change', (e) => {
      state.choirFormation = e.target.value;
      state.seatOverrides = {};
      persistState();
      renderStage();
    });
    els.choirTiers.addEventListener('change', (e) => {
      state.choirTiers = Number(e.target.value);
      state.seatOverrides = {};
      persistState();
      renderStage();
    });
    els.riserShape.addEventListener('change', (e) => {
      state.riserShape = e.target.value;
      state.seatOverrides = {};
      persistState();
      renderStage();
    });
    els.includeOrgan.addEventListener('change', (e) => {
      state.includeOrgan = e.target.checked;
      if (state.mode !== 'choir') {
        setSectionCount('organ', e.target.checked ? Math.max(1, state.counts.organ || 0) : 0);
      } else {
        persistState();
        renderStage();
      }
    });
    els.includePiano.addEventListener('change', (e) => {
      state.includePiano = e.target.checked;
      if (state.mode !== 'choir') {
        setSectionCount('piano', e.target.checked ? Math.max(1, state.counts.piano || 0) : 0);
      } else {
        persistState();
        renderStage();
      }
    });
    els.orchestraSeating.addEventListener('change', (e) => {
      state.orchestraSeating = e.target.value;
      state.seatOverrides = {};
      persistState();
      renderStage();
    });
    els.stageWidthM.addEventListener('input', (e) => {
      state.stageWidthM = Math.max(6, Math.min(40, Number(e.target.value) || 18));
      persistState();
      renderStage();
    });
    els.stageDepthM.addEventListener('input', (e) => {
      state.stageDepthM = Math.max(5, Math.min(30, Number(e.target.value) || 12));
      persistState();
      renderStage();
    });

    // Delegate section steppers & inputs
    els.familiesContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('.step-btn');
      if (!btn) return;
      const secId = btn.dataset.section;
      const delta = Number(btn.dataset.step);
      setSectionCount(secId, (state.counts[secId] || 0) + delta);
    });

    els.familiesContainer.addEventListener('input', (e) => {
      const input = e.target.closest('.step-input');
      if (!input) return;
      const secId = input.dataset.section;
      const val = input.value === '' ? 0 : parseInt(input.value, 10);
      setSectionCount(secId, val);
    });

    // Reset / Clear counts
    els.btnResetCounts.addEventListener('click', () => {
      state.counts = getDefaultCounts(state.mode);
      state.seatOverrides = {};
      selectedSeatId = null;
      els.seatInspector.hidden = true;
      persistState();
      buildFamilyAccordions();
      renderStage();
    });

    els.btnClearAll.addEventListener('click', () => {
      ALL_SECTIONS.forEach((s) => {
        if (state.mode === 'choir' && s.family !== 'voices') return;
        if (state.mode === 'orchestra' && s.family === 'voices') return;
        state.counts[s.id] = 0;
      });
      state.seatOverrides = {};
      selectedSeatId = null;
      els.seatInspector.hidden = true;
      persistState();
      buildFamilyAccordions();
      renderStage();
    });

    // Title
    els.planTitle.addEventListener('input', (e) => {
      state.title = e.target.value;
      persistState();
      renderStage();
    });

    // Themes
    els.themeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.theme = btn.dataset.theme;
        persistState();
        syncControlsFromState();
        renderStage();
      });
    });

    // Toggles
    els.toggleLabels.addEventListener('click', () => {
      state.showLabels = !state.showLabels;
      persistState();
      syncControlsFromState();
      renderStage();
    });
    els.toggleNumbers.addEventListener('click', () => {
      state.showNumbers = !state.showNumbers;
      persistState();
      syncControlsFromState();
      renderStage();
    });
    els.toggleGrid.addEventListener('click', () => {
      state.showGrid = !state.showGrid;
      persistState();
      syncControlsFromState();
      renderStage();
    });
    els.toggleSnap.addEventListener('click', () => {
      state.snapToGrid = !state.snapToGrid;
      persistState();
      syncControlsFromState();
    });

    // Zoom
    els.btnZoomIn.addEventListener('click', () => setZoom(zoom + 0.15));
    els.btnZoomOut.addEventListener('click', () => setZoom(zoom - 0.15));
    els.btnZoomFit.addEventListener('click', resetView);

    // Reset manual moves
    els.btnResetLayout.addEventListener('click', () => {
      Object.keys(state.seatOverrides).forEach((id) => {
        delete state.seatOverrides[id].x;
        delete state.seatOverrides[id].y;
      });
      persistState();
      renderStage();
    });

    // Inspector inputs
    els.btnCloseInspector.addEventListener('click', closeInspector);
    els.inspectorLabelInput.addEventListener('input', (e) => {
      if (!selectedSeatId) return;
      state.seatOverrides[selectedSeatId] = {
        ...(state.seatOverrides[selectedSeatId] || {}),
        customLabel: e.target.value.trim(),
      };
      persistState();
      renderStage();
    });
    els.inspectorPrincipal.addEventListener('change', (e) => {
      if (!selectedSeatId) return;
      state.seatOverrides[selectedSeatId] = {
        ...(state.seatOverrides[selectedSeatId] || {}),
        isPrincipal: e.target.checked,
      };
      persistState();
      renderStage();
    });
    els.btnResetSeatPos.addEventListener('click', () => {
      if (!selectedSeatId || !state.seatOverrides[selectedSeatId]) return;
      delete state.seatOverrides[selectedSeatId].x;
      delete state.seatOverrides[selectedSeatId].y;
      persistState();
      renderStage();
    });

    // Save / Load / Export / Print
    els.btnSaveJson.addEventListener('click', saveJson);
    els.btnLoadJson.addEventListener('click', () => els.fileLoadJson.click());
    els.fileLoadJson.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) loadJsonFile(file);
      e.target.value = '';
    });
    els.btnExportSvg.addEventListener('click', exportSvg);
    els.btnExportPng.addEventListener('click', exportPng);
    els.btnPrint.addEventListener('click', printStagePlan);
  }

  function init() {
    populatePresets();
    syncControlsFromState();
    buildFamilyAccordions();
    bindEvents();
    initStageInteractions();
    renderStage();
    applyViewportTransform();
  }

  init();
})(window);

(function (global) {
  'use strict';

  const { STAGE_CONFIG, SECTION_MAP, VOICE_SECTIONS, INSTRUMENT_SECTIONS } = global.StagePlanConfig;

  function degToRad(deg) {
    return (deg * Math.PI) / 180;
  }

  function polarToXY(cx, cy, radius, angleDeg) {
    const rad = degToRad(angleDeg);
    return {
      x: cx + radius * Math.sin(rad),
      y: cy - radius * Math.cos(rad),
    };
  }

  /**
   * Build an SVG path for a curved annular riser band between rInner and rOuter
   * from angleStartDeg to angleEndDeg (0 = straight upstage, negative = left, positive = right).
   */
  function buildArcBandPath(cx, cy, rInner, rOuter, angleStartDeg, angleEndDeg) {
    const p1 = polarToXY(cx, cy, rOuter, angleStartDeg);
    const p2 = polarToXY(cx, cy, rOuter, angleEndDeg);
    const p3 = polarToXY(cx, cy, rInner, angleEndDeg);
    const p4 = polarToXY(cx, cy, rInner, angleStartDeg);
    const largeArc = Math.abs(angleEndDeg - angleStartDeg) > 180 ? 1 : 0;

    return [
      `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`,
      `A ${rOuter.toFixed(1)} ${rOuter.toFixed(1)} 0 ${largeArc} 1 ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`,
      `L ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`,
      `A ${rInner.toFixed(1)} ${rInner.toFixed(1)} 0 ${largeArc} 0 ${p4.x.toFixed(1)} ${p4.y.toFixed(1)}`,
      'Z',
    ].join(' ');
  }

  /**
   * Distribute `count` players into `numRows` rows proportionally to row radii.
   */
  function distributeAcrossRows(count, radii) {
    if (count <= 0 || radii.length === 0) return radii.map(() => 0);
    const totalWeight = radii.reduce((a, b) => a + b, 0);
    const raw = radii.map((r) => (count * r) / totalWeight);
    const counts = raw.map((v) => Math.floor(v));
    let remainder = count - counts.reduce((a, b) => a + b, 0);
    const order = raw
      .map((v, idx) => ({ idx, frac: v - Math.floor(v) }))
      .sort((a, b) => b.frac - a.frac);
    for (let i = 0; i < remainder; i++) {
      counts[order[i % order.length].idx] += 1;
    }
    return counts;
  }

  /**
   * Place seats along a polar arc wedge (multi-row if needed).
   */
  function placePolarWedge({
    sectionId,
    count,
    cx,
    cy,
    rStart,
    rStep,
    maxRows,
    angleStart,
    angleEnd,
    seatRadius,
    minArcSpacing,
    startIndex = 1,
    groupLabel,
  }) {
    const seats = [];
    if (count <= 0) return seats;

    const section = SECTION_MAP[sectionId];
    const spanDeg = Math.abs(angleEnd - angleStart);
    const spanRad = degToRad(spanDeg);

    // Determine optimal number of rows based on spacing
    let numRows = 1;
    for (let rows = 1; rows <= maxRows; rows++) {
      let capacity = 0;
      for (let i = 0; i < rows; i++) {
        const r = rStart + i * rStep;
        const arcLen = r * spanRad;
        capacity += Math.max(1, Math.floor(arcLen / minArcSpacing) + 1);
      }
      numRows = rows;
      if (capacity >= count) break;
    }

    const radii = Array.from({ length: numRows }, (_, i) => rStart + i * rStep);
    const perRow = distributeAcrossRows(count, radii);

    let seatNum = startIndex;
    for (let rowIdx = 0; rowIdx < numRows; rowIdx++) {
      const n = perRow[rowIdx];
      if (n <= 0) continue;
      const r = radii[rowIdx];
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0.5 : (i + 0.5) / n;
        const angle = angleStart + t * (angleEnd - angleStart);
        const pos = polarToXY(cx, cy, r, angle);
        seats.push({
          id: `${sectionId}-${seatNum}`,
          sectionId,
          family: section.family,
          code: section.code,
          name: section.name,
          color: section.color,
          number: seatNum,
          x: pos.x,
          y: pos.y,
          angle,
          radius: seatRadius,
          row: rowIdx + 1,
          groupLabel: groupLabel || section.name,
          isPrincipal: seatNum === 1,
        });
        seatNum++;
      }
    }

    return seats;
  }

  /**
   * Place seats along a straight horizontal row segment.
   */
  function placeStraightSegment({
    sectionId,
    count,
    xStart,
    xEnd,
    y,
    seatRadius,
    tier,
    startIndex = 1,
  }) {
    const seats = [];
    if (count <= 0) return seats;
    const section = SECTION_MAP[sectionId];
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : (i + 0.5) / count;
      const x = xStart + t * (xEnd - xStart);
      seats.push({
        id: `${sectionId}-${startIndex + i}`,
        sectionId,
        family: section.family,
        code: section.code,
        name: section.name,
        color: section.color,
        number: startIndex + i,
        x,
        y,
        angle: 0,
        radius: seatRadius,
        row: tier,
        groupLabel: section.name,
        isPrincipal: startIndex + i === 1,
      });
    }
    return seats;
  }

  /**
   * Compute Choir Risers & Vocalist Seats (used in both 'choir' and 'combined' modes).
   */
  function layoutChoir(state, opts) {
    const { cx, cy, isCombined, baseRadius, maxOuterRadius } = opts;
    const counts = state.counts;
    const tiers = Math.max(2, Math.min(6, Number(state.choirTiers) || 4));
    const riserShape = state.riserShape || 'curved';
    const formation = state.choirFormation || 'satb';

    const sCount = counts.soprano || 0;
    const aCount = counts.alto || 0;
    const tCount = counts.tenor || 0;
    const bCount = counts.bass || 0;
    const totalChoir = sCount + aCount + tCount + bCount;

    const seats = [];
    const risers = [];
    const sectionLabels = [];
    const props = [];

    // Seat radius scales gently when choir is very large or combined
    const seatRadius = isCombined
      ? totalChoir > 90 ? 11.5 : 13
      : totalChoir > 90 ? 13 : 15.5;

    // Riser geometry
    const availableDepth = maxOuterRadius - baseRadius;
    const tierDepth = Math.min(isCombined ? 44 : 58, Math.max(30, availableDepth / tiers));
    const maxAngle = isCombined ? 54 : 62;

    // Straight riser dimensions
    const straightWidth = isCombined ? 1040 : 1020;
    const straightBottomY = isCombined ? 345 : 610;
    const straightTierDepth = Math.min(isCombined ? 44 : 62, (straightBottomY - 95) / tiers);

    // Generate riser shapes
    for (let t = 0; t < tiers; t++) {
      if (riserShape === 'curved') {
        const rIn = baseRadius + t * tierDepth;
        const rOut = rIn + tierDepth - 4;
        risers.push({
          tier: t + 1,
          type: 'arc',
          path: buildArcBandPath(cx, cy, rIn, rOut, -maxAngle, maxAngle),
          labelPos: polarToXY(cx, cy, (rIn + rOut) / 2, -maxAngle - 3.5),
          rMid: (rIn + rOut) / 2,
          rIn,
          rOut,
        });
      } else {
        const yBottom = straightBottomY - t * straightTierDepth;
        const yTop = yBottom - straightTierDepth + 4;
        const xLeft = cx - straightWidth / 2;
        risers.push({
          tier: t + 1,
          type: 'rect',
          x: xLeft,
          y: yTop,
          width: straightWidth,
          height: straightTierDepth - 4,
          yMid: (yTop + yBottom) / 2,
          labelPos: { x: xLeft - 24, y: (yTop + yBottom) / 2 + 4 },
        });
      }
    }

    if (totalChoir > 0) {
      const placeInTierSpan = (sectionId, count, tierIdx, fracStart, fracEnd, startNumber) => {
        if (count <= 0) return;
        const rObj = risers[tierIdx];
        if (!rObj) return;
        if (riserShape === 'curved') {
          const aStart = -maxAngle + 2.5 + fracStart * (maxAngle * 2 - 5);
          const aEnd = -maxAngle + 2.5 + fracEnd * (maxAngle * 2 - 5);
          const placed = placePolarWedge({
            sectionId,
            count,
            cx,
            cy,
            rStart: rObj.rMid,
            rStep: 1,
            maxRows: 1,
            angleStart: aStart,
            angleEnd: aEnd,
            seatRadius,
            minArcSpacing: seatRadius * 2.1,
            startIndex: startNumber,
          });
          seats.push(...placed);
        } else {
          const pad = 22;
          const usableW = straightWidth - pad * 2;
          const xStart = cx - straightWidth / 2 + pad + fracStart * usableW;
          const xEnd = cx - straightWidth / 2 + pad + fracEnd * usableW;
          const placed = placeStraightSegment({
            sectionId,
            count,
            xStart,
            xEnd,
            y: rObj.yMid,
            seatRadius,
            tier: tierIdx + 1,
            startIndex: startNumber,
          });
          seats.push(...placed);
        }
      };

      const placeVoiceAcrossTiers = (sectionId, count, tierIndices, fracStart, fracEnd, startNumber = 1) => {
        if (count <= 0 || tierIndices.length === 0) return startNumber;
        const weights = tierIndices.map((idx) => (riserShape === 'curved' ? risers[idx].rMid : 1));
        const perTier = distributeAcrossRows(count, weights);
        let nextNum = startNumber;
        tierIndices.forEach((tIdx, i) => {
          placeInTierSpan(sectionId, perTier[i], tIdx, fracStart, fracEnd, nextNum);
          nextNum += perTier[i];
        });
        return nextNum;
      };

      const allTierIndices = Array.from({ length: tiers }, (_, i) => i);

      if (formation === 'satb') {
        // Front tiers: Soprano (left) & Alto (right); Back tiers: Tenor (left) & Bass (right)
        const frontCount = Math.max(1, Math.floor(tiers / 2));
        const frontTiers = allTierIndices.slice(0, frontCount);
        const backTiers = allTierIndices.slice(frontCount);

        const frontTotal = sCount + aCount;
        const backTotal = tCount + bCount;

        if (frontTotal > 0) {
          const sFrac = sCount / frontTotal;
          const gap = sCount > 0 && aCount > 0 ? 0.025 : 0;
          placeVoiceAcrossTiers('soprano', sCount, frontTiers, 0, Math.max(0.05, sFrac - gap / 2));
          placeVoiceAcrossTiers('alto', aCount, frontTiers, Math.min(0.95, sFrac + gap / 2), 1);
        }
        if (backTotal > 0) {
          const tFrac = tCount / backTotal;
          const gap = tCount > 0 && bCount > 0 ? 0.025 : 0;
          placeVoiceAcrossTiers('tenor', tCount, backTiers, 0, Math.max(0.05, tFrac - gap / 2));
          placeVoiceAcrossTiers('bass', bCount, backTiers, Math.min(0.95, tFrac + gap / 2), 1);
        }
      } else if (formation === 'wedges' || formation === 'balanced') {
        // Full-depth wedges across all tiers
        // 'wedges': S - A - T - B; 'balanced': S - T - B - A (men centered)
        const order = formation === 'balanced'
          ? ['soprano', 'tenor', 'bass', 'alto']
          : ['soprano', 'alto', 'tenor', 'bass'];
        const active = order.filter((id) => (counts[id] || 0) > 0);
        const gap = 0.02;
        const totalGaps = Math.max(0, active.length - 1) * gap;
        const usable = 1 - totalGaps;
        let cursor = 0;

        active.forEach((id) => {
          const frac = ((counts[id] || 0) / totalChoir) * usable;
          placeVoiceAcrossTiers(id, counts[id], allTierIndices, cursor, cursor + frac);
          cursor += frac + gap;
        });
      } else if (formation === 'antiphonal') {
        // Double Choir: Choir I (left 0..0.46) and Choir II (right 0.54..1.0)
        const frontCount = Math.max(1, Math.floor(tiers / 2));
        const frontTiers = allTierIndices.slice(0, frontCount);
        const backTiers = allTierIndices.slice(frontCount);

        const s1 = Math.ceil(sCount / 2), s2 = sCount - s1;
        const a1 = Math.ceil(aCount / 2), a2 = aCount - a1;
        const t1 = Math.ceil(tCount / 2), t2 = tCount - t1;
        const b1 = Math.ceil(bCount / 2), b2 = bCount - b1;

        // Choir I (Left)
        placeVoiceAcrossTiers('soprano', s1, frontTiers, 0.0, 0.22, 1);
        placeVoiceAcrossTiers('alto', a1, frontTiers, 0.24, 0.46, 1);
        placeVoiceAcrossTiers('tenor', t1, backTiers, 0.0, 0.22, 1);
        placeVoiceAcrossTiers('bass', b1, backTiers, 0.24, 0.46, 1);

        // Choir II (Right)
        placeVoiceAcrossTiers('soprano', s2, frontTiers, 0.54, 0.76, s1 + 1);
        placeVoiceAcrossTiers('alto', a2, frontTiers, 0.78, 1.0, a1 + 1);
        placeVoiceAcrossTiers('tenor', t2, backTiers, 0.54, 0.76, t1 + 1);
        placeVoiceAcrossTiers('bass', b2, backTiers, 0.78, 1.0, b1 + 1);
      }

      // Compute centroid labels for each active voice section
      ['soprano', 'alto', 'tenor', 'bass'].forEach((id) => {
        const group = seats.filter((s) => s.sectionId === id);
        if (group.length === 0) return;
        const avgX = group.reduce((sum, s) => sum + s.x, 0) / group.length;
        const minY = Math.min(...group.map((s) => s.y));
        sectionLabels.push({
          id: `label-${id}`,
          text: `${SECTION_MAP[id].name} (${group.length})`,
          x: avgX,
          y: minY - seatRadius - 10,
          color: SECTION_MAP[id].color,
        });
      });
    }

    // Vocal Soloists (placed near the conductor podium)
    const soloCount = counts.soloists || 0;
    if (soloCount > 0) {
      const soloY = isCombined ? cy - 55 : cy - 95;
      const spacing = 42;
      if (soloCount <= 4) {
        // Place to the left of conductor (classic concert soloist placement)
        const startX = cx - 95 - (soloCount - 1) * spacing;
        for (let i = 0; i < soloCount; i++) {
          const sec = SECTION_MAP.soloists;
          seats.push({
            id: `soloists-${i + 1}`,
            sectionId: 'soloists',
            family: 'voices',
            code: sec.code,
            name: sec.name,
            color: sec.color,
            number: i + 1,
            x: startX + i * spacing,
            y: soloY,
            angle: 0,
            radius: 15,
            row: 0,
            groupLabel: 'Vocal Soloists',
            isPrincipal: true,
          });
        }
      } else {
        // Split flanking podium
        const leftN = Math.ceil(soloCount / 2);
        const rightN = soloCount - leftN;
        const sec = SECTION_MAP.soloists;
        for (let i = 0; i < leftN; i++) {
          seats.push({
            id: `soloists-${i + 1}`,
            sectionId: 'soloists',
            family: 'voices',
            code: sec.code,
            name: sec.name,
            color: sec.color,
            number: i + 1,
            x: cx - 95 - (leftN - 1 - i) * spacing,
            y: soloY,
            angle: 0,
            radius: 14,
            row: 0,
            groupLabel: 'Vocal Soloists',
            isPrincipal: true,
          });
        }
        for (let i = 0; i < rightN; i++) {
          seats.push({
            id: `soloists-${leftN + i + 1}`,
            sectionId: 'soloists',
            family: 'voices',
            code: sec.code,
            name: sec.name,
            color: sec.color,
            number: leftN + i + 1,
            x: cx + 95 + i * spacing,
            y: soloY,
            angle: 0,
            radius: 14,
            row: 0,
            groupLabel: 'Vocal Soloists',
            isPrincipal: true,
          });
        }
      }
    }

    // Optional Organ (Left) & Grand Piano (Right) in Choir-only mode
    if (!isCombined && state.includeOrgan) {
      props.push({
        type: 'organ',
        x: 195,
        y: 705,
        rotation: -14,
        label: 'Organ',
      });
      const org = SECTION_MAP.organ;
      seats.push({
        id: 'organ-1',
        sectionId: 'organ',
        family: 'percussion',
        code: org.code,
        name: 'Organist',
        color: org.color,
        number: 1,
        x: 162,
        y: 750,
        angle: 0,
        radius: 15,
        row: 0,
        groupLabel: 'Organ (Left)',
        isPrincipal: true,
      });
    }

    if (!isCombined && state.includePiano) {
      props.push({
        type: 'piano',
        x: 1205,
        y: 705,
        rotation: 18,
        mirror: true,
        label: 'Grand Piano',
      });
      const pn = SECTION_MAP.piano;
      seats.push({
        id: 'piano-1',
        sectionId: 'piano',
        family: 'percussion',
        code: pn.code,
        name: 'Pianist',
        color: pn.color,
        number: 1,
        x: 1242,
        y: 750,
        angle: 0,
        radius: 15,
        row: 0,
        groupLabel: 'Piano (Right)',
        isPrincipal: true,
      });
    }

    return { seats, risers, sectionLabels, props };
  }

  /**
   * Compute Orchestra Arcs & Instrument Seats (used in 'orchestra' and 'combined' modes).
   */
  function layoutOrchestra(state, opts) {
    const { cx, cy, isCombined } = opts;
    const counts = state.counts;
    const seating = state.orchestraSeating || 'american';

    const scale = isCombined ? 0.76 : 1.0;
    const seatRadius = isCombined ? 11.5 : 14;
    const minSpacing = isCombined ? 25 : 32;

    const seats = [];
    const arcs = [];
    const sectionLabels = [];
    const props = [];

    // Reference acoustic/seating guide arcs
    const guideRadii = [115, 290, 395, 485].map((r) => r * scale);
    guideRadii.forEach((r, idx) => {
      arcs.push({
        r,
        cx,
        cy,
        angleStart: -86,
        angleEnd: 86,
        label: idx === 1 ? 'Strings' : idx === 2 ? 'Woodwinds' : idx === 3 ? 'Brass & Perc.' : '',
      });
    });

    // Helper to add a section and record its label
    const addSection = (sectionId, config) => {
      const count = counts[sectionId] || 0;
      if (count <= 0) return;
      const placed = placePolarWedge({
        sectionId,
        count,
        cx,
        cy,
        seatRadius,
        minArcSpacing: config.minSpacing || minSpacing,
        ...config,
      });
      seats.push(...placed);

      if (placed.length > 0) {
        const avgX = placed.reduce((sum, s) => sum + s.x, 0) / placed.length;
        const avgY = placed.reduce((sum, s) => sum + s.y, 0) / placed.length;
        sectionLabels.push({
          id: `label-${sectionId}`,
          text: `${SECTION_MAP[sectionId].code} (${placed.length})`,
          fullText: `${SECTION_MAP[sectionId].name} (${placed.length})`,
          x: avgX,
          y: avgY - seatRadius - 14,
          color: SECTION_MAP[sectionId].color,
        });
      }
    };

    // 1. STRINGS
    const strRStart = 120 * scale;
    const strRStep = 44 * scale;

    if (seating === 'american') {
      addSection('violin1', { rStart: strRStart, rStep: strRStep, maxRows: 4, angleStart: -85, angleEnd: -46 });
      addSection('violin2', { rStart: strRStart, rStep: strRStep, maxRows: 4, angleStart: -41, angleEnd: -6 });
      addSection('viola', { rStart: strRStart, rStep: strRStep, maxRows: 4, angleStart: 6, angleEnd: 41 });
      addSection('cello', { rStart: strRStart, rStep: strRStep, maxRows: 4, angleStart: 46, angleEnd: 85 });
      addSection('doubleBass', {
        rStart: 300 * scale,
        rStep: 42 * scale,
        maxRows: 2,
        angleStart: 56,
        angleEnd: 84,
        minSpacing: minSpacing * 1.15,
      });
    } else {
      // European / Antiphonal Seating: V1 left, V2 right, Cello inside-left, Viola inside-right, Bass far-left
      addSection('violin1', { rStart: strRStart, rStep: strRStep, maxRows: 4, angleStart: -85, angleEnd: -46 });
      addSection('cello', { rStart: strRStart, rStep: strRStep, maxRows: 4, angleStart: -41, angleEnd: -6 });
      addSection('viola', { rStart: strRStart, rStep: strRStep, maxRows: 4, angleStart: 6, angleEnd: 41 });
      addSection('violin2', { rStart: strRStart, rStep: strRStep, maxRows: 4, angleStart: 46, angleEnd: 85 });
      addSection('doubleBass', {
        rStart: 300 * scale,
        rStep: 42 * scale,
        maxRows: 2,
        angleStart: -84,
        angleEnd: -56,
        minSpacing: minSpacing * 1.15,
      });
    }

    // 2. WOODWINDS (Center behind strings, 2 rows)
    addSection('flute', { rStart: 328 * scale, rStep: 36 * scale, maxRows: 2, angleStart: -28, angleEnd: -3 });
    addSection('oboe', { rStart: 328 * scale, rStep: 36 * scale, maxRows: 2, angleStart: 3, angleEnd: 28 });
    addSection('clarinet', { rStart: 374 * scale, rStep: 36 * scale, maxRows: 2, angleStart: -30, angleEnd: -3 });
    addSection('bassoon', { rStart: 374 * scale, rStep: 36 * scale, maxRows: 2, angleStart: 3, angleEnd: 30 });

    // 3. BRASS (Behind / flanking woodwinds)
    addSection('horn', { rStart: 426 * scale, rStep: 36 * scale, maxRows: 2, angleStart: -52, angleEnd: -20 });
    addSection('trumpet', { rStart: 432 * scale, rStep: 36 * scale, maxRows: 2, angleStart: -14, angleEnd: 10 });
    addSection('trombone', { rStart: 432 * scale, rStep: 36 * scale, maxRows: 2, angleStart: 16, angleEnd: 42 });
    addSection('tuba', { rStart: 432 * scale, rStep: 36 * scale, maxRows: 1, angleStart: 46, angleEnd: 56 });

    // 4. HARP, ORGAN (LEFT), PIANO (RIGHT), TIMPANI & PERCUSSION
    const harpAngleStart = seating === 'european' ? 54 : -68;
    const harpAngleEnd = seating === 'european' ? 68 : -54;
    addSection('harp', { rStart: 365 * scale, rStep: 38 * scale, maxRows: 2, angleStart: harpAngleStart, angleEnd: harpAngleEnd });

    // Organ always on the LEFT side of the stage (optional)
    const organCount = counts.organ || 0;
    if (organCount > 0) {
      const orgAngle = -72;
      const orgPos = polarToXY(cx, cy, 455 * scale, orgAngle);
      props.push({
        type: 'organ',
        x: orgPos.x,
        y: orgPos.y,
        rotation: -18,
        label: 'Organ',
      });
      addSection('organ', {
        rStart: 488 * scale,
        rStep: 28 * scale,
        maxRows: 1,
        angleStart: orgAngle - 5,
        angleEnd: orgAngle + 5,
      });
    }

    // Piano always on the RIGHT side of the stage (optional)
    const pianoCount = counts.piano || 0;
    if (pianoCount > 0) {
      const pAngle = 72;
      const pPos = polarToXY(cx, cy, 455 * scale, pAngle);
      props.push({
        type: 'piano',
        x: pPos.x,
        y: pPos.y,
        rotation: 20,
        mirror: true,
        label: 'Piano',
      });
      addSection('piano', {
        rStart: 488 * scale,
        rStep: 28 * scale,
        maxRows: 1,
        angleStart: pAngle - 5,
        angleEnd: pAngle + 5,
      });
    }

    const percR = (isCombined ? 500 : 515) * scale;
    addSection('timpani', { rStart: percR, rStep: 36 * scale, maxRows: 1, angleStart: -22, angleEnd: -2 });
    addSection('percussion', { rStart: percR, rStep: 36 * scale, maxRows: 2, angleStart: 8, angleEnd: 46 });

    return {
      seats,
      arcs,
      sectionLabels,
      props,
      outerRadius: percR + 30 * scale,
    };
  }

  /**
   * Main entry point: compute full stage layout for current app state.
   */
  function computeStageLayout(state) {
    const mode = state.mode || 'choir';
    const cx = STAGE_CONFIG.podiumX;
    const cy = mode === 'choir' ? 790 : mode === 'orchestra' ? 820 : 850;

    let seats = [];
    let risers = [];
    let arcs = [];
    let sectionLabels = [];
    let props = [];

    if (mode === 'choir') {
      const choir = layoutChoir(state, {
        cx,
        cy,
        isCombined: false,
        baseRadius: 215,
        maxOuterRadius: 650,
      });
      seats = choir.seats;
      risers = choir.risers;
      sectionLabels = choir.sectionLabels;
      props = choir.props;
    } else if (mode === 'orchestra') {
      const orch = layoutOrchestra(state, {
        cx,
        cy,
        isCombined: false,
      });
      seats = orch.seats;
      arcs = orch.arcs;
      sectionLabels = orch.sectionLabels;
      props = orch.props;
    } else {
      // Combined: Orchestra in front, Choir Risers upstage behind Orchestra
      const orch = layoutOrchestra(state, {
        cx,
        cy,
        isCombined: true,
      });
      const choirBaseR = orch.outerRadius + 42;
      const choir = layoutChoir(state, {
        cx,
        cy,
        isCombined: true,
        baseRadius: choirBaseR,
        maxOuterRadius: 765,
      });
      seats = [...orch.seats, ...choir.seats];
      risers = choir.risers;
      arcs = orch.arcs;
      sectionLabels = [...orch.sectionLabels, ...choir.sectionLabels];
      props = [...orch.props, ...choir.props];
    }

    // Apply user custom overrides (dragged positions & custom player names/labels)
    const overrides = state.seatOverrides || {};
    seats = seats.map((seat) => {
      const ov = overrides[seat.id];
      if (!ov) return seat;
      return {
        ...seat,
        x: typeof ov.x === 'number' ? ov.x : seat.x,
        y: typeof ov.y === 'number' ? ov.y : seat.y,
        customLabel: ov.customLabel || '',
        isPrincipal: typeof ov.isPrincipal === 'boolean' ? ov.isPrincipal : seat.isPrincipal,
      };
    });

    // Compute live summary metrics
    const choirCount = VOICE_SECTIONS.reduce((sum, s) => {
      if (mode === 'orchestra') return sum;
      return sum + (state.counts[s.id] || 0);
    }, 0);

    const orchestraCount = INSTRUMENT_SECTIONS.reduce((sum, s) => {
      if (mode === 'choir') return sum;
      return sum + (state.counts[s.id] || 0);
    }, 0);

    const standsEstimate = INSTRUMENT_SECTIONS.reduce((sum, s) => {
      if (mode === 'choir') return sum;
      const c = state.counts[s.id] || 0;
      return sum + Math.ceil(c * (s.standsPerPlayer ?? 1));
    }, 0) + (mode === 'choir' && state.includeAccompanist ? 0 : 0) + 1; // +1 for conductor

    const choirKeyboardCount =
      mode === 'choir' ? (state.includeOrgan ? 1 : 0) + (state.includePiano ? 1 : 0) : 0;

    return {
      mode,
      podium: { x: cx, y: cy },
      seats,
      risers,
      arcs,
      sectionLabels,
      props,
      stats: {
        choirCount,
        orchestraCount,
        totalPerformers: choirCount + orchestraCount + choirKeyboardCount,
        standsEstimate,
        riserTiers: mode === 'orchestra' ? 0 : state.choirTiers,
      },
    };
  }

  global.StageLayoutEngine = {
    computeStageLayout,
    polarToXY,
  };
})(window);

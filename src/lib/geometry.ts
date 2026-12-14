import { CorrectedPoint, LineIntersection, RawPoint, SurveyLine } from '../types';
import { azimuthToCardinal, formatChainage, formatDms, utmToLatLon, utmToMgrs } from './geodesy';

function runPcaPass(pts: RawPoint[], weights: number[]): { meanE: number; meanN: number; azDeg: number; ux: number; uy: number } {
  const N = pts.length;
  const sumW = weights.reduce((a, b) => a + b, 0) || 1;
  const meanE = pts.reduce((s, p, i) => s + p.utmE * weights[i], 0) / sumW;
  const meanN = pts.reduce((s, p, i) => s + p.utmN * weights[i], 0) / sumW;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  pts.forEach((p, i) => {
    const dx = p.utmE - meanE;
    const dy = p.utmN - meanN;
    const w = weights[i];
    sxx += w * dx * dx;
    syy += w * dy * dy;
    sxy += w * dx * dy;
  });

  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  let vx = Math.cos(theta);
  let vy = Math.sin(theta);

  if (N >= 2) {
    const endDx = pts[N - 1].utmE - pts[0].utmE;
    const endDy = pts[N - 1].utmN - pts[0].utmN;
    if (vx * endDx + vy * endDy < 0) {
      vx = -vx;
      vy = -vy;
    }
  }
  const azDeg = ((Math.atan2(vx, vy) * 180) / Math.PI + 360) % 360;
  const ux = Math.sin((azDeg * Math.PI) / 180);
  const uy = Math.cos((azDeg * Math.PI) / 180);
  return { meanE, meanN, azDeg, ux, uy };
}

function computeWeightedPCA(pts: RawPoint[], weightBySat: boolean): { meanE: number; meanN: number; azDeg: number } {
  const baseWeights = pts.map((p) => {
    if (!weightBySat) return 1.0;
    const acc = Math.max(1.5, p.accuracy || 6);
    const hdop = Math.max(0.6, p.hdop || 1.2);
    const satBoost = p.satellitesUsed ? Math.max(0.4, Math.min(2.0, p.satellitesUsed / 10)) : 1.0;
    return satBoost / (acc * acc * hdop);
  });

  const pass1 = runPcaPass(pts, baseWeights);
  if (pts.length < 4) {
    return { meanE: pass1.meanE, meanN: pass1.meanN, azDeg: pass1.azDeg };
  }

  // Pass 2: Robust Huber reweighting downweights mid-range GPS lateral outliers so they don't rotate the line
  const huberDelta = 3.0; // meters
  const robustWeights = pts.map((p, i) => {
    const dx = p.utmE - pass1.meanE;
    const dy = p.utmN - pass1.meanN;
    const perpResidual = Math.abs(dx * pass1.uy - dy * pass1.ux);
    const hFactor = perpResidual <= huberDelta ? 1.0 : huberDelta / perpResidual;
    return baseWeights[i] * hFactor;
  });

  const pass2 = runPcaPass(pts, robustWeights);
  return { meanE: pass2.meanE, meanN: pass2.meanN, azDeg: pass2.azDeg };
}

export function assessLineOrientationReliability(line: SurveyLine): {
  level: 'alta' | 'media' | 'revisar_brujula';
  avgAccuracy: number;
  ratio: number;
  message: string;
} {
  if (line.rawPoints.length === 0) {
    return { level: 'alta', avgAccuracy: 0, ratio: 0, message: '' };
  }
  const avgAccuracy =
    Math.round((line.rawPoints.reduce((s, p) => s + (p.accuracy || 6), 0) / line.rawPoints.length) * 10) / 10;
  const totalLen = Math.max(1, (Math.max(2, line.correctedPoints.length) - 1) * (line.spacing || 2));
  const ratio = avgAccuracy / totalLen;

  if (line.correctionMode === 'anchor_azimuth') {
    return {
      level: 'alta',
      avgAccuracy,
      ratio,
      message: 'Orientación fija por Azimut de Brújula (protegida contra dispersión GPS de celular gama media).',
    };
  }
  if (avgAccuracy >= 7.5 || ratio >= 0.16) {
    return {
      level: 'revisar_brujula',
      avgAccuracy,
      ratio,
      message: `Dispersión GPS alta (±${avgAccuracy} m) respecto a la longitud del tendido (${totalLen} m). En equipos de gama media esto puede girar la orientación; se recomienda fijar el rumbo con Brújula (Ancla + Azimut).`,
    };
  }
  if (avgAccuracy >= 4.5 || ratio >= 0.08) {
    return {
      level: 'media',
      avgAccuracy,
      ratio,
      message: `Precisión GPS moderada (±${avgAccuracy} m). Verifica en el mapa que el rumbo coincida con tu brújula de campo.`,
    };
  }
  return {
    level: 'alta',
    avgAccuracy,
    ratio,
    message: `Buena geometría GNSS (±${avgAccuracy} m) para el ajuste del tendido.`,
  };
}

function applyElevationCorrection(zs: number[], line: SurveyLine): number[] {
  const N = zs.length;
  if (N === 0) return [];
  const mode = line.elevationMode || (line.smoothElevation ? 'linear' : 'raw');
  const offset = Number.isFinite(line.elevationOffset) ? Number(line.elevationOffset) : 0;

  let base: number[];
  if (mode === 'raw' || N < 2) {
    base = [...zs];
  } else if (mode === 'flat') {
    const avg = zs.reduce((a, b) => a + b, 0) / N;
    base = zs.map(() => avg);
  } else if (mode === 'moving_avg') {
    base = zs.map((z, i) => {
      if (i === 0) return (z * 2 + zs[1]) / 3;
      if (i === N - 1) return (zs[N - 2] + z * 2) / 3;
      return (zs[i - 1] + z + zs[i + 1]) / 3;
    });
  } else {
    // 'linear' least-squares trend
    if (N < 3) {
      base = [...zs];
    } else {
      let sumI = 0;
      let sumZ = 0;
      let sumIZ = 0;
      let sumII = 0;
      for (let i = 0; i < N; i++) {
        sumI += i;
        sumZ += zs[i];
        sumIZ += i * zs[i];
        sumII += i * i;
      }
      const denom = N * sumII - sumI * sumI;
      if (Math.abs(denom) < 1e-9) {
        base = [...zs];
      } else {
        const slope = (N * sumIZ - sumI * sumZ) / denom;
        const intercept = (sumZ - slope * sumI) / N;
        base = zs.map((_, i) => intercept + slope * i);
      }
    }
  }
  return base.map((z) => z + offset);
}

function buildElementId(line: SurveyLine, i: number, total: number): string {
  if (line.kind === 'gpr') {
    if (i === 0) return 'Inicio GPR';
    if (i === total - 1) return 'Fin GPR';
    return `Mark-${i}`;
  }
  return `${line.prefix}-${i + 1}`;
}

function buildAttributionId(line: SurveyLine, i: number, total: number): string {
  // Official P&RG TEMFN convention (AIDU ADMT 500AX-16D):
  // - Arreglo de electrodos: P-n is located physically on E-(n+1) (ends carry "—")
  // - Sensor magnético (sin clavar electrodos): P-n is located directly on E-n (1:1)
  if (line.kind === 'temfn') {
    if (line.temfnMode === 'sensor') {
      return `P-${i + 1}`;
    }
    if (i > 0 && i < total - 1) {
      return `P-${i}`;
    }
  }
  return '—';
}

export function recomputeLineCorrection(line: SurveyLine): SurveyLine {
  const raw = [...line.rawPoints].sort((a, b) => a.index - b.index);
  if (raw.length === 0) {
    return { ...line, correctedPoints: [], rmsError: 0, maxError: 0, appliedAzimuthLabel: '—', orientationCardinal: '—' };
  }

  const orderedRaw = line.invertDirection ? [...raw].reverse() : raw;
  const utmZone = orderedRaw[0].utmZone;
  const spacing = Math.max(0.1, line.spacing || 2.0);
  const count =
    line.captureMode === 'endpoints' || line.captureMode === 'anchor_azimuth'
      ? Math.max(2, line.plannedCount || raw.length)
      : orderedRaw.length;

  let coords: { E: number; N: number; z: number; isBreak: boolean; rawMatch?: RawPoint }[] = [];
  let appliedAzLabel = '';
  let mainAz = line.manualAzimuth || 0;

  // Case 1: GPR continuous profile (keep vertices, optionally calibrate cumulative length to odometer)
  if (line.kind === 'gpr' && line.correctionMode === 'gpr_track') {
    const zs = applyElevationCorrection(orderedRaw.map((p) => p.elevation), line);
    coords = orderedRaw.map((p, i) => ({
      E: p.utmE,
      N: p.utmN,
      z: zs[i],
      isBreak: p.isBreakVertex,
      rawMatch: p,
    }));
    if (orderedRaw.length >= 2) {
      const dx = orderedRaw[orderedRaw.length - 1].utmE - orderedRaw[0].utmE;
      const dy = orderedRaw[orderedRaw.length - 1].utmN - orderedRaw[0].utmN;
      mainAz = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
      appliedAzLabel = `${mainAz.toFixed(1)}° (GPR)`;
    } else {
      appliedAzLabel = '—';
    }
  }
  // Case 2: Piecewise bent line (respects deviation angle vertices for borehole drilling fidelity)
  else if (
    line.correctionMode === 'piecewise_bent' &&
    orderedRaw.some((p, idx) => p.isBreakVertex && idx > 0 && idx < orderedRaw.length - 1)
  ) {
    const breakIndices: number[] = [0];
    orderedRaw.forEach((p, idx) => {
      if (p.isBreakVertex && idx > 0 && idx < orderedRaw.length - 1) breakIndices.push(idx);
    });
    breakIndices.push(orderedRaw.length - 1);

    const zs = applyElevationCorrection(orderedRaw.map((p) => p.elevation), line);
    const segAzs: number[] = [];
    let curE = orderedRaw[0].utmE;
    let curN = orderedRaw[0].utmN;

    for (let s = 0; s < breakIndices.length - 1; s++) {
      const iStart = breakIndices[s];
      const iEnd = breakIndices[s + 1];
      const segPts = orderedRaw.slice(iStart, iEnd + 1);
      const { azDeg } = computeWeightedPCA(segPts, line.weightBySatellites);
      segAzs.push(azDeg);
      const ux = Math.sin((azDeg * Math.PI) / 180);
      const uy = Math.cos((azDeg * Math.PI) / 180);

      for (let i = iStart; i <= iEnd; i++) {
        if (s > 0 && i === iStart) continue;
        if (i > iStart) {
          curE += spacing * ux;
          curN += spacing * uy;
        }
        coords.push({
          E: curE,
          N: curN,
          z: zs[i],
          isBreak: orderedRaw[i].isBreakVertex,
          rawMatch: orderedRaw[i],
        });
      }
    }
    mainAz = segAzs[0] || 0;
    appliedAzLabel = segAzs.map((a) => `${a.toFixed(1)}°`).join(' → ');
  }
  // Case 3: Auto-generate from 2 endpoints OR 1 anchor + azimuth (ideal for short lines <= 50 m)
  else if (
    line.captureMode === 'endpoints' ||
    line.captureMode === 'anchor_azimuth' ||
    line.correctionMode === 'auto_short' ||
    line.correctionMode === 'anchor_azimuth' ||
    orderedRaw.length === 1
  ) {
    let az = line.manualAzimuth;
    if (orderedRaw.length >= 2 && line.correctionMode !== 'anchor_azimuth') {
      const dx = orderedRaw[orderedRaw.length - 1].utmE - orderedRaw[0].utmE;
      const dy = orderedRaw[orderedRaw.length - 1].utmN - orderedRaw[0].utmN;
      if (Math.hypot(dx, dy) > 0.5 && (line.captureMode === 'endpoints' || !line.manualAzimuth)) {
        az = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
      }
    }
    if (line.invertDirection && line.correctionMode === 'anchor_azimuth') {
      az = (az + 180) % 360;
    }
    mainAz = ((az % 360) + 360) % 360;
    const ux = Math.sin((mainAz * Math.PI) / 180);
    const uy = Math.cos((mainAz * Math.PI) / 180);

    const anchor = orderedRaw[0];
    let originE = anchor.utmE;
    let originN = anchor.utmN;
    if (line.correctionMode === 'anchor_azimuth' && orderedRaw.length >= 2 && orderedRaw.length === count) {
      const { meanE, meanN } = computeWeightedPCA(orderedRaw, line.weightBySatellites);
      const totalLen = (count - 1) * spacing;
      originE = meanE - (totalLen / 2) * ux;
      originN = meanN - (totalLen / 2) * uy;
    }

    const zStart = anchor.elevation;
    const zEnd = orderedRaw.length >= 2 ? orderedRaw[orderedRaw.length - 1].elevation : zStart;
    const interpolated =
      orderedRaw.length === count
        ? orderedRaw.map((p) => p.elevation)
        : Array.from({ length: count }, (_, i) => zStart + ((zEnd - zStart) * i) / Math.max(1, count - 1));
    const rawZs = applyElevationCorrection(interpolated, line);

    for (let i = 0; i < count; i++) {
      coords.push({
        E: originE + i * spacing * ux,
        N: originN + i * spacing * uy,
        z: rawZs[i],
        isBreak: false,
        rawMatch: orderedRaw.length === count ? orderedRaw[i] : i === 0 ? orderedRaw[0] : i === count - 1 && orderedRaw.length >= 2 ? orderedRaw[orderedRaw.length - 1] : undefined,
      });
    }
    appliedAzLabel = `${mainAz.toFixed(1)}°`;
  }
  // Case 4: Weighted PCA orthogonal regression (medium/long lines)
  else {
    const { meanE, meanN, azDeg } = computeWeightedPCA(orderedRaw, line.weightBySatellites);
    mainAz = azDeg;
    const ux = Math.sin((mainAz * Math.PI) / 180);
    const uy = Math.cos((mainAz * Math.PI) / 180);
    const totalLen = (orderedRaw.length - 1) * spacing;
    const originE = meanE - (totalLen / 2) * ux;
    const originN = meanN - (totalLen / 2) * uy;
    const zs = applyElevationCorrection(orderedRaw.map((p) => p.elevation), line);

    for (let i = 0; i < orderedRaw.length; i++) {
      coords.push({
        E: originE + i * spacing * ux,
        N: originN + i * spacing * uy,
        z: zs[i],
        isBreak: orderedRaw[i].isBreakVertex,
        rawMatch: orderedRaw[i],
      });
    }
    appliedAzLabel = `${mainAz.toFixed(1)}°`;
  }

  // Convert back to WGS84, DMS, MGRS and compute residuals & cumulative distances
  let sumSq = 0;
  let residualCount = 0;
  let maxErr = 0;
  let cumDist = 0;

  // Optional GPR odometer scaling
  let gprScale = 1;
  if (line.kind === 'gpr' && line.odometerLength && line.odometerLength > 0 && coords.length >= 2) {
    let rawCum = 0;
    for (let i = 1; i < coords.length; i++) {
      rawCum += Math.hypot(coords[i].E - coords[i - 1].E, coords[i].N - coords[i - 1].N);
    }
    if (rawCum > 0.5) gprScale = line.odometerLength / rawCum;
  }

  const correctedPoints: CorrectedPoint[] = coords.map((c, i) => {
    const stepMeters =
      i === 0
        ? 0
        : line.kind === 'gpr'
          ? Math.hypot(c.E - coords[i - 1].E, c.N - coords[i - 1].N) * gprScale
          : spacing;
    cumDist += stepMeters;
    const { lat, lon } = utmToLatLon(c.E, c.N, utmZone);
    const elemId = buildElementId(line, i, coords.length);
    const attrId = buildAttributionId(line, i, coords.length);

    let dE = 0;
    let dN = 0;
    let dDist = 0;
    if (c.rawMatch) {
      dE = c.E - c.rawMatch.utmE;
      dN = c.N - c.rawMatch.utmN;
      dDist = Math.hypot(dE, dN);
      sumSq += dDist * dDist;
      residualCount++;
      if (dDist > maxErr) maxErr = dDist;
    }

    const emLoc = (line.emInterferenceLocation || '').trim().toUpperCase();
    const emMatches =
      line.emInterferenceType !== 'Ninguna' &&
      emLoc &&
      (emLoc.includes(elemId.toUpperCase()) || (attrId !== '—' && emLoc.includes(attrId.toUpperCase())));

    return {
      index: i + 1,
      elementId: elemId,
      attributionId: attrId,
      originalLabel: c.rawMatch
        ? line.invertDirection
          ? `Invertido (${c.rawMatch.label})`
          : c.rawMatch.label
        : 'Calculado por apertura',
      chainage: formatChainage(cumDist),
      stepMeters: Math.round(stepMeters * 100) / 100,
      cumMeters: Math.round(cumDist * 100) / 100,
      timestamp: c.rawMatch?.timestamp || '—',
      lat,
      lon,
      dms: formatDms(lat, lon),
      utmE: Math.round(c.E * 1000) / 1000,
      utmN: Math.round(c.N * 1000) / 1000,
      utmZone,
      mgrs: utmToMgrs(c.E, c.N, utmZone),
      elevation: Math.round(c.z * 100) / 100,
      diffElevation: i === 0 ? 0 : Math.round((c.z - coords[i - 1].z) * 100) / 100,
      dE: Math.round(dE * 100) / 100,
      dN: Math.round(dN * 100) / 100,
      dDist: Math.round(dDist * 100) / 100,
      isBreakVertex: c.isBreak,
      note: c.rawMatch?.note || '',
      emTag: emMatches ? `${line.emInterferenceType} (${elemId}${attrId !== '—' ? '/' + attrId : ''})` : '',
    };
  });

  const rmsError = residualCount > 0 ? Math.round(Math.sqrt(sumSq / residualCount) * 100) / 100 : 0;
  return {
    ...line,
    correctedPoints,
    rmsError,
    maxError: Math.round(maxErr * 100) / 100,
    appliedAzimuthLabel: appliedAzLabel,
    orientationCardinal: azimuthToCardinal(mainAz),
  };
}

export function detectLineIntersections(lines: SurveyLine[]): LineIntersection[] {
  const results: LineIntersection[] = [];
  for (let a = 0; a < lines.length; a++) {
    const ptsA = lines[a].correctedPoints;
    if (ptsA.length < 2) continue;
    for (let b = a + 1; b < lines.length; b++) {
      const ptsB = lines[b].correctedPoints;
      if (ptsB.length < 2) continue;
      if (ptsA[0].utmZone !== ptsB[0].utmZone) continue;

      let found = false;
      for (let i = 0; i < ptsA.length - 1 && !found; i++) {
        const p1 = ptsA[i];
        const p2 = ptsA[i + 1];
        for (let j = 0; j < ptsB.length - 1 && !found; j++) {
          const p3 = ptsB[j];
          const p4 = ptsB[j + 1];
          const denom = (p1.utmE - p2.utmE) * (p3.utmN - p4.utmN) - (p1.utmN - p2.utmN) * (p3.utmE - p4.utmE);
          if (Math.abs(denom) < 1e-6) continue;
          const t = ((p1.utmE - p3.utmE) * (p3.utmN - p4.utmN) - (p1.utmN - p3.utmN) * (p3.utmE - p4.utmE)) / denom;
          const u = -((p1.utmE - p2.utmE) * (p1.utmN - p3.utmN) - (p1.utmN - p2.utmN) * (p1.utmE - p3.utmE)) / denom;
          if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
            const ix = p1.utmE + t * (p2.utmE - p1.utmE);
            const iy = p1.utmN + t * (p2.utmN - p1.utmN);
            const { lat, lon } = utmToLatLon(ix, iy, p1.utmZone);
            results.push({
              id: `cruce-${lines[a].id}-${lines[b].id}`,
              lineA: lines[a].name,
              lineB: lines[b].name,
              utmE: Math.round(ix * 100) / 100,
              utmN: Math.round(iy * 100) / 100,
              utmZone: p1.utmZone,
              lat,
              lon,
              betweenA: `${lines[a].name} entre ${p1.elementId} y ${p2.elementId}`,
              betweenB: `${lines[b].name} entre ${p3.elementId} y ${p4.elementId}`,
            });
            found = true;
          }
        }
      }
    }
  }
  return results;
}

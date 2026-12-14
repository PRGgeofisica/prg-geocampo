import React, { useState } from 'react';
import { Sliders, ArrowLeftRight, Compass, CheckCircle2, Mountain, AlertTriangle, ArrowRight } from 'lucide-react';
import { CorrectionMode, ElevationMode, GeoProject, GPR_PERMITTIVITY_PRESETS, SurveyLine, TemfnMode } from '../types';
import { assessLineOrientationReliability, recomputeLineCorrection } from '../lib/geometry';
import { readCompassHeading } from '../lib/gnss';
import { NumericInput } from './NumericInput';

interface Props {
  project: GeoProject;
  activeLineId: string | null;
  onSelectLine: (id: string) => void;
  onUpdateProject: (p: GeoProject) => void;
  onGoToExport?: () => void;
  onGoToCapture?: () => void;
}

const MODE_OPTIONS: { id: CorrectionMode; label: string; hint: string }[] = [
  { id: 'pca_weighted', label: 'Regresión PCA robusta (ponderada)', hint: 'Ajuste recto óptimo ponderando por satélites/HDOP y filtrando saltos GPS.' },
  { id: 'anchor_azimuth', label: 'Ancla + Azimut de Brújula (Rec. gama media)', hint: 'Fija la orientación real con brújula y centra el tendido en tus puntos más precisos.' },
  { id: 'auto_short', label: '2 extremos (Auto corto ≤ 50 m)', hint: 'Genera todos los puntos equidistantes entre el inicio y fin.' },
  { id: 'piecewise_bent', label: 'Por tramos (quiebres)', hint: 'Conserva los ángulos de desviación en los vértices marcados como quiebre.' },
  { id: 'gpr_track', label: 'Perfil continuo GPR', hint: 'Conserva trayectoria real y calibra distancia acumulada al odómetro.' },
];

const ElevationProfileCard: React.FC<{ line: SurveyLine }> = ({ line }) => {
  const pts = line.correctedPoints;
  if (pts.length < 2) return null;

  const rawByLabel = new Map<string, number>();
  line.rawPoints.forEach((rp) => rawByLabel.set(rp.label, rp.elevation));

  const corrZs = pts.map((p) => p.elevation);
  const rawZs = pts
    .map((p) => {
      const clean = p.originalLabel.replace(/^Invertido \((.*)\)$/, '$1');
      const v = rawByLabel.get(clean);
      return v !== undefined ? { dist: p.cumMeters, z: v } : null;
    })
    .filter((x): x is { dist: number; z: number } => x !== null);

  const allZs = [...corrZs, ...rawZs.map((r) => r.z)];
  const minZ = Math.min(...allZs);
  const maxZ = Math.max(...allZs);
  const spanZ = Math.max(2, maxZ - minZ);
  const padMin = minZ - spanZ * 0.15;
  const padMax = maxZ + spanZ * 0.15;
  const totalDist = Math.max(1, pts[pts.length - 1].cumMeters);

  const netDz = pts[pts.length - 1].elevation - pts[0].elevation;
  const maxRelief = Math.max(...corrZs) - Math.min(...corrZs);
  const slopePct = (Math.abs(netDz) / totalDist) * 100;
  const slopeDeg = (Math.atan2(Math.abs(netDz), totalDist) * 180) / Math.PI;

  const W = 340;
  const H = 118;
  const padL = 38;
  const padR = 10;
  const padT = 12;
  const padB = 20;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xOf = (d: number) => padL + (d / totalDist) * plotW;
  const yOf = (z: number) => padT + (1 - (z - padMin) / (padMax - padMin)) * plotH;

  const polyPts = pts.map((p) => `${xOf(p.cumMeters).toFixed(1)},${yOf(p.elevation).toFixed(1)}`).join(' ');
  const areaPts = `${xOf(0).toFixed(1)},${(padT + plotH).toFixed(1)} ${polyPts} ${xOf(totalDist).toFixed(1)},${(padT + plotH).toFixed(1)}`;

  return (
    <div className="bg-white rounded-2xl p-3.5 border border-[#C7A07C]/45 shadow-sm space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase text-[#575756] flex items-center gap-1.5">
          <Mountain className="w-4 h-4 text-[#914824]" /> Perfil de Relieve y Desnivel
        </h3>
        <span className="text-[11px] font-mono font-bold text-[#914824]">
          ΔZ {netDz >= 0 ? '+' : ''}
          {netDz.toFixed(1)} m · Pend. {slopePct.toFixed(1)}% ({slopeDeg.toFixed(1)}°)
        </span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto bg-[#F6F4EF] rounded-xl border border-[#C7A07C]/30">
        {[0, 0.5, 1].map((frac, idx) => {
          const y = padT + frac * plotH;
          const zVal = padMax - frac * (padMax - padMin);
          return (
            <g key={idx}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#C7A07C" strokeOpacity="0.45" strokeDasharray="2,3" />
              <text x={padL - 4} y={y + 3} textAnchor="end" fontSize="8" fill="#575756" fontFamily="monospace">
                {zVal.toFixed(0)}m
              </text>
            </g>
          );
        })}

        <polygon points={areaPts} fill="#C7A07C" fillOpacity="0.28" />
        <polyline points={polyPts} fill="none" stroke="#4D7F34" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />

        {rawZs.map((r, i) => (
          <circle key={i} cx={xOf(r.dist)} cy={yOf(r.z)} r="2.2" fill="#dc2626" opacity="0.75" />
        ))}

        <text x={padL} y={H - 5} fontSize="8" fill="#575756" fontFamily="monospace">
          {pts[0].elementId} (0+00)
        </text>
        <text x={W - padR} y={H - 5} textAnchor="end" fontSize="8" fill="#575756" fontFamily="monospace">
          {pts[pts.length - 1].elementId} ({pts[pts.length - 1].chainage})
        </text>
      </svg>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#575756]">
        <span>
          Cota mín/máx: <b className="text-[#2B2D2A]">{Math.min(...corrZs).toFixed(1)} – {Math.max(...corrZs).toFixed(1)} m</b> (Desnivel máx: <b>{maxRelief.toFixed(1)} m</b>)
        </span>
        <span className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-0.5 bg-[#4D7F34] inline-block" /> Perfil</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-600 inline-block" /> Z bruta</span>
        </span>
      </div>
    </div>
  );
};

export const GeometryPanel: React.FC<Props> = ({
  project,
  activeLineId,
  onSelectLine,
  onUpdateProject,
  onGoToExport,
  onGoToCapture,
}) => {
  const line = project.lines.find((l) => l.id === activeLineId) || project.lines[0] || null;
  const [calIdx, setCalIdx] = useState<number>(0);
  const [calTargetZ, setCalTargetZ] = useState<number | undefined>(undefined);
  const [compassBusy, setCompassBusy] = useState(false);
  const [compassMsg, setCompassMsg] = useState('');

  if (!line) {
    return (
      <div className="p-6 pb-24 text-center space-y-3 max-w-md mx-auto">
        <p className="text-sm text-[#575756]">
          Aún no hay tendidos registrados para ajustar. Regresa al <b>Paso 2 (Captura)</b> para crear tu primer tendido o SEV.
        </p>
        {onGoToCapture && (
          <button
            type="button"
            onClick={onGoToCapture}
            className="px-4 py-2.5 rounded-xl bg-[#4D7F34] text-white font-bold text-xs shadow"
          >
            Ir a Paso 2: Captura en Campo
          </button>
        )}
      </div>
    );
  }

  const updateLine = (patch: Partial<SurveyLine>) => {
    const recomputed = recomputeLineCorrection({ ...line, ...patch, updatedAt: new Date().toISOString() });
    onUpdateProject({
      ...project,
      lines: project.lines.map((l) => (l.id === recomputed.id ? recomputed : l)),
    });
  };

  const currentElevMode: ElevationMode = line.elevationMode || (line.smoothElevation ? 'linear' : 'raw');
  const reliability = assessLineOrientationReliability(line);

  const handleMeasureCompass = async () => {
    setCompassBusy(true);
    setCompassMsg('Apunta el borde superior del teléfono a lo largo del tendido (1→N)...');
    try {
      const deg = await readCompassHeading();
      updateLine({ manualAzimuth: deg, correctionMode: 'anchor_azimuth' });
      setCompassMsg(`✓ Azimut fijado por brújula en ${deg.toFixed(1)}° (modo Ancla + Azimut activo).`);
    } catch (err) {
      setCompassMsg((err as Error).message);
    } finally {
      setCompassBusy(false);
    }
  };

  const handleCalibrateBenchmark = () => {
    if (calTargetZ === undefined || !Number.isFinite(calTargetZ) || line.correctedPoints.length === 0) return;
    const safeIdx = Math.min(Math.max(0, calIdx), line.correctedPoints.length - 1);
    const currentZ = line.correctedPoints[safeIdx].elevation;
    const currentOff = line.elevationOffset || 0;
    const baseWithoutOffset = currentZ - currentOff;
    const newOffset = Math.round((calTargetZ - baseWithoutOffset) * 100) / 100;
    const elemName = line.correctedPoints[safeIdx].elementId;
    updateLine({
      elevationOffset: newOffset,
      elevationRefNote: `Calibrado a ${calTargetZ.toFixed(2)} m en ${elemName}`,
    });
    setCalTargetZ(undefined);
  };

  return (
    <div className="p-3.5 pb-24 space-y-3.5 max-w-2xl mx-auto">
      {/* Line Selector */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {project.lines.map((l) => (
          <button
            key={l.id}
            type="button"
            onClick={() => onSelectLine(l.id)}
            className={`shrink-0 px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 ${
              l.id === line.id ? 'bg-[#4D7F34] text-white border-[#4D7F34]' : 'bg-white text-[#2B2D2A] border-[#C7A07C]/50'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: l.color }} />
            {l.name}
          </button>
        ))}
      </div>

      {/* Orientation Reliability Alert (Protects mid-range phones from rotated lines) */}
      {line.rawPoints.length > 0 && reliability.level === 'revisar_brujula' && (
        <div className="bg-amber-50 border border-amber-400 rounded-2xl p-3 text-xs text-amber-950 space-y-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="leading-snug">{reliability.message}</div>
          </div>
          <button
            type="button"
            disabled={compassBusy}
            onClick={handleMeasureCompass}
            className="w-full py-2 px-3 rounded-xl bg-[#914824] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs"
          >
            <Compass className="w-4 h-4" />
            {compassBusy ? 'Leyendo brújula...' : 'Fijar orientación real con Brújula del teléfono'}
          </button>
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/45 text-center">
          <div className="text-[10px] font-bold uppercase text-[#575756]">Azimut aplicado</div>
          <div className="text-sm font-extrabold text-[#4D7F34] mt-0.5">{line.appliedAzimuthLabel}</div>
          <div className="text-[10px] text-[#575756]">{line.orientationCardinal}</div>
        </div>
        <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/45 text-center">
          <div className="text-[10px] font-bold uppercase text-[#575756]">Error RMS vs Bruto</div>
          <div className="text-base font-extrabold text-[#914824] mt-0.5">{line.rmsError.toFixed(2)} m</div>
          <div className="text-[10px] text-[#575756]">Máx: {line.maxError.toFixed(2)} m</div>
        </div>
        <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/45 text-center">
          <div className="text-[10px] font-bold uppercase text-[#575756]">Longitud corregida</div>
          <div className="text-base font-extrabold text-[#2B2D2A] mt-0.5">
            {line.correctedPoints.length > 0 ? `${line.correctedPoints[line.correctedPoints.length - 1].cumMeters} m` : '0 m'}
          </div>
          <div className="text-[10px] text-[#575756]">{line.correctedPoints.length} elementos</div>
        </div>
      </div>

      {/* Topographic Relief & Slope Profile */}
      <ElevationProfileCard line={line} />

      {/* Correction Parameters (X/Y Planimetry + Method Specifics) */}
      <div className="bg-white rounded-2xl p-4 border border-[#C7A07C]/45 shadow-sm space-y-3">
        <h2 className="text-xs font-bold uppercase text-[#575756] flex items-center gap-1.5">
          <Sliders className="w-4 h-4 text-[#4D7F34]" /> Motor de Corrección Geométrica (Plano UTM)
        </h2>

        {/* TEMFN Modality Switcher (Electrodes vs Magnetic Sensor) */}
        {line.kind === 'temfn' && (
          <div className="bg-[#f7f1ea] rounded-xl p-2.5 border border-[#C7A07C]/50 space-y-1.5">
            <div className="text-[11px] font-bold text-[#914824]">Modalidad AIDU (Puntos de Atribución PA)</div>
            <div className="grid grid-cols-2 gap-1.5">
              {(['electrodes', 'sensor'] as TemfnMode[]).map((m) => {
                const active = (line.temfnMode || 'electrodes') === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => updateLine({ temfnMode: m })}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border ${
                      active ? 'bg-[#4D7F34] text-white border-[#4D7F34]' : 'bg-white text-[#575756] border-stone-300'
                    }`}
                  >
                    {m === 'electrodes' ? 'Arreglo electrodos (P-n=E-(n+1))' : 'Sensor magnético (P-n=E-n)'}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label className="text-[11px] font-bold text-[#575756] block mb-1">Método de corrección</label>
          <select
            value={line.correctionMode}
            onChange={(e) => updateLine({ correctionMode: e.target.value as CorrectionMode })}
            className="w-full rounded-xl border border-stone-300 bg-[#F6F4EF] px-3 py-2 text-sm font-bold"
          >
            {MODE_OPTIONS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-[#575756] mt-1">
            {MODE_OPTIONS.find((m) => m.id === line.correctionMode)?.hint}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {line.kind !== 'gpr' ? (
            <>
              <div>
                <label className="text-[11px] font-bold text-[#575756]">Apertura a (m)</label>
                <NumericInput
                  value={line.spacing}
                  min={0.1}
                  allowEmpty={false}
                  onChange={(v) => {
                    if (v !== undefined && v > 0) updateLine({ spacing: v });
                  }}
                  placeholder="2"
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono font-bold bg-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#575756]">Núm. elementos</label>
                <NumericInput
                  value={line.plannedCount}
                  min={2}
                  allowEmpty={false}
                  onChange={(v) => {
                    if (v !== undefined && v >= 2) updateLine({ plannedCount: Math.round(v) });
                  }}
                  placeholder="16"
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono font-bold bg-white"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="text-[11px] font-bold text-[#575756]">Odómetro GPR (m)</label>
                <NumericInput
                  value={line.odometerLength}
                  min={0}
                  allowEmpty={true}
                  onChange={(v) => updateLine({ odometerLength: v })}
                  placeholder="Opcional"
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono font-bold bg-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#575756]">Permitividad (εr)</label>
                <NumericInput
                  value={line.gprPermittivity}
                  min={1}
                  max={81}
                  allowEmpty={true}
                  onChange={(v) =>
                    updateLine({ gprPermittivity: v, gprMaterial: v !== undefined ? 'Personalizado' : undefined })
                  }
                  placeholder="5.5"
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono font-bold bg-white"
                />
              </div>
            </>
          )}

          <div className="col-span-2 sm:col-span-1">
            <label className="text-[11px] font-bold text-[#575756] flex items-center gap-1">
              <Compass className="w-3 h-3" /> Azimut manual (°)
            </label>
            <div className="flex gap-1.5">
              <NumericInput
                value={line.manualAzimuth}
                min={0}
                max={360}
                allowEmpty={true}
                onChange={(v) => updateLine({ manualAzimuth: v ?? 0 })}
                placeholder="0 – 360"
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono font-bold bg-white"
              />
              <button
                type="button"
                disabled={compassBusy}
                onClick={handleMeasureCompass}
                className="shrink-0 px-2.5 py-2 rounded-xl bg-[#914824] text-white text-xs font-bold flex items-center gap-1 active:scale-95"
                title="Medir rumbo con la brújula del teléfono"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Brújula</span>
              </button>
            </div>
          </div>
        </div>

        {compassMsg && (
          <div className="text-xs font-semibold text-[#914824] bg-[#f7f1ea] rounded-xl px-3 py-1.5">
            {compassMsg}
          </div>
        )}

        {/* GPR Material Quick Selector & Wave Velocity */}
        {line.kind === 'gpr' && (
          <div className="bg-[#f7f1ea] rounded-xl p-2.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#914824]">Material GPR: {line.gprMaterial || 'Concreto seco'}</span>
              <span className="font-mono font-extrabold text-[#4D7F34]">
                v = {(0.2998 / Math.sqrt(Math.max(1, line.gprPermittivity || 5.5))).toFixed(3)} m/ns
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {GPR_PERMITTIVITY_PRESETS.slice(0, 8).map((pr) => (
                <button
                  key={pr.material}
                  type="button"
                  onClick={() => updateLine({ gprPermittivity: pr.er, gprMaterial: pr.material })}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    line.gprMaterial === pr.material
                      ? 'bg-[#914824] text-white border-[#914824]'
                      : 'bg-white text-[#575756] border-stone-300'
                  }`}
                >
                  {pr.material} ({pr.er})
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => updateLine({ invertDirection: !line.invertDirection })}
            className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 ${
              line.invertDirection ? 'bg-[#914824] text-white border-[#914824]' : 'bg-[#F6F4EF] border-stone-300'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" /> Invertir sentido (1↔N)
          </button>

          <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F6F4EF] border border-stone-300 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={line.weightBySatellites}
              onChange={(e) => updateLine({ weightBySatellites: e.target.checked })}
              className="accent-[#4D7F34]"
            />
            Ponderar por satélites / HDOP
          </label>
        </div>
      </div>

      {/* Elevation Correction Card (Z Profile + Benchmark Calibration) */}
      <div className="bg-white rounded-2xl p-4 border border-[#C7A07C]/45 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase text-[#575756] flex items-center gap-1.5">
            <Mountain className="w-4 h-4 text-[#914824]" /> Corrección de Elevación (Z)
          </h2>
          {(line.elevationOffset || 0) !== 0 && (
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#914824]/12 text-[#914824]">
              ΔZ {(line.elevationOffset || 0) >= 0 ? '+' : ''}
              {(line.elevationOffset || 0).toFixed(2)} m
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {(
            [
              { id: 'raw', label: 'Bruta GPS' },
              { id: 'linear', label: 'Tendencia lineal' },
              { id: 'moving_avg', label: 'Suavizado local' },
              { id: 'flat', label: 'Terreno plano' },
            ] as { id: ElevationMode; label: string }[]
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => updateLine({ elevationMode: m.id, smoothElevation: m.id !== 'raw' })}
              className={`py-2 px-2 rounded-xl text-[11px] font-bold border ${
                currentElevMode === m.id
                  ? 'bg-[#4D7F34] text-white border-[#4D7F34]'
                  : 'bg-[#F6F4EF] text-[#575756] border-stone-300'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[11px] font-bold text-[#575756] block mb-0.5">Offset vertical ΔZ (m)</label>
            <NumericInput
              value={line.elevationOffset}
              allowEmpty={true}
              allowNegative={true}
              onChange={(v) => updateLine({ elevationOffset: v ?? 0, elevationRefNote: '' })}
              placeholder="0"
              className="w-full rounded-xl border border-stone-300 px-3 py-1.5 text-sm font-mono font-bold bg-white"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => updateLine({ elevationOffset: 0, elevationRefNote: '' })}
              className="w-full py-2 px-2 rounded-xl border border-stone-300 bg-[#F6F4EF] text-xs font-bold text-[#575756]"
            >
              Restablecer ΔZ = 0
            </button>
          </div>
        </div>

        {line.correctedPoints.length > 0 && (
          <div className="bg-[#f7f1ea] rounded-xl p-2.5 space-y-2 text-xs">
            <div className="font-bold text-[#914824]">Calibrar a Banco de Nivel / Cota topográfica real</div>
            <div className="grid grid-cols-3 gap-1.5">
              <select
                value={calIdx}
                onChange={(e) => setCalIdx(Number(e.target.value))}
                className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs font-bold"
              >
                {line.correctedPoints.map((cp, idx) => (
                  <option key={cp.index} value={idx}>
                    {cp.elementId} ({cp.elevation.toFixed(1)} m)
                  </option>
                ))}
              </select>
              <NumericInput
                value={calTargetZ}
                allowEmpty={true}
                allowNegative={true}
                onChange={setCalTargetZ}
                placeholder="Cota real (m)"
                className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs font-mono"
              />
              <button
                type="button"
                onClick={handleCalibrateBenchmark}
                className="rounded-lg bg-[#4D7F34] text-white font-bold text-xs px-2 py-1.5"
              >
                Calibrar Z
              </button>
            </div>
            {line.elevationRefNote && (
              <div className="text-[11px] font-semibold text-[#3b6327]">✓ {line.elevationRefNote}</div>
            )}
          </div>
        )}
      </div>

      {/* Corrected Table Preview */}
      <div className="bg-white rounded-2xl p-3.5 border border-[#C7A07C]/45 shadow-sm space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase text-[#575756] flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#4D7F34]" /> Tabla Corregida ({line.correctedPoints.length} registros)
          </h3>
          <span className="text-[11px] text-[#575756]">Datos brutos intactos en respaldo</span>
        </div>

        {line.correctedPoints.length === 0 ? (
          <p className="text-xs text-[#575756] py-3 text-center">Captura al menos un punto para calcular la corrección.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] font-mono border-collapse">
              <thead>
                <tr className="bg-[#f7f1ea] text-[#575756] text-left">
                  <th className="p-1.5">Elem</th>
                  {line.kind === 'temfn' && <th className="p-1.5">Atrib.</th>}
                  <th className="p-1.5">Dist</th>
                  <th className="p-1.5">UTM E</th>
                  <th className="p-1.5">UTM N</th>
                  <th className="p-1.5">Z(m)</th>
                  <th className="p-1.5">Δd(m)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {line.correctedPoints.map((cp) => (
                  <tr key={cp.index} className={cp.isBreakVertex ? 'bg-amber-50' : ''}>
                    <td className="p-1.5 font-bold text-[#2B2D2A]">{cp.elementId}</td>
                    {line.kind === 'temfn' && (
                      <td className="p-1.5 font-bold text-[#4D7F34]">{cp.attributionId}</td>
                    )}
                    <td className="p-1.5">{cp.chainage}</td>
                    <td className="p-1.5">{cp.utmE.toFixed(2)}</td>
                    <td className="p-1.5">{cp.utmN.toFixed(2)}</td>
                    <td className="p-1.5">{cp.elevation.toFixed(1)}</td>
                    <td className={`p-1.5 font-bold ${cp.dDist > 6 ? 'text-[#914824]' : 'text-[#4D7F34]'}`}>
                      {cp.dDist.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Guided Step 3 -> Step 4 CTA */}
      {onGoToExport && (
        <button
          type="button"
          onClick={onGoToExport}
          className="w-full py-3.5 rounded-2xl bg-[#4D7F34] text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 active:scale-[0.98]"
        >
          <span>Continuar a Paso 4: Exportar y Compartir</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

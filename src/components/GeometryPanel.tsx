import React from 'react';
import { Sliders, ArrowLeftRight, Compass, CheckCircle2 } from 'lucide-react';
import { CorrectionMode, GeoProject, SurveyLine } from '../types';
import { recomputeLineCorrection } from '../lib/geometry';

interface Props {
  project: GeoProject;
  activeLineId: string | null;
  onSelectLine: (id: string) => void;
  onUpdateProject: (p: GeoProject) => void;
}

const MODE_OPTIONS: { id: CorrectionMode; label: string; hint: string }[] = [
  { id: 'pca_weighted', label: 'Regresión PCA ponderada', hint: 'Ajuste recto óptimo ponderando por satélites y HDOP (tendidos > 50 m).' },
  { id: 'auto_short', label: '2 extremos (Auto corto)', hint: 'Genera todos los puntos equidistantes entre el inicio y fin (tendidos ≤ 50 m).' },
  { id: 'anchor_azimuth', label: 'Ancla + Azimut manual', hint: 'Fija el primer punto y proyecta con el azimut medido con brújula.' },
  { id: 'piecewise_bent', label: 'Por tramos (quiebres)', hint: 'Conserva los ángulos de desviación en los vértices marcados como quiebre.' },
  { id: 'gpr_track', label: 'Perfil continuo GPR', hint: 'Conserva trayectoria real y calibra distancia acumulada al odómetro.' },
];

export const GeometryPanel: React.FC<Props> = ({ project, activeLineId, onSelectLine, onUpdateProject }) => {
  const line = project.lines.find((l) => l.id === activeLineId) || project.lines[0] || null;

  if (!line) {
    return (
      <div className="p-6 text-center text-sm text-[#575756]">
        Crea al menos un tendido en la pestaña <b>Captura</b> para revisar y ajustar su geometría.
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

      {/* Correction Parameters */}
      <div className="bg-white rounded-2xl p-4 border border-[#C7A07C]/45 shadow-sm space-y-3">
        <h2 className="text-xs font-bold uppercase text-[#575756] flex items-center gap-1.5">
          <Sliders className="w-4 h-4 text-[#4D7F34]" /> Motor de Corrección Geométrica (Plano UTM)
        </h2>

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
                <input
                  type="number"
                  step="0.5"
                  value={line.spacing}
                  onChange={(e) => updateLine({ spacing: Math.max(0.1, Number(e.target.value) || 2) })}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#575756]">Núm. elementos</label>
                <input
                  type="number"
                  value={line.plannedCount}
                  onChange={(e) => updateLine({ plannedCount: Math.max(2, Number(e.target.value) || 2) })}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono font-bold"
                />
              </div>
            </>
          ) : (
            <div>
              <label className="text-[11px] font-bold text-[#575756]">Longitud odómetro GPR (m)</label>
              <input
                type="number"
                step="0.5"
                value={line.odometerLength || ''}
                onChange={(e) => updateLine({ odometerLength: Number(e.target.value) || undefined })}
                placeholder="Opcional"
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono font-bold"
              />
            </div>
          )}

          <div>
            <label className="text-[11px] font-bold text-[#575756] flex items-center gap-1">
              <Compass className="w-3 h-3" /> Azimut manual (°)
            </label>
            <input
              type="number"
              step="0.5"
              value={line.manualAzimuth}
              onChange={(e) => updateLine({ manualAzimuth: Number(e.target.value) || 0 })}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono font-bold"
            />
          </div>
        </div>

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

          <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F6F4EF] border border-stone-300 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={line.smoothElevation}
              onChange={(e) => updateLine({ smoothElevation: e.target.checked })}
              className="accent-[#4D7F34]"
            />
            Suavizar perfil Z
          </label>
        </div>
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
    </div>
  );
};

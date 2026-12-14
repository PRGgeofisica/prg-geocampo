import React, { useState } from 'react';
import {
  Plus,
  Crosshair,
  CornerDownRight,
  ClipboardCheck,
  Edit3,
  Trash2,
  RotateCcw,
  Target,
  MapPin,
  Ruler,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Compass,
  ArrowRight,
} from 'lucide-react';
import {
  CaptureMode,
  GeoProject,
  GnssSnapshot,
  GPR_PERMITTIVITY_PRESETS,
  LINE_COLORS,
  LineKind,
  PointObservation,
  RawPoint,
  SevRecord,
  SurveyLine,
  TemfnMode,
} from '../types';
import { evaluateQuality, formatChainage, latLonToUtm } from '../lib/geodesy';
import { recomputeLineCorrection } from '../lib/geometry';
import { captureAveragedFix, captureSingleFix, readCompassHeading } from '../lib/gnss';
import { LineCloseModal } from './LineCloseModal';
import { SevForm } from './SevForm';
import { ObservationForm } from './ObservationForm';
import { NumericInput } from './NumericInput';

interface Props {
  project: GeoProject;
  activeLineId: string | null;
  onSelectLine: (id: string | null) => void;
  onUpdateProject: (p: GeoProject) => void;
  gnss: GnssSnapshot;
  liveAccuracy: number | null;
  onOpenSatModal: () => void;
  onGoToMapAdjust: () => void;
}

const LINE_KIND_META: Record<LineKind, { label: string; prefix: string; defaultSpacing: number; defaultCount: number }> = {
  temfn: { label: 'TEMFN (ADMT 500AX-16D)', prefix: 'E', defaultSpacing: 2, defaultCount: 16 },
  tre: { label: 'TRE (Tomografía Eléctrica)', prefix: 'E', defaultSpacing: 5, defaultCount: 24 },
  sismica: { label: 'Sísmica (PASI 24 ch · 4.5 Hz)', prefix: 'G', defaultSpacing: 2, defaultCount: 24 },
  gpr: { label: 'GPR (GSSI UtilityScan DF)', prefix: 'M', defaultSpacing: 1, defaultCount: 2 },
};

export const FieldCapture: React.FC<Props> = ({
  project,
  activeLineId,
  onSelectLine,
  onUpdateProject,
  gnss,
  liveAccuracy,
  onOpenSatModal,
  onGoToMapAdjust,
}) => {
  const activeLine = project.lines.find((l) => l.id === activeLineId) || null;

  // New line creation wizard state
  const [showNewLine, setShowNewLine] = useState(false);
  const [newKind, setNewKind] = useState<LineKind>('temfn');
  const [newTemfnMode, setNewTemfnMode] = useState<TemfnMode>('electrodes');
  const [newName, setNewName] = useState('');
  const [newSpacing, setNewSpacing] = useState<number>(2);
  const [newCount, setNewCount] = useState<number>(16);
  const [newDepth, setNewDepth] = useState<string>('200 m');
  const [newGprEr, setNewGprEr] = useState<number>(5.5);
  const [newGprMaterial, setNewGprMaterial] = useState<string>('Concreto seco');
  const [newGprAntenna, setNewGprAntenna] = useState<string>('Dual 300 / 800 MHz (GSSI UtilityScan DF)');
  const [newCaptureMode, setNewCaptureMode] = useState<CaptureMode>('points');
  const [newManualAz, setNewManualAz] = useState<number>(90);

  // Capture controls
  const [avgSeconds, setAvgSeconds] = useState<number>(5);
  const [markBreak, setMarkBreak] = useState<boolean>(false);
  const [pointNote, setPointNote] = useState<string>('');
  const [capturing, setCapturing] = useState<boolean>(false);
  const [captureStatus, setCaptureStatus] = useState<string>('');

  // Manual point modal / inline add
  const [showManualAdd, setShowManualAdd] = useState(false);
  const [mLat, setMLat] = useState('');
  const [mLon, setMLon] = useState('');
  const [mElev, setMElev] = useState('0');
  const [editingPointId, setEditingPointId] = useState<string | null>(null);

  // Modals
  const [showCloseLine, setShowCloseLine] = useState(false);
  const [editingSev, setEditingSev] = useState<SevRecord | null | undefined>(undefined); // undefined = closed, null = new
  const [editingObs, setEditingObs] = useState<PointObservation | null | undefined>(undefined);

  const plannedLength = Math.max(0, (newCount - 1) * newSpacing);
  const isShortRecommended = newKind !== 'gpr' && plannedLength > 0 && plannedLength <= 50;

  const openNewLineWizard = () => {
    const nextNum = project.lines.length + 1;
    setNewKind('temfn');
    setNewTemfnMode('electrodes');
    setNewName(`Tendido ${nextNum}`);
    setNewSpacing(2);
    setNewCount(16);
    setNewDepth('200 m');
    setNewGprEr(5.5);
    setNewGprMaterial('Concreto seco');
    setNewCaptureMode('points');
    setShowNewLine(true);
  };

  const handleKindChange = (k: LineKind) => {
    setNewKind(k);
    const meta = LINE_KIND_META[k];
    setNewSpacing(meta.defaultSpacing);
    setNewCount(meta.defaultCount);
    const nextNum = project.lines.length + 1;
    setNewName(k === 'gpr' ? `Perfil GPR ${nextNum}` : `Tendido ${nextNum}`);
    if (k === 'gpr') setNewCaptureMode('points');
  };

  const createLine = () => {
    const meta = LINE_KIND_META[newKind];
    const now = new Date().toISOString();
    const color = LINE_COLORS[project.lines.length % LINE_COLORS.length];
    const line: SurveyLine = {
      id: `line-${Date.now()}`,
      name: newName.trim() || `Tendido ${project.lines.length + 1}`,
      kind: newKind,
      temfnMode: newKind === 'temfn' ? newTemfnMode : undefined,
      prefix: meta.prefix,
      color,
      spacing: Math.max(0.1, newSpacing || 2),
      plannedCount: Math.max(2, newCount || 16),
      consoleDepth: newKind === 'temfn' ? newDepth : '',
      gprPermittivity: newKind === 'gpr' ? Math.max(1, newGprEr || 5.5) : undefined,
      gprMaterial: newKind === 'gpr' ? newGprMaterial : undefined,
      gprAntennaFreq: newKind === 'gpr' ? newGprAntenna : undefined,
      captureMode: newCaptureMode,
      correctionMode:
        newKind === 'gpr'
          ? 'gpr_track'
          : newCaptureMode === 'endpoints'
            ? 'auto_short'
            : newCaptureMode === 'anchor_azimuth'
              ? 'anchor_azimuth'
              : 'pca_weighted',
      manualAzimuth: newManualAz,
      invertDirection: false,
      smoothElevation: true,
      elevationMode: newKind === 'gpr' ? 'flat' : 'linear',
      elevationOffset: 0,
      weightBySatellites: true,
      status: 'en_curso',
      surfaceType: 'Suelo',
      surfaceDetails: [],
      wateredElectrodes: false,
      emInterferenceType: 'Ninguna',
      emInterferenceLocation: '',
      generalNotes: '',
      photos: [],
      rawPoints: [],
      correctedPoints: [],
      rmsError: 0,
      maxError: 0,
      appliedAzimuthLabel: '—',
      orientationCardinal: '—',
      createdAt: now,
      updatedAt: now,
    };
    onUpdateProject({ ...project, lines: [...project.lines, line] });
    onSelectLine(line.id);
    setShowNewLine(false);
  };

  const saveUpdatedLine = (updated: SurveyLine) => {
    const recomputed = recomputeLineCorrection(updated);
    onUpdateProject({
      ...project,
      lines: project.lines.map((l) => (l.id === recomputed.id ? recomputed : l)),
    });
  };

  const getNextPointInfo = (line: SurveyLine) => {
    const nextIdx = line.rawPoints.length + 1;
    let label = `${line.prefix}-${nextIdx}`;
    let dist = (nextIdx - 1) * line.spacing;
    if (line.captureMode === 'endpoints') {
      if (nextIdx === 1) {
        label = `${line.prefix}-1 (Inicio)`;
        dist = 0;
      } else {
        label = `${line.prefix}-${line.plannedCount} (Fin)`;
        dist = (line.plannedCount - 1) * line.spacing;
      }
    } else if (line.captureMode === 'anchor_azimuth') {
      label = `${line.prefix}-1 (Ancla)`;
      dist = 0;
    } else if (line.kind === 'gpr') {
      label = nextIdx === 1 ? 'Inicio GPR' : `Vértice ${nextIdx}`;
      dist = 0;
    }
    let attrLabel: string | null = null;
    if (line.kind === 'temfn') {
      if (line.temfnMode === 'sensor') {
        attrLabel = `P-${nextIdx}`;
      } else if (nextIdx >= 2 && nextIdx < line.plannedCount) {
        attrLabel = `P-${nextIdx - 1}`;
      }
    }
    return { nextIdx, label, dist, attrLabel };
  };

  const handleCapturePoint = async () => {
    if (!activeLine || capturing) return;
    setCapturing(true);
    setCaptureStatus(avgSeconds > 1 ? `Promediando ${avgSeconds} s...` : 'Capturando lectura GPS...');
    try {
      const fix =
        avgSeconds > 1
          ? await captureAveragedFix(avgSeconds, (rem, cnt, acc) =>
              setCaptureStatus(
                `Promediando... ${rem} s (${cnt} lect.${acc !== undefined ? ` · ±${acc.toFixed(1)} m` : ''})`
              )
            )
          : { ...(await captureSingleFix()), samples: 1, rejected: 0 };

      const forcedZone = activeLine.rawPoints[0]?.utmZone;
      const utm = latLonToUtm(fix.lat, fix.lon, forcedZone);
      const q = evaluateQuality(fix.accuracy, gnss.source === 'android-native' ? gnss.usedCount : null, gnss.hdop);
      const { nextIdx, label } = getNextPointInfo(activeLine);

      const newPt: RawPoint = {
        id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        index: nextIdx,
        label,
        timestamp: new Date().toLocaleTimeString('es-MX', { hour12: false }),
        lat: fix.lat,
        lon: fix.lon,
        elevation: Math.round(fix.elevation * 100) / 100,
        accuracy: Math.round(fix.accuracy * 10) / 10,
        utmE: Math.round(utm.utmE * 1000) / 1000,
        utmN: Math.round(utm.utmN * 1000) / 1000,
        utmZone: utm.utmZone,
        satellitesUsed: gnss.source === 'android-native' ? gnss.usedCount : null,
        satellitesVisible: gnss.source === 'android-native' ? gnss.visibleCount : null,
        constellations: gnss.constellationSummary,
        hdop: gnss.hdop,
        qualityLabel: q,
        compassAzimuth: null,
        isBreakVertex: markBreak,
        note: pointNote.trim(),
        capturedBy: project.gpsResponsible || 'Campo',
        deviceLabel: project.deviceLabel || 'Móvil',
        samplesAveraged: fix.samples,
      };

      const nextLine: SurveyLine = {
        ...activeLine,
        correctionMode: markBreak && activeLine.kind !== 'gpr' ? 'piecewise_bent' : activeLine.correctionMode,
        rawPoints: [...activeLine.rawPoints, newPt],
        updatedAt: new Date().toISOString(),
      };
      saveUpdatedLine(nextLine);
      setMarkBreak(false);
      setPointNote('');
      const rejTxt = fix.rejected > 0 ? ` · ${fix.rejected} salto(s) filtrado(s)` : '';
      setCaptureStatus(`✓ ${label} guardado (±${newPt.accuracy} m · ${newPt.qualityLabel}${rejTxt})`);
    } catch (e) {
      setCaptureStatus(`No se obtuvo señal GPS: ${(e as Error).message}`);
    } finally {
      setCapturing(false);
    }
  };

  const handleSaveManualPoint = () => {
    if (!activeLine) return;
    const lat = Number(mLat);
    const lon = Number(mLon);
    const elev = Number(mElev) || 0;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      setCaptureStatus('Ingresa Latitud y Longitud válidas.');
      return;
    }
    const forcedZone = activeLine.rawPoints[0]?.utmZone;
    const utm = latLonToUtm(lat, lon, forcedZone);

    if (editingPointId) {
      const updatedPts = activeLine.rawPoints.map((p) =>
        p.id === editingPointId
          ? {
              ...p,
              lat,
              lon,
              elevation: elev,
              utmE: Math.round(utm.utmE * 1000) / 1000,
              utmN: Math.round(utm.utmN * 1000) / 1000,
              utmZone: utm.utmZone,
              note: pointNote.trim() || p.note,
              isBreakVertex: markBreak,
            }
          : p
      );
      saveUpdatedLine({ ...activeLine, rawPoints: updatedPts });
    } else {
      const { nextIdx, label } = getNextPointInfo(activeLine);
      const newPt: RawPoint = {
        id: `pt-${Date.now()}`,
        index: nextIdx,
        label,
        timestamp: new Date().toLocaleTimeString('es-MX', { hour12: false }),
        lat,
        lon,
        elevation: elev,
        accuracy: 3.0,
        utmE: Math.round(utm.utmE * 1000) / 1000,
        utmN: Math.round(utm.utmN * 1000) / 1000,
        utmZone: utm.utmZone,
        satellitesUsed: null,
        satellitesVisible: null,
        constellations: 'Ingreso manual',
        hdop: null,
        qualityLabel: 'BUENA',
        compassAzimuth: null,
        isBreakVertex: markBreak,
        note: pointNote.trim(),
        capturedBy: project.gpsResponsible || 'Campo',
        deviceLabel: project.deviceLabel || 'Móvil',
        samplesAveraged: 1,
      };
      saveUpdatedLine({
        ...activeLine,
        correctionMode: markBreak && activeLine.kind !== 'gpr' ? 'piecewise_bent' : activeLine.correctionMode,
        rawPoints: [...activeLine.rawPoints, newPt],
      });
    }
    setShowManualAdd(false);
    setEditingPointId(null);
    setMarkBreak(false);
    setPointNote('');
    setCaptureStatus('');
  };

  const deletePoint = (ptId: string) => {
    if (!activeLine) return;
    const filtered = activeLine.rawPoints
      .filter((p) => p.id !== ptId)
      .map((p, idx) => ({ ...p, index: idx + 1 }));
    saveUpdatedLine({ ...activeLine, rawPoints: filtered });
  };

  const liveQuality = liveAccuracy !== null ? evaluateQuality(liveAccuracy, gnss.source === 'android-native' ? gnss.usedCount : null, gnss.hdop) : null;
  const qBadgeColor =
    liveQuality === 'EXCELENTE'
      ? 'bg-[#4D7F34] text-white'
      : liveQuality === 'BUENA'
        ? 'bg-sky-600 text-white'
        : liveQuality === 'MEDIA'
          ? 'bg-amber-500 text-white'
          : liveQuality === 'BAJA'
            ? 'bg-red-600 text-white'
            : 'bg-stone-500 text-white';

  return (
    <div className="p-3.5 pb-24 space-y-3.5 max-w-2xl mx-auto">
      {/* Live GNSS Status Strip */}
      <button
        type="button"
        onClick={onOpenSatModal}
        className="w-full bg-white rounded-2xl px-3.5 py-2.5 border border-[#C7A07C]/50 shadow-sm flex items-center justify-between text-left active:scale-[0.99]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`px-2 py-1 rounded-lg text-[11px] font-extrabold tracking-wide ${qBadgeColor}`}>
            {liveQuality || 'GNSS'}
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#2B2D2A] truncate">
              {liveAccuracy !== null ? `Precisión ±${liveAccuracy.toFixed(1)} m` : 'Esperando señal GPS'}
              {gnss.source === 'android-native' ? ` · ${gnss.usedCount}/${gnss.visibleCount} sat` : ''}
            </div>
            <div className="text-[11px] text-[#575756] truncate">
              {gnss.constellationSummary} {gnss.hdop ? `· HDOP ${gnss.hdop}` : '· Toca para ver constelaciones'}
            </div>
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-[#575756] shrink-0" />
      </button>

      {/* Active Line Capture Workbench */}
      {activeLine ? (
        <div className="space-y-3">
          {/* Active Line Header */}
          <div className="bg-white rounded-2xl p-3.5 border-2 border-[#4D7F34] shadow-sm space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: activeLine.color }} />
                  <h2 className="font-extrabold text-base text-[#2B2D2A]">{activeLine.name}</h2>
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#f7f1ea] text-[#914824]">
                    {activeLine.kind.toUpperCase()}
                  </span>
                </div>
                <p className="text-xs text-[#575756] mt-0.5">
                  {activeLine.kind === 'gpr'
                    ? `Perfil continuo · ${activeLine.rawPoints.length} vértices`
                    : `Apertura ${activeLine.spacing} m · Plan: ${activeLine.plannedCount} ${activeLine.prefix} (${(activeLine.plannedCount - 1) * activeLine.spacing} m)`}
                  {activeLine.kind === 'temfn' && activeLine.plannedCount >= 3
                    ? ` · ${activeLine.plannedCount - 2} puntos P-n`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectLine(null)}
                className="text-xs font-bold text-[#575756] px-2.5 py-1.5 rounded-lg bg-stone-100"
              >
                Ver lista
              </button>
            </div>

            {activeLine.status === 'completado' ? (
              <div className="bg-[#4D7F34]/10 border border-[#4D7F34]/30 rounded-xl p-3 flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#3b6327]">
                  Tendido finalizado. Puedes reabrirlo en cualquier momento para agregar o editar puntos.
                </div>
                <button
                  type="button"
                  onClick={() => saveUpdatedLine({ ...activeLine, status: 'en_curso' })}
                  className="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#4D7F34] text-white text-xs font-bold"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reabrir
                </button>
              </div>
            ) : (
              <>
                {/* Next Point Preview Counter */}
                {(() => {
                  const next = getNextPointInfo(activeLine);
                  return (
                    <div className="bg-[#f7f1ea] rounded-xl p-3 flex items-center justify-between">
                      <div>
                        <div className="text-[11px] font-bold uppercase text-[#914824]">Siguiente registro</div>
                        <div className="text-xl font-extrabold text-[#2B2D2A] flex items-baseline gap-2">
                          <span>{next.label}</span>
                          {next.attrLabel && (
                            <span className="text-sm font-bold text-[#4D7F34]">({next.attrLabel})</span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] font-bold uppercase text-[#575756]">Distancia</div>
                        <div className="font-mono text-lg font-extrabold text-[#4D7F34]">
                          {activeLine.kind === 'gpr' ? `${activeLine.rawPoints.length} pts` : formatChainage(next.dist)}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Averaging Selector */}
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-bold text-[#575756]">Tiempo de lectura:</span>
                  <div className="flex gap-1">
                    {[1, 5, 10].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setAvgSeconds(sec)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                          avgSeconds === sec
                            ? 'bg-[#4D7F34] text-white border-[#4D7F34]'
                            : 'bg-white text-[#575756] border-stone-300'
                        }`}
                      >
                        {sec === 1 ? '1 toque' : `Prom. ${sec} s`}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Big Glove/Rain Friendly Capture Button */}
                <button
                  type="button"
                  disabled={capturing}
                  onClick={handleCapturePoint}
                  className={`w-full py-5 px-4 rounded-2xl text-white font-extrabold text-lg shadow-lg flex items-center justify-center gap-2.5 transition active:scale-[0.98] ${
                    capturing ? 'bg-[#3b6327] animate-pulse' : 'bg-[#4D7F34] hover:bg-[#3b6327]'
                  }`}
                >
                  <Crosshair className="w-6 h-6" />
                  {capturing ? captureStatus : `CAPTURAR ${getNextPointInfo(activeLine).label}`}
                </button>

                {/* Break Vertex Toggle + Optional Note */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMarkBreak((v) => !v)}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 ${
                      markBreak
                        ? 'bg-[#914824] text-white border-[#914824]'
                        : 'bg-[#F6F4EF] text-[#2B2D2A] border-stone-300'
                    }`}
                  >
                    <CornerDownRight className="w-4 h-4" />
                    {markBreak ? 'Vértice de quiebre ACTIVO' : 'Marcar quiebre / cambio de rumbo'}
                  </button>
                  <input
                    type="text"
                    value={pointNote}
                    onChange={(e) => setPointNote(e.target.value)}
                    placeholder="Nota rápida en este punto (opcional)"
                    className="rounded-xl border border-stone-300 px-3 py-2 text-xs bg-white"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPointId(null);
                      setMLat('');
                      setMLon('');
                      setMElev('0');
                      setShowManualAdd((v) => !v);
                    }}
                    className="text-xs font-bold text-[#575756] underline"
                  >
                    + Ingresar coordenada manual
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCloseLine(true)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#914824] text-white text-xs font-bold shadow active:scale-95"
                  >
                    <ClipboardCheck className="w-4 h-4" /> Condiciones / Finalizar
                  </button>
                </div>

                {captureStatus && !capturing && (
                  <div className="text-xs font-semibold text-[#3b6327] bg-[#4D7F34]/10 rounded-lg px-3 py-1.5">
                    {captureStatus}
                  </div>
                )}

                {showManualAdd && (
                  <div className="bg-[#f7f1ea] rounded-xl p-3 border border-[#C7A07C] space-y-2">
                    <div className="text-xs font-bold text-[#914824]">
                      {editingPointId ? 'Editar coordenada del punto' : 'Agregar punto manualmente (WGS84)'}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <input type="number" step="any" value={mLat} onChange={(e) => setMLat(e.target.value)} placeholder="Latitud" className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs" />
                      <input type="number" step="any" value={mLon} onChange={(e) => setMLon(e.target.value)} placeholder="Longitud" className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs" />
                      <input type="number" step="any" value={mElev} onChange={(e) => setMElev(e.target.value)} placeholder="Elev (m)" className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs" />
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={handleSaveManualPoint} className="px-3 py-1.5 rounded-lg bg-[#4D7F34] text-white text-xs font-bold">
                        Guardar punto
                      </button>
                      <button type="button" onClick={() => { setShowManualAdd(false); setEditingPointId(null); }} className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-bold">
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Captured Raw Points List */}
          <div className="bg-white rounded-2xl p-3.5 border border-[#C7A07C]/45 shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase text-[#575756]">
                Lecturas registradas ({activeLine.rawPoints.length}) · Corregidos: {activeLine.correctedPoints.length}
              </h3>
              {activeLine.rmsError > 0 && (
                <span className="text-[11px] font-bold text-[#914824]">RMS vs bruto: {activeLine.rmsError} m</span>
              )}
            </div>

            {activeLine.rawPoints.length === 0 ? (
              <p className="text-xs text-[#575756] py-3 text-center">
                Aún no hay lecturas en este tendido. Presiona el botón verde para capturar el primer punto.
              </p>
            ) : (
              <div className="divide-y divide-stone-100 max-h-64 overflow-y-auto">
                {[...activeLine.rawPoints].reverse().map((pt) => (
                  <div key={pt.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-extrabold text-[#2B2D2A]">{pt.label}</span>
                        {pt.isBreakVertex && (
                          <span className="px-1.5 py-0.5 rounded bg-[#914824] text-white text-[10px] font-bold">QUIEBRE</span>
                        )}
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-stone-100 text-[#575756]">
                          ±{pt.accuracy} m · {pt.qualityLabel}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-[#575756] truncate">
                        UTM {pt.utmZone}: {pt.utmE.toFixed(2)}E, {pt.utmN.toFixed(2)}N · Z {pt.elevation} m
                      </div>
                      {pt.note && <div className="text-[11px] text-[#914824] italic">{pt.note}</div>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPointId(pt.id);
                          setMLat(String(pt.lat));
                          setMLon(String(pt.lon));
                          setMElev(String(pt.elevation));
                          setPointNote(pt.note);
                          setMarkBreak(pt.isBreakVertex);
                          setShowManualAdd(true);
                        }}
                        className="p-1.5 rounded-lg text-[#575756] hover:bg-stone-100"
                        title="Editar coordenada"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deletePoint(pt.id)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-red-600"
                        title="Eliminar punto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Project Elements Overview: Quick Action Cards + Lists */
        <div className="space-y-3.5">
          {/* Quick Add Buttons */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={openNewLineWizard}
              className="bg-[#4D7F34] text-white rounded-2xl p-3 text-left shadow-sm active:scale-95 flex flex-col justify-between min-h-[84px]"
            >
              <Plus className="w-5 h-5" />
              <div>
                <div className="font-extrabold text-xs">Nuevo Tendido</div>
                <div className="text-[10px] text-white/80">TEMFN / TRE / Sísmica / GPR</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setEditingSev(null)}
              className="bg-[#914824] text-white rounded-2xl p-3 text-left shadow-sm active:scale-95 flex flex-col justify-between min-h-[84px]"
            >
              <Target className="w-5 h-5" />
              <div>
                <div className="font-extrabold text-xs">Nuevo SEV</div>
                <div className="text-[10px] text-white/80">Sondeo Eléctrico</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setEditingObs(null)}
              className="bg-[#575756] text-white rounded-2xl p-3 text-left shadow-sm active:scale-95 flex flex-col justify-between min-h-[84px]"
            >
              <MapPin className="w-5 h-5" />
              <div>
                <div className="font-extrabold text-xs">Observación</div>
                <div className="text-[10px] text-white/80">Geología / Pozo / EM</div>
              </div>
            </button>
          </div>

          {/* New Line Wizard Card */}
          {showNewLine && (
            <div className="bg-white rounded-2xl p-4 border-2 border-[#4D7F34] shadow-md space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-sm text-[#4D7F34]">Configurar Nuevo Tendido</h3>
                <button type="button" onClick={() => setShowNewLine(false)} className="text-xs font-bold text-[#575756]">
                  Cerrar
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {(Object.keys(LINE_KIND_META) as LineKind[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => handleKindChange(k)}
                    className={`py-2 px-2.5 rounded-xl text-xs font-bold border text-left ${
                      newKind === k ? 'bg-[#4D7F34] text-white border-[#4D7F34]' : 'bg-[#F6F4EF] border-stone-300'
                    }`}
                  >
                    {LINE_KIND_META[k].label}
                  </button>
                ))}
              </div>

              <div>
                <label className="text-[11px] font-bold text-[#575756]">Nombre del tendido / perfil</label>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-bold"
                />
              </div>

              {newKind === 'gpr' ? (
                <div className="bg-[#f7f1ea] rounded-xl p-3 border border-[#C7A07C]/60 space-y-2.5 text-xs">
                  <div className="font-extrabold text-[#914824]">Parámetros de Georradar (GSSI UtilityScan DF)</div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-bold text-[#575756] block mb-0.5">
                        Coef. Permitividad (εr)
                      </label>
                      <NumericInput
                        value={newGprEr}
                        min={1}
                        max={81}
                        allowEmpty={true}
                        onChange={(v) => {
                          setNewGprEr(v ?? 1);
                          setNewGprMaterial('Personalizado');
                        }}
                        placeholder="5.5"
                        className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-[#575756] block mb-0.5">Velocidad estimada</label>
                      <div className="rounded-lg bg-white border border-stone-200 px-2.5 py-1.5 text-sm font-mono font-extrabold text-[#4D7F34]">
                        {(0.2998 / Math.sqrt(Math.max(1, newGprEr || 1))).toFixed(3)} m/ns
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[#575756] block mb-1">Material de referencia (1 toque)</label>
                    <div className="flex flex-wrap gap-1">
                      {GPR_PERMITTIVITY_PRESETS.map((pr) => (
                        <button
                          key={pr.material}
                          type="button"
                          onClick={() => {
                            setNewGprEr(pr.er);
                            setNewGprMaterial(pr.material);
                          }}
                          className={`px-2 py-1 rounded-full text-[10px] font-bold border ${
                            newGprMaterial === pr.material
                              ? 'bg-[#914824] text-white border-[#914824]'
                              : 'bg-white text-[#575756] border-stone-300'
                          }`}
                        >
                          {pr.material} ({pr.er})
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[#575756] block mb-0.5">Antena / Frecuencia</label>
                    <input
                      value={newGprAntenna}
                      onChange={(e) => setNewGprAntenna(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              ) : (
                <>
                  {newKind === 'temfn' && (
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-[#575756] block">
                        Modalidad de medición AIDU (Puntos de Atribución PA)
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setNewTemfnMode('electrodes')}
                          className={`p-2 rounded-xl text-left border text-xs ${
                            newTemfnMode === 'electrodes'
                              ? 'bg-[#4D7F34] text-white border-[#4D7F34]'
                              : 'bg-[#F6F4EF] border-stone-300 text-[#2B2D2A]'
                          }`}
                        >
                          <div className="font-extrabold">Arreglo electrodos</div>
                          <div className={`text-[10px] ${newTemfnMode === 'electrodes' ? 'text-white/85' : 'text-[#575756]'}`}>
                            P-n sobre E-(n+1) · N−2 PA
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setNewTemfnMode('sensor')}
                          className={`p-2 rounded-xl text-left border text-xs ${
                            newTemfnMode === 'sensor'
                              ? 'bg-[#914824] text-white border-[#914824]'
                              : 'bg-[#F6F4EF] border-stone-300 text-[#2B2D2A]'
                          }`}
                        >
                          <div className="font-extrabold">Sensor magnético</div>
                          <div className={`text-[10px] ${newTemfnMode === 'sensor' ? 'text-white/85' : 'text-[#575756]'}`}>
                            P-n = E-n (sin clavar) · N PA
                          </div>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[11px] font-bold text-[#575756]">Apertura a (m)</label>
                      <NumericInput
                        value={newSpacing}
                        min={0.1}
                        allowEmpty={true}
                        onChange={(v) => setNewSpacing(v ?? 0)}
                        placeholder="2"
                        className="w-full rounded-xl border border-stone-300 px-2.5 py-2 text-sm font-mono font-bold bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-[#575756]">
                        {newKind === 'temfn' && newTemfnMode === 'sensor' ? 'Núm. estaciones' : 'Núm. sensores'}
                      </label>
                      <NumericInput
                        value={newCount}
                        min={2}
                        allowEmpty={true}
                        onChange={(v) => setNewCount(v !== undefined ? Math.round(v) : 0)}
                        placeholder="16"
                        className="w-full rounded-xl border border-stone-300 px-2.5 py-2 text-sm font-mono font-bold bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-[#575756]">Longitud total</label>
                      <div className="rounded-xl bg-[#f7f1ea] px-2.5 py-2 text-sm font-mono font-extrabold text-[#4D7F34]">
                        {plannedLength} m
                      </div>
                    </div>
                  </div>

                  {newKind === 'temfn' && (
                    <div className="grid grid-cols-2 gap-2 bg-[#f7f1ea] rounded-xl p-2.5 text-xs">
                      <div>
                        <span className="font-bold text-[#575756]">Puntos PA:</span>{' '}
                        <span className="font-extrabold text-[#4D7F34]">
                          {newTemfnMode === 'sensor'
                            ? `${newCount} (P-1..P-${newCount}, 1:1)`
                            : `${Math.max(0, newCount - 2)} (P-1..P-${Math.max(0, newCount - 2)})`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-[#575756]">Prof.:</span>
                        <input
                          value={newDepth}
                          onChange={(e) => setNewDepth(e.target.value)}
                          className="w-20 rounded border border-stone-300 bg-white px-1.5 py-0.5 text-xs"
                        />
                      </div>
                    </div>
                  )}

                  {isShortRecommended && (
                    <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 text-xs text-amber-900 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                      <div>
                        <span className="font-bold">Tendido corto ({plannedLength} m ≤ 50 m):</span> Se sugiere usar <b>Ancla + Azimut</b> (con brújula) o 2 extremos para evitar que la dispersión GPS gire el tendido.
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="text-[11px] font-bold text-[#575756] block mb-1">Modo de levantamiento GPS</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setNewCaptureMode('points')}
                        className={`py-2 px-1.5 rounded-xl text-[11px] font-bold border ${
                          newCaptureMode === 'points' ? 'bg-[#4D7F34] text-white border-[#4D7F34]' : 'bg-[#F6F4EF] border-stone-300'
                        }`}
                      >
                        Punto por punto
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewCaptureMode('endpoints')}
                        className={`py-2 px-1.5 rounded-xl text-[11px] font-bold border ${
                          newCaptureMode === 'endpoints' ? 'bg-[#4D7F34] text-white border-[#4D7F34]' : 'bg-[#F6F4EF] border-stone-300'
                        }`}
                      >
                        2 extremos (Auto)
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewCaptureMode('anchor_azimuth')}
                        className={`py-2 px-1.5 rounded-xl text-[11px] font-bold border ${
                          newCaptureMode === 'anchor_azimuth' ? 'bg-[#4D7F34] text-white border-[#4D7F34]' : 'bg-[#F6F4EF] border-stone-300'
                        }`}
                      >
                        Ancla + Azimut
                      </button>
                    </div>
                  </div>

                  {newCaptureMode === 'anchor_azimuth' && (
                    <div>
                      <label className="text-[11px] font-bold text-[#575756] block mb-1">Azimut de rumbo (° de brújula)</label>
                      <div className="flex gap-1.5">
                        <NumericInput
                          value={newManualAz}
                          min={0}
                          max={360}
                          allowEmpty={true}
                          onChange={(v) => setNewManualAz(v ?? 0)}
                          placeholder="0 – 360"
                          className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono bg-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            readCompassHeading()
                              .then((deg) => setNewManualAz(deg))
                              .catch((e) => setCaptureStatus((e as Error).message))
                          }
                          className="shrink-0 px-3 py-2 rounded-xl bg-[#914824] text-white text-xs font-bold flex items-center gap-1"
                        >
                          <Compass className="w-4 h-4" /> Brújula
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={createLine}
                className="w-full py-3 rounded-xl bg-[#4D7F34] text-white font-extrabold text-sm shadow"
              >
                Iniciar Levantamiento
              </button>
            </div>
          )}

          {/* Tendidos List */}
          <div className="bg-white rounded-2xl p-3.5 border border-[#C7A07C]/45 shadow-sm space-y-2">
            <h3 className="text-xs font-bold uppercase text-[#575756] flex items-center gap-1.5">
              <Ruler className="w-3.5 h-3.5 text-[#4D7F34]" /> Tendidos y Perfiles ({project.lines.length})
            </h3>
            {project.lines.length === 0 ? (
              <p className="text-xs text-[#575756] py-2">
                No hay tendidos registrados todavía. Toca «Nuevo Tendido» para comenzar.
              </p>
            ) : (
              <div className="divide-y divide-stone-100">
                {project.lines.map((line) => (
                  <div
                    key={line.id}
                    onClick={() => onSelectLine(line.id)}
                    className="py-2.5 flex items-center justify-between gap-2 cursor-pointer active:bg-stone-50 rounded-lg px-1"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: line.color }} />
                        <span className="font-bold text-sm text-[#2B2D2A] truncate">{line.name}</span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#f7f1ea] text-[#914824]">
                          {line.kind.toUpperCase()}
                        </span>
                        {line.status === 'completado' && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#4D7F34] shrink-0" />
                        )}
                      </div>
                      <div className="text-[11px] text-[#575756] mt-0.5">
                        {line.rawPoints.length} brutos · {line.correctedPoints.length} corr. · a={line.spacing} m · Az {line.appliedAzimuthLabel}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm(`¿Eliminar ${line.name}?`)) {
                            onUpdateProject({ ...project, lines: project.lines.filter((l) => l.id !== line.id) });
                          }
                        }}
                        className="p-1.5 text-stone-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <ChevronRight className="w-4 h-4 text-[#575756]" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SEVs List */}
          <div className="bg-white rounded-2xl p-3.5 border border-[#C7A07C]/45 shadow-sm space-y-2">
            <h3 className="text-xs font-bold uppercase text-[#575756] flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-[#914824]" /> Sondeos Eléctricos Verticales — SEV ({project.sevs.length})
            </h3>
            {project.sevs.length === 0 ? (
              <p className="text-xs text-[#575756] py-1">Sin SEV registrados en este proyecto.</p>
            ) : (
              <div className="divide-y divide-stone-100">
                {project.sevs.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => setEditingSev(s)}
                    className="py-2 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#2B2D2A]">
                        {s.name} <span className="text-xs font-semibold text-[#914824]">({s.arrayType})</span>
                      </div>
                      <div className="text-[11px] text-[#575756]">
                        {s.locality || 'Sin localidad'} · AB/2: {s.ab2Min}–{s.ab2Max} m · Az {s.wingsAzimuth}° · {s.photos.length} foto(s)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (window.confirm(`¿Eliminar ${s.name}?`)) {
                          onUpdateProject({ ...project, sevs: project.sevs.filter((x) => x.id !== s.id) });
                        }
                      }}
                      className="p-1.5 text-stone-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Observations List */}
          <div className="bg-white rounded-2xl p-3.5 border border-[#C7A07C]/45 shadow-sm space-y-2">
            <h3 className="text-xs font-bold uppercase text-[#575756] flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#575756]" /> Observaciones Geológicas, Pozos y Puntos ({project.observations.length})
            </h3>
            {project.observations.length === 0 ? (
              <p className="text-xs text-[#575756] py-1">Sin observaciones puntuales registradas.</p>
            ) : (
              <div className="divide-y divide-stone-100">
                {project.observations.map((o) => (
                  <div
                    key={o.id}
                    onClick={() => setEditingObs(o)}
                    className="py-2 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#2B2D2A]">
                        {o.name} <span className="text-xs font-semibold text-[#575756]">· {o.category}</span>
                      </div>
                      <div className="text-[11px] text-[#575756] truncate">
                        {o.lithology || o.notes || o.surfaceType} · {o.photos.length} foto(s)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (window.confirm(`¿Eliminar ${o.name}?`)) {
                          onUpdateProject({ ...project, observations: project.observations.filter((x) => x.id !== o.id) });
                        }
                      }}
                      className="p-1.5 text-stone-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {(project.lines.length > 0 || project.sevs.length > 0 || project.observations.length > 0) && (
            <button
              type="button"
              onClick={onGoToMapAdjust}
              className="w-full py-3.5 rounded-2xl bg-[#4D7F34] text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 active:scale-[0.98]"
            >
              <span>Continuar a Paso 3: Ver Mapa y Ajustar</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Modals */}
      {showCloseLine && activeLine && (
        <LineCloseModal
          line={activeLine}
          onSave={(updated) => {
            saveUpdatedLine(updated);
            setShowCloseLine(false);
          }}
          onClose={() => setShowCloseLine(false)}
        />
      )}

      {editingSev !== undefined && (
        <SevForm
          project={project}
          existing={editingSev}
          gnss={gnss}
          onSave={(sev) => {
            const exists = project.sevs.some((x) => x.id === sev.id);
            const nextSevs = exists ? project.sevs.map((x) => (x.id === sev.id ? sev : x)) : [...project.sevs, sev];
            onUpdateProject({ ...project, sevs: nextSevs });
            setEditingSev(undefined);
          }}
          onClose={() => setEditingSev(undefined)}
        />
      )}

      {editingObs !== undefined && (
        <ObservationForm
          project={project}
          existing={editingObs}
          gnss={gnss}
          onSave={(obs) => {
            const exists = project.observations.some((x) => x.id === obs.id);
            const nextObs = exists
              ? project.observations.map((x) => (x.id === obs.id ? obs : x))
              : [...project.observations, obs];
            onUpdateProject({ ...project, observations: nextObs });
            setEditingObs(undefined);
          }}
          onClose={() => setEditingObs(undefined)}
        />
      )}
    </div>
  );
};

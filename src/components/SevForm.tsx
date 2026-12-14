import React, { useState } from 'react';
import { X, Crosshair, Camera, Trash2, CheckCircle2, Compass } from 'lucide-react';
import {
  EM_INTERFERENCE_TYPES,
  GeoProject,
  GnssSnapshot,
  PhotoRecord,
  RawPoint,
  SEV_ARRAYS,
  SEV_CORRECTIONS,
  SevRecord,
  SURFACE_OPTIONS,
} from '../types';
import { evaluateQuality, latLonToUtm } from '../lib/geodesy';
import { captureAveragedFix, captureSingleFix, readCompassHeading, takeFieldPhoto } from '../lib/gnss';
import { NumericInput } from './NumericInput';

interface Props {
  project: GeoProject;
  existing?: SevRecord | null;
  gnss: GnssSnapshot;
  onSave: (sev: SevRecord) => void;
  onClose: () => void;
}

export const SevForm: React.FC<Props> = ({ project, existing, gnss, onSave, onClose }) => {
  const defaultNum = project.sevs.length + 1;
  const [name, setName] = useState(existing?.name || `SEV-${defaultNum}`);
  const [locality, setLocality] = useState(existing?.locality || '');
  const [equipment, setEquipment] = useState(existing?.equipment || 'DDC-8');
  const [powerSource, setPowerSource] = useState(existing?.powerSource || 'CDX-3');
  const [arrayType, setArrayType] = useState<(typeof SEV_ARRAYS)[number]>(existing?.arrayType || 'Schlumberger');
  const [wingsAzimuth, setWingsAzimuth] = useState(existing?.wingsAzimuth ?? 90);
  const [ab2Min, setAb2Min] = useState(existing?.ab2Min ?? 1.5);
  const [ab2Max, setAb2Max] = useState(existing?.ab2Max ?? 200);
  const [mnOverlaps, setMnOverlaps] = useState(existing?.mnOverlaps || 'MN=1, 5, 10, 20 m (empalmes AB/2=20, 34, 60)');
  const [wingsCondition, setWingsCondition] = useState<SevRecord['wingsCondition']>(existing?.wingsCondition || 'Rectas');
  const [wingsDetail, setWingsDetail] = useState(existing?.wingsDetail || '');
  const [slope, setSlope] = useState<SevRecord['slope']>(existing?.slope || 'Plano');
  const [surfaceType, setSurfaceType] = useState(existing?.surfaceType || 'Suelo');
  const [surfaceDetails, setSurfaceDetails] = useState<string[]>(existing?.surfaceDetails || []);
  const [wateredElectrodes, setWateredElectrodes] = useState(existing?.wateredElectrodes ?? false);
  const [interference, setInterference] = useState(existing?.interference || 'Ninguna');
  const [interferenceLocation, setInterferenceLocation] = useState(existing?.interferenceLocation || '');
  const [correctionNotes, setCorrectionNotes] = useState<string[]>(existing?.correctionNotes || []);
  const [generalNotes, setGeneralNotes] = useState(existing?.generalNotes || '');
  const [linkedCross, setLinkedCross] = useState(existing?.linkedCross || '');
  const [photos, setPhotos] = useState<PhotoRecord[]>(existing?.photos || []);

  const [point, setPoint] = useState<RawPoint | null>(existing?.point || null);
  const [capturing, setCapturing] = useState(false);
  const [captureMsg, setCaptureMsg] = useState('');
  const [manualLat, setManualLat] = useState(existing?.point ? String(existing.point.lat) : '');
  const [manualLon, setManualLon] = useState(existing?.point ? String(existing.point.lon) : '');
  const [manualElev, setManualElev] = useState(existing?.point ? String(existing.point.elevation) : '0');

  const toggleArr = (list: string[], val: string, setter: (v: string[]) => void) => {
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  const handleCaptureGps = async (avgSeconds: number) => {
    setCapturing(true);
    setCaptureMsg(avgSeconds > 1 ? `Promediando centro ${avgSeconds} s...` : 'Obteniendo GPS...');
    try {
      const fix =
        avgSeconds > 1
          ? await captureAveragedFix(avgSeconds, (rem, cnt) =>
              setCaptureMsg(`Promediando centro... ${rem} s (${cnt} lecturas)`)
            )
          : { ...(await captureSingleFix()), samples: 1 };
      const utm = latLonToUtm(fix.lat, fix.lon);
      const q = evaluateQuality(fix.accuracy, gnss.source === 'android-native' ? gnss.usedCount : null, gnss.hdop);
      const rp: RawPoint = {
        id: `pt-${Date.now()}`,
        index: 1,
        label: `Centro ${name}`,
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
        compassAzimuth: wingsAzimuth,
        isBreakVertex: false,
        note: '',
        capturedBy: project.gpsResponsible || 'Campo',
        deviceLabel: project.deviceLabel || 'Móvil',
        samplesAveraged: fix.samples,
      };
      setPoint(rp);
      setManualLat(fix.lat.toFixed(7));
      setManualLon(fix.lon.toFixed(7));
      setManualElev(String(rp.elevation));
      setCaptureMsg('');
    } catch (e) {
      setCaptureMsg(`No se pudo obtener GPS: ${(e as Error).message}`);
    } finally {
      setCapturing(false);
    }
  };

  const applyManualCoords = () => {
    const lat = Number(manualLat);
    const lon = Number(manualLon);
    const elev = Number(manualElev) || 0;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      setCaptureMsg('Ingresa Latitud y Longitud válidas en grados decimales.');
      return;
    }
    const utm = latLonToUtm(lat, lon);
    setPoint({
      id: point?.id || `pt-${Date.now()}`,
      index: 1,
      label: `Centro ${name}`,
      timestamp: new Date().toLocaleTimeString('es-MX', { hour12: false }),
      lat,
      lon,
      elevation: elev,
      accuracy: point?.accuracy ?? 3.0,
      utmE: Math.round(utm.utmE * 1000) / 1000,
      utmN: Math.round(utm.utmN * 1000) / 1000,
      utmZone: utm.utmZone,
      satellitesUsed: point?.satellitesUsed ?? null,
      satellitesVisible: point?.satellitesVisible ?? null,
      constellations: point?.constellations || 'Edición manual',
      hdop: point?.hdop ?? null,
      qualityLabel: point?.qualityLabel || 'BUENA',
      compassAzimuth: wingsAzimuth,
      isBreakVertex: false,
      note: 'Coordenada editada manualmente',
      capturedBy: project.gpsResponsible || 'Campo',
      deviceLabel: project.deviceLabel || 'Móvil',
      samplesAveraged: 1,
    });
    setCaptureMsg('');
  };

  const handlePhoto = async () => {
    const ph = await takeFieldPhoto(`${name} · Evidencia ${photos.length + 1}`);
    if (ph) setPhotos((prev) => [...prev, ph]);
  };

  const handleSave = () => {
    if (!point) {
      setCaptureMsg('Primero captura la coordenada del centro del SEV (o ingrésala manualmente).');
      return;
    }
    const now = new Date().toISOString();
    onSave({
      id: existing?.id || `sev-${Date.now()}`,
      name: name.trim() || `SEV-${defaultNum}`,
      locality: locality.trim(),
      equipment,
      powerSource,
      arrayType,
      wingsAzimuth,
      ab2Min,
      ab2Max,
      mnOverlaps,
      wingsCondition,
      wingsDetail,
      slope,
      surfaceType,
      surfaceDetails,
      wateredElectrodes,
      interference,
      interferenceLocation,
      correctionNotes,
      generalNotes,
      linkedCross,
      point,
      photos,
      status: 'completado',
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    });
  };

  return (
    <div className="fixed inset-0 z-[1200] bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-[#F6F4EF] w-full max-w-lg max-h-[92vh] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="bg-[#914824] text-white px-4 py-3 flex items-center justify-between">
          <div>
            <h2 className="font-bold text-base leading-tight">
              {existing ? `Editar ${existing.name}` : 'Nuevo Sondeo Eléctrico Vertical (SEV)'}
            </h2>
            <p className="text-xs text-white/85">Parámetros eléctricos, geometría de alas y centro GPS · Distancia: NA</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-3.5 text-sm">
          {/* Center GPS Capture */}
          <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/45 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-[#575756]">1. Centro del SEV (Punto M-N)</span>
              {point && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#4D7F34]/15 text-[#4D7F34]">
                  ±{point.accuracy} m · {point.qualityLabel}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={capturing}
                onClick={() => handleCaptureGps(10)}
                className="py-2.5 px-3 rounded-xl bg-[#4D7F34] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow active:scale-95"
              >
                <Crosshair className="w-4 h-4" /> Promediar 10 s (Rec.)
              </button>
              <button
                type="button"
                disabled={capturing}
                onClick={() => handleCaptureGps(1)}
                className="py-2.5 px-3 rounded-xl bg-[#f7f1ea] border border-[#4D7F34] text-[#4D7F34] font-bold text-xs active:scale-95"
              >
                Lectura rápida (1 toque)
              </button>
            </div>

            {captureMsg && <p className="text-xs font-semibold text-[#914824]">{captureMsg}</p>}

            {point && (
              <div className="bg-[#f7f1ea] rounded-lg p-2 font-mono text-[11px] text-[#2B2D2A] grid grid-cols-2 gap-1">
                <div>UTM {point.utmZone}: {point.utmE.toFixed(2)}E</div>
                <div>{point.utmN.toFixed(2)}N</div>
                <div>Lat: {point.lat.toFixed(6)}</div>
                <div>Lon: {point.lon.toFixed(6)} · Z {point.elevation} m</div>
              </div>
            )}

            <details className="text-xs">
              <summary className="cursor-pointer font-semibold text-[#575756]">
                Ingresar o editar coordenada manualmente
              </summary>
              <div className="grid grid-cols-3 gap-1.5 mt-2">
                <input
                  type="number"
                  step="any"
                  value={manualLat}
                  onChange={(e) => setManualLat(e.target.value)}
                  placeholder="Latitud"
                  className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs"
                />
                <input
                  type="number"
                  step="any"
                  value={manualLon}
                  onChange={(e) => setManualLon(e.target.value)}
                  placeholder="Longitud"
                  className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs"
                />
                <input
                  type="number"
                  step="any"
                  value={manualElev}
                  onChange={(e) => setManualElev(e.target.value)}
                  placeholder="Elev (m)"
                  className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={applyManualCoords}
                className="mt-1.5 px-3 py-1 rounded-lg bg-stone-700 text-white text-xs font-bold"
              >
                Aplicar coordenada
              </button>
            </details>
          </div>

          {/* Identification & Equipment */}
          <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/45 space-y-2.5">
            <div className="text-xs font-bold uppercase text-[#575756]">2. Identificación y Arreglo</div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-[#575756]">ID del SEV *</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#575756]">Localidad / Predio</label>
                <input
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  placeholder="Ej. Ejido Norte"
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-[#575756]">Arreglo</label>
                <select
                  value={arrayType}
                  onChange={(e) => setArrayType(e.target.value as (typeof SEV_ARRAYS)[number])}
                  className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs bg-[#F6F4EF] font-semibold"
                >
                  {SEV_ARRAYS.map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#575756]">Equipo</label>
                <input
                  value={equipment}
                  onChange={(e) => setEquipment(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#575756]">Fuente</label>
                <input
                  value={powerSource}
                  onChange={(e) => setPowerSource(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-[#575756] flex items-center justify-between">
                  <span className="flex items-center gap-0.5"><Compass className="w-3 h-3" /> Az. Alas (°)</span>
                  <button
                    type="button"
                    onClick={() =>
                      readCompassHeading()
                        .then((deg) => setWingsAzimuth(deg))
                        .catch((e) => setCaptureMsg((e as Error).message))
                    }
                    className="text-[10px] font-bold text-[#914824] underline"
                  >
                    Brújula
                  </button>
                </label>
                <NumericInput
                  value={wingsAzimuth}
                  min={0}
                  max={360}
                  allowEmpty={true}
                  onChange={(v) => setWingsAzimuth(v ?? 0)}
                  placeholder="90"
                  className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs font-mono bg-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#575756]">AB/2 Mín (m)</label>
                <NumericInput
                  value={ab2Min}
                  min={0}
                  allowEmpty={true}
                  onChange={(v) => setAb2Min(v ?? 0)}
                  placeholder="1.5"
                  className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs font-mono bg-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#575756]">AB/2 Máx (m)</label>
                <NumericInput
                  value={ab2Max}
                  min={0}
                  allowEmpty={true}
                  onChange={(v) => setAb2Max(v ?? 0)}
                  placeholder="200"
                  className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs font-mono bg-white"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#575756]">Secuencia de empalmes MN y AB/2</label>
              <input
                value={mnOverlaps}
                onChange={(e) => setMnOverlaps(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-[#575756]">Condición de alas A–B</label>
                <select
                  value={wingsCondition}
                  onChange={(e) => setWingsCondition(e.target.value as SevRecord['wingsCondition'])}
                  className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs bg-[#F6F4EF]"
                >
                  <option value="Rectas">Rectas</option>
                  <option value="Desviación en Ala A">Desviación en Ala A</option>
                  <option value="Desviación en Ala B">Desviación en Ala B</option>
                  <option value="Acortamiento por límite">Acortamiento por límite</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#575756]">Pendiente / Topografía</label>
                <select
                  value={slope}
                  onChange={(e) => setSlope(e.target.value as SevRecord['slope'])}
                  className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs bg-[#F6F4EF]"
                >
                  <option value="Plano">Plano</option>
                  <option value="Suave (< 10°)">Suave (&lt; 10°)</option>
                  <option value="Moderada (10–20°)">Moderada (10–20°)</option>
                  <option value="Irregular / Talud">Irregular / Talud</option>
                </select>
              </div>
            </div>

            {wingsCondition !== 'Rectas' && (
              <input
                value={wingsDetail}
                onChange={(e) => setWingsDetail(e.target.value)}
                placeholder="Detalle de desviación o acortamiento (ej. Ala B giró 15° a AB/2=120 m)"
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs"
              />
            )}
          </div>

          {/* Terrain, Interference & Correction Notes */}
          <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/45 space-y-2.5">
            <div className="text-xs font-bold uppercase text-[#575756]">3. Terreno, Interferencias y Corrección</div>
            <div className="grid grid-cols-3 gap-1.5">
              {Object.keys(SURFACE_OPTIONS).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setSurfaceType(st);
                    setSurfaceDetails([]);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold border ${
                    surfaceType === st ? 'bg-[#4D7F34] text-white border-[#4D7F34]' : 'bg-[#F6F4EF] border-stone-300'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1">
              {(SURFACE_OPTIONS[surfaceType] || []).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => toggleArr(surfaceDetails, opt, setSurfaceDetails)}
                  className={`px-2 py-1 rounded-full text-[11px] font-semibold border ${
                    surfaceDetails.includes(opt)
                      ? 'bg-[#914824] text-white border-[#914824]'
                      : 'bg-[#f7f1ea] text-[#575756] border-[#C7A07C]/60'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={wateredElectrodes}
                onChange={(e) => setWateredElectrodes(e.target.checked)}
                className="w-4 h-4 accent-[#4D7F34]"
              />
              Se humedecieron electrodos A-B / M-N para mejorar contacto
            </label>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={interference}
                onChange={(e) => setInterference(e.target.value)}
                className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs bg-[#F6F4EF]"
              >
                {EM_INTERFERENCE_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <input
                value={interferenceLocation}
                onChange={(e) => setInterferenceLocation(e.target.value)}
                placeholder="Distancia / Ala afectada"
                className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs"
              />
            </div>

            <div>
              <div className="text-[11px] font-bold text-[#575756] mb-1">Consideraciones para inversión / corrección</div>
              <div className="flex flex-wrap gap-1">
                {SEV_CORRECTIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleArr(correctionNotes, c, setCorrectionNotes)}
                    className={`px-2 py-1 rounded-full text-[11px] font-semibold border ${
                      correctionNotes.includes(c)
                        ? 'bg-[#4D7F34] text-white border-[#4D7F34]'
                        : 'bg-white text-[#575756] border-stone-300'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <input
              value={linkedCross}
              onChange={(e) => setLinkedCross(e.target.value)}
              placeholder="Cruce con tendido / pozo de referencia (opcional)"
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs"
            />
            <textarea
              rows={2}
              value={generalNotes}
              onChange={(e) => setGeneralNotes(e.target.value)}
              placeholder="Observaciones adicionales para el procesado e informe..."
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs bg-[#F6F4EF]"
            />
          </div>

          {/* Photos */}
          <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/45 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-[#575756]">4. Fotografías del SEV ({photos.length})</span>
              <button
                type="button"
                onClick={handlePhoto}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#914824] text-white text-xs font-bold"
              >
                <Camera className="w-3.5 h-3.5" /> Agregar Foto
              </button>
            </div>
            {photos.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {photos.map((ph) => (
                  <div key={ph.id} className="relative rounded-lg overflow-hidden aspect-square border border-stone-200">
                    <img src={ph.kmzDataUrl} alt={ph.caption} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setPhotos((prev) => prev.filter((x) => x.id !== ph.id))}
                      className="absolute top-1 right-1 bg-black/65 text-white p-1 rounded-full"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="p-3 bg-white border-t border-stone-200 flex gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl border border-stone-300 font-bold text-sm text-[#575756]">
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex-1 py-2.5 rounded-xl bg-[#4D7F34] text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow"
          >
            <CheckCircle2 className="w-4 h-4" /> Guardar SEV
          </button>
        </div>
      </div>
    </div>
  );
};

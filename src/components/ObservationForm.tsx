import React, { useState } from 'react';
import { X, Crosshair, Camera, Trash2, CheckCircle2 } from 'lucide-react';
import {
  EM_INTERFERENCE_TYPES,
  GeoProject,
  GnssSnapshot,
  PhotoRecord,
  PointObservation,
  RawPoint,
  SURFACE_OPTIONS,
} from '../types';
import { evaluateQuality, latLonToUtm } from '../lib/geodesy';
import { captureAveragedFix, captureSingleFix, takeFieldPhoto } from '../lib/gnss';

interface Props {
  project: GeoProject;
  existing?: PointObservation | null;
  gnss: GnssSnapshot;
  onSave: (obs: PointObservation) => void;
  onClose: () => void;
}

const CATEGORIES: PointObservation['category'][] = [
  'Observación Geológica',
  'Pozo / Noria',
  'Interferencia EM',
  'Punto de Interés',
];

export const ObservationForm: React.FC<Props> = ({ project, existing, gnss, onSave, onClose }) => {
  const defaultNum = project.observations.length + 1;
  const [category, setCategory] = useState<PointObservation['category']>(existing?.category || 'Observación Geológica');
  const [name, setName] = useState(existing?.name || `OBS-${defaultNum}`);
  const [locality, setLocality] = useState(existing?.locality || '');
  const [lithology, setLithology] = useState(existing?.lithology || '');
  const [surfaceType, setSurfaceType] = useState(existing?.surfaceType || 'Roca');
  const [surfaceDetails, setSurfaceDetails] = useState<string[]>(existing?.surfaceDetails || []);
  const [interference, setInterference] = useState(existing?.interference || 'Ninguna');
  const [notes, setNotes] = useState(existing?.notes || '');
  const [photos, setPhotos] = useState<PhotoRecord[]>(existing?.photos || []);
  const [point, setPoint] = useState<RawPoint | null>(existing?.point || null);
  const [capturing, setCapturing] = useState(false);
  const [msg, setMsg] = useState('');
  const [manualLat, setManualLat] = useState(existing?.point ? String(existing.point.lat) : '');
  const [manualLon, setManualLon] = useState(existing?.point ? String(existing.point.lon) : '');
  const [manualElev, setManualElev] = useState(existing?.point ? String(existing.point.elevation) : '0');

  const handleCapture = async (avgSeconds: number) => {
    setCapturing(true);
    setMsg(avgSeconds > 1 ? `Promediando ${avgSeconds} s...` : 'Obteniendo GPS...');
    try {
      const fix =
        avgSeconds > 1
          ? await captureAveragedFix(avgSeconds, (rem, cnt) => setMsg(`Promediando... ${rem} s (${cnt} lecturas)`))
          : { ...(await captureSingleFix()), samples: 1 };
      const utm = latLonToUtm(fix.lat, fix.lon);
      const q = evaluateQuality(fix.accuracy, gnss.source === 'android-native' ? gnss.usedCount : null, gnss.hdop);
      const rp: RawPoint = {
        id: `obspt-${Date.now()}`,
        index: 1,
        label: name,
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
        isBreakVertex: false,
        note: notes,
        capturedBy: project.gpsResponsible || 'Campo',
        deviceLabel: project.deviceLabel || 'Móvil',
        samplesAveraged: fix.samples,
      };
      setPoint(rp);
      setManualLat(fix.lat.toFixed(7));
      setManualLon(fix.lon.toFixed(7));
      setManualElev(String(rp.elevation));
      setMsg('');
    } catch (e) {
      setMsg(`Error GPS: ${(e as Error).message}`);
    } finally {
      setCapturing(false);
    }
  };

  const applyManual = () => {
    const lat = Number(manualLat);
    const lon = Number(manualLon);
    const elev = Number(manualElev) || 0;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      setMsg('Coordenadas inválidas.');
      return;
    }
    const utm = latLonToUtm(lat, lon);
    setPoint({
      id: point?.id || `obspt-${Date.now()}`,
      index: 1,
      label: name,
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
      constellations: 'Edición manual',
      hdop: null,
      qualityLabel: 'BUENA',
      compassAzimuth: null,
      isBreakVertex: false,
      note: notes,
      capturedBy: project.gpsResponsible || 'Campo',
      deviceLabel: project.deviceLabel || 'Móvil',
      samplesAveraged: 1,
    });
    setMsg('');
  };

  const handlePhoto = async () => {
    const ph = await takeFieldPhoto(`${name} · Foto ${photos.length + 1}`);
    if (ph) setPhotos((prev) => [...prev, ph]);
  };

  const handleSave = () => {
    if (!point) {
      setMsg('Captura o ingresa la coordenada del punto.');
      return;
    }
    const now = new Date().toISOString();
    onSave({
      id: existing?.id || `obs-${Date.now()}`,
      category,
      name: name.trim() || `OBS-${defaultNum}`,
      locality: locality.trim(),
      lithology: lithology.trim(),
      surfaceType,
      surfaceDetails,
      interference,
      notes: notes.trim(),
      point,
      photos,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    });
  };

  return (
    <div className="fixed inset-0 z-[1200] bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-[#F6F4EF] w-full max-w-lg max-h-[90vh] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="bg-[#575756] text-white px-4 py-3 flex items-center justify-between">
          <div>
            <h2 className="font-bold text-base leading-tight">
              {existing ? `Editar ${existing.name}` : 'Nueva Observación / Pozo / Punto'}
            </h2>
            <p className="text-xs text-white/85">Capa independiente del proyecto · Distancia: NA</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-3.5 text-sm">
          <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/45 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-[#575756]">Coordenada GPS</span>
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
                onClick={() => handleCapture(5)}
                className="py-2.5 px-3 rounded-xl bg-[#4D7F34] text-white font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Crosshair className="w-4 h-4" /> Promediar 5 s
              </button>
              <button
                type="button"
                disabled={capturing}
                onClick={() => handleCapture(1)}
                className="py-2.5 px-3 rounded-xl bg-[#f7f1ea] border border-[#4D7F34] text-[#4D7F34] font-bold text-xs"
              >
                1 toque
              </button>
            </div>
            {msg && <p className="text-xs font-semibold text-[#914824]">{msg}</p>}
            {point && (
              <div className="bg-[#f7f1ea] rounded-lg p-2 font-mono text-[11px] grid grid-cols-2 gap-1">
                <div>UTM {point.utmZone}: {point.utmE.toFixed(2)}E</div>
                <div>{point.utmN.toFixed(2)}N</div>
                <div>Lat: {point.lat.toFixed(6)}</div>
                <div>Lon: {point.lon.toFixed(6)} · Z {point.elevation} m</div>
              </div>
            )}
            <details className="text-xs">
              <summary className="cursor-pointer font-semibold text-[#575756]">Edición manual de coordenadas</summary>
              <div className="grid grid-cols-3 gap-1.5 mt-2">
                <input type="number" step="any" value={manualLat} onChange={(e) => setManualLat(e.target.value)} placeholder="Lat" className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs" />
                <input type="number" step="any" value={manualLon} onChange={(e) => setManualLon(e.target.value)} placeholder="Lon" className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs" />
                <input type="number" step="any" value={manualElev} onChange={(e) => setManualElev(e.target.value)} placeholder="Z (m)" className="rounded-lg border border-stone-300 px-2 py-1.5 text-xs" />
              </div>
              <button type="button" onClick={applyManual} className="mt-1.5 px-3 py-1 rounded-lg bg-stone-700 text-white text-xs font-bold">
                Aplicar
              </button>
            </details>
          </div>

          <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/45 space-y-2.5">
            <div className="grid grid-cols-2 gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategory(cat);
                    if (!existing) {
                      const pref = cat.startsWith('Pozo') ? 'POZO' : cat.startsWith('Interferencia') ? 'EM' : 'GEO';
                      setName(`${pref}-${defaultNum}`);
                    }
                  }}
                  className={`py-2 px-2 rounded-lg text-xs font-bold border ${
                    category === cat ? 'bg-[#4D7F34] text-white border-[#4D7F34]' : 'bg-[#F6F4EF] border-stone-300'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-[#575756]">Clave / ID</label>
                <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm font-bold" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#575756]">Localidad / Referencia</label>
                <input value={locality} onChange={(e) => setLocality(e.target.value)} placeholder="Opcional" className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm" />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#575756]">Litología / Unidad geológica / Datos de pozo</label>
              <input
                value={lithology}
                onChange={(e) => setLithology(e.target.value)}
                placeholder="Ej. Caliza fracturada, Nivel estático 32 m, Toba riolítica..."
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-[#575756]">Superficie</label>
                <select
                  value={surfaceType}
                  onChange={(e) => {
                    setSurfaceType(e.target.value);
                    setSurfaceDetails([]);
                  }}
                  className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs bg-[#F6F4EF]"
                >
                  {Object.keys(SURFACE_OPTIONS).map((k) => (
                    <option key={k} value={k}>{k}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#575756]">Interferencia EM</label>
                <select value={interference} onChange={(e) => setInterference(e.target.value)} className="w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs bg-[#F6F4EF]">
                  {EM_INTERFERENCE_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>

            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Descripción detallada de la observación..."
              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs bg-[#F6F4EF]"
            />
          </div>

          <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/45 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-[#575756]">Fotografías ({photos.length})</span>
              <button type="button" onClick={handlePhoto} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#914824] text-white text-xs font-bold">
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
          <button type="button" onClick={handleSave} className="flex-1 py-2.5 rounded-xl bg-[#4D7F34] text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow">
            <CheckCircle2 className="w-4 h-4" /> Guardar Observación
          </button>
        </div>
      </div>
    </div>
  );
};

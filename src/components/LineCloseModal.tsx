import React, { useState } from 'react';
import { X, Camera, CheckCircle2, Trash2, AlertTriangle, Droplets } from 'lucide-react';
import { EM_INTERFERENCE_TYPES, PhotoRecord, SURFACE_OPTIONS, SurveyLine } from '../types';
import { takeFieldPhoto } from '../lib/gnss';

interface Props {
  line: SurveyLine;
  onSave: (updated: SurveyLine) => void;
  onClose: () => void;
}

export const LineCloseModal: React.FC<Props> = ({ line, onSave, onClose }) => {
  const [surfaceType, setSurfaceType] = useState(line.surfaceType || 'Suelo');
  const [surfaceDetails, setSurfaceDetails] = useState<string[]>(line.surfaceDetails || []);
  const [wateredElectrodes, setWateredElectrodes] = useState<boolean>(line.wateredElectrodes || false);
  const [emInterferenceType, setEmInterferenceType] = useState(line.emInterferenceType || 'Ninguna');
  const [emInterferenceLocation, setEmInterferenceLocation] = useState(line.emInterferenceLocation || '');
  const [generalNotes, setGeneralNotes] = useState(line.generalNotes || '');
  const [photos, setPhotos] = useState<PhotoRecord[]>(line.photos || []);
  const [takingPhoto, setTakingPhoto] = useState(false);

  const toggleDetail = (d: string) => {
    setSurfaceDetails((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  };

  const handlePhoto = async () => {
    setTakingPhoto(true);
    try {
      const ph = await takeFieldPhoto(`${line.name} · Evidencia ${photos.length + 1}`);
      if (ph) setPhotos((prev) => [...prev, ph]);
    } finally {
      setTakingPhoto(false);
    }
  };

  const handleConfirm = (markCompleted: boolean) => {
    onSave({
      ...line,
      surfaceType,
      surfaceDetails,
      wateredElectrodes,
      emInterferenceType,
      emInterferenceLocation: emInterferenceType === 'Ninguna' ? '' : emInterferenceLocation,
      generalNotes,
      photos,
      status: markCompleted ? 'completado' : line.status,
      updatedAt: new Date().toISOString(),
    });
  };

  const subOpts = SURFACE_OPTIONS[surfaceType] || [];

  return (
    <div className="fixed inset-0 z-[1200] bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-[#F6F4EF] w-full max-w-lg max-h-[90vh] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="bg-[#4D7F34] text-white px-4 py-3 flex items-center justify-between">
          <div>
            <h2 className="font-bold text-base leading-tight">Ficha de Condiciones · {line.name}</h2>
            <p className="text-xs text-white/85">Registro único por tendido (terreno, interferencias y fotografías)</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-4">
          {/* Surface Type */}
          <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/40 space-y-2.5">
            <label className="text-xs font-bold uppercase tracking-wide text-[#575756] block">
              Tipo de superficie / sustrato
            </label>
            <div className="grid grid-cols-3 gap-2">
              {Object.keys(SURFACE_OPTIONS).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setSurfaceType(st);
                    setSurfaceDetails([]);
                  }}
                  className={`py-2 px-2 rounded-lg text-xs font-bold border transition ${
                    surfaceType === st
                      ? 'bg-[#4D7F34] text-white border-[#4D7F34]'
                      : 'bg-[#F6F4EF] text-[#2B2D2A] border-stone-300'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {subOpts.map((opt) => {
                const active = surfaceDetails.includes(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => toggleDetail(opt)}
                    className={`px-2.5 py-1.5 rounded-full text-xs font-semibold border transition ${
                      active
                        ? 'bg-[#914824] text-white border-[#914824]'
                        : 'bg-[#f7f1ea] text-[#575756] border-[#C7A07C]/60'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            <label className="flex items-center gap-2 pt-2 border-t border-stone-100 text-xs font-semibold text-[#2B2D2A] cursor-pointer">
              <input
                type="checkbox"
                checked={wateredElectrodes}
                onChange={(e) => setWateredElectrodes(e.target.checked)}
                className="w-4 h-4 accent-[#4D7F34]"
              />
              <Droplets className="w-4 h-4 text-sky-600" />
              Electrodos humedecidos / contacto verificado (control de static shift)
            </label>
          </div>

          {/* EM Interference */}
          <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/40 space-y-2.5">
            <label className="text-xs font-bold uppercase tracking-wide text-[#575756] flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-[#914824]" /> Interferencia electromagnética / física
            </label>
            <select
              value={emInterferenceType}
              onChange={(e) => setEmInterferenceType(e.target.value)}
              className="w-full rounded-lg border border-stone-300 bg-[#F6F4EF] px-3 py-2 text-sm font-medium"
            >
              {EM_INTERFERENCE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            {emInterferenceType !== 'Ninguna' && (
              <div>
                <label className="text-[11px] font-semibold text-[#575756] block mb-1">
                  ¿En qué electrodo / punto se ubica? (ej. E-5, P-4 o 0+10 m)
                </label>
                <input
                  type="text"
                  value={emInterferenceLocation}
                  onChange={(e) => setEmInterferenceLocation(e.target.value)}
                  placeholder="Ej. E-5 / P-4 cerca de transformador"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm bg-white"
                />
              </div>
            )}
          </div>

          {/* General Notes */}
          <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/40 space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wide text-[#575756] block">
              Observaciones generales para gabinete
            </label>
            <textarea
              rows={2}
              value={generalNotes}
              onChange={(e) => setGeneralNotes(e.target.value)}
              placeholder="Litología superficial, cambios de pendiente, accesos o notas del tendido..."
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm bg-[#F6F4EF]"
            />
          </div>

          {/* Photos */}
          <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/40 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-bold uppercase tracking-wide text-[#575756]">
                  Fotografías del tendido ({photos.length})
                </div>
                <p className="text-[11px] text-[#575756]">
                  El original en calidad completa se guarda en tu galería; en el KMZ se integra una copia optimizada.
                </p>
              </div>
              <button
                type="button"
                disabled={takingPhoto}
                onClick={handlePhoto}
                className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#914824] text-white text-xs font-bold shadow-sm active:scale-95"
              >
                <Camera className="w-4 h-4" />
                {takingPhoto ? 'Abriendo...' : 'Agregar Foto'}
              </button>
            </div>

            {photos.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {photos.map((ph) => (
                  <div key={ph.id} className="relative rounded-lg overflow-hidden border border-stone-200 aspect-square bg-stone-100">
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
          <button
            type="button"
            onClick={() => handleConfirm(false)}
            className="flex-1 py-2.5 rounded-xl border border-[#4D7F34] text-[#4D7F34] font-bold text-sm"
          >
            Guardar sin cerrar
          </button>
          <button
            type="button"
            onClick={() => handleConfirm(true)}
            className="flex-1 py-2.5 rounded-xl bg-[#4D7F34] text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow"
          >
            <CheckCircle2 className="w-4 h-4" /> Finalizar Tendido
          </button>
        </div>
      </div>
    </div>
  );
};

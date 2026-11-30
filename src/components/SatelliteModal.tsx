import React from 'react';
import { X, Satellite, Info, Radio } from 'lucide-react';
import { GnssSnapshot } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  gnss: GnssSnapshot;
  liveAccuracy: number | null;
}

const CONSTELLATION_GUIDE = [
  {
    name: 'GPS (NAVSTAR)',
    country: 'Estados Unidos',
    code: 'GPS',
    color: '#2563eb',
    desc: 'Constelación base de 31 satélites operativos. Alta estabilidad en campo abierto y referencia estándar en equipos topográficos.',
  },
  {
    name: 'GLONASS',
    country: 'Rusia',
    code: 'GLONASS',
    color: '#dc2626',
    desc: '24 satélites en órbitas inclinadas. Mejora la geometría satelital (HDOP) cuando hay vegetación, cañadas o edificios.',
  },
  {
    name: 'Galileo',
    country: 'Unión Europea',
    code: 'Galileo',
    color: '#4D7F34',
    desc: 'Sistema civil de alta precisión con relojes atómicos de última generación. Reduce el error de posición en zonas complejas.',
  },
  {
    name: 'BeiDou (BDS)',
    country: 'China',
    code: 'BeiDou',
    color: '#d97706',
    desc: 'Constelación global de amplia cobertura. Aporta satélites adicionales a gran ángulo de elevación para fijar señal más rápido.',
  },
  {
    name: 'QZSS / SBAS',
    country: 'Aumentación Regional',
    code: 'QZSS',
    color: '#7c3aed',
    desc: 'Satélites complementarios y de corrección diferencial atmosférica (WAAS/SBAS) que refinan la estabilidad vertical y horizontal.',
  },
];

export const SatelliteModal: React.FC<Props> = ({ open, onClose, gnss, liveAccuracy }) => {
  if (!open) return null;

  const grouped: Record<string, { total: number; used: number }> = {};
  gnss.satellites.forEach((s) => {
    if (!grouped[s.constellation]) grouped[s.constellation] = { total: 0, used: 0 };
    grouped[s.constellation].total++;
    if (s.usedInFix) grouped[s.constellation].used++;
  });

  return (
    <div className="fixed inset-0 z-[1200] bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-[#F6F4EF] w-full max-w-lg max-h-[88vh] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="bg-[#4D7F34] text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Satellite className="w-5 h-5" />
            <div>
              <h2 className="font-bold text-base leading-tight">Monitor y Base de Datos Satelital</h2>
              <p className="text-xs text-white/85">Constelaciones GNSS en vista y calidad de señal</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 space-y-4">
          {/* Live Telemetry Summary */}
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/40 text-center">
              <div className="text-[11px] uppercase tracking-wide text-[#575756] font-semibold">En uso / Vista</div>
              <div className="text-xl font-extrabold text-[#4D7F34]">
                {gnss.source === 'android-native' ? `${gnss.usedCount} / ${gnss.visibleCount}` : 'Auto'}
              </div>
            </div>
            <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/40 text-center">
              <div className="text-[11px] uppercase tracking-wide text-[#575756] font-semibold">HDOP</div>
              <div className="text-xl font-extrabold text-[#914824]">
                {gnss.hdop ? gnss.hdop.toFixed(2) : '—'}
              </div>
            </div>
            <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/40 text-center">
              <div className="text-[11px] uppercase tracking-wide text-[#575756] font-semibold">Precisión</div>
              <div className="text-xl font-extrabold text-[#2B2D2A]">
                {liveAccuracy !== null ? `±${liveAccuracy.toFixed(1)} m` : '—'}
              </div>
            </div>
          </div>

          {/* Active Satellites Table (Android native) */}
          <div className="bg-white rounded-xl p-3 border border-[#C7A07C]/40">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#575756] flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-[#4D7F34]" /> Satélites detectados en este momento
              </h3>
              <span className="text-[11px] font-semibold text-[#4D7F34]">{gnss.constellationSummary}</span>
            </div>

            {gnss.satellites.length > 0 ? (
              <div className="max-h-48 overflow-y-auto divide-y divide-stone-100 text-xs">
                {gnss.satellites.slice(0, 32).map((s, idx) => (
                  <div key={`${s.constellation}-${s.svid}-${idx}`} className="py-1.5 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full ${s.usedInFix ? 'bg-[#4D7F34]' : 'bg-stone-300'}`}
                        title={s.usedInFix ? 'Usado en cálculo' : 'Solo visible'}
                      />
                      <span className="font-bold text-[#2B2D2A]">{s.constellation}</span>
                      <span className="text-[#575756]">PRN {s.svid}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-[11px] text-[#575756]">
                      <span>Elev {Math.round(s.elevationDeg)}°</span>
                      <span>Az {Math.round(s.azimuthDeg)}°</span>
                      <span className={`font-bold ${s.cn0DbHz >= 30 ? 'text-[#4D7F34]' : s.cn0DbHz >= 20 ? 'text-amber-600' : 'text-red-600'}`}>
                        {s.cn0DbHz.toFixed(0)} dB
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#575756] leading-relaxed">
                {gnss.source === 'android-native'
                  ? 'Esperando señal satelital. Al aire libre la fijación inicial tarda de 5 a 20 segundos.'
                  : 'En navegador web / iOS el sistema operativo entrega la posición combinada Multi-GNSS sin exponer la lista individual de satélites. En Android se despliegan en tiempo real todos los satélites y su HDOP.'}
              </p>
            )}
          </div>

          {/* Quality Thresholds Reference */}
          <div className="bg-[#f7f1ea] rounded-xl p-3 border border-[#C7A07C]/50 text-xs space-y-1.5">
            <div className="font-bold text-[#914824] flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5" /> Semáforo de Calidad en Campo
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <div className="bg-white rounded-lg px-2 py-1 border-l-4 border-[#4D7F34]">
                <span className="font-bold text-[#4D7F34]">EXCELENTE:</span> ≤ 3.5 m · ≥ 12 sat · HDOP ≤ 1.1
              </div>
              <div className="bg-white rounded-lg px-2 py-1 border-l-4 border-sky-600">
                <span className="font-bold text-sky-700">BUENA:</span> ≤ 7.0 m · ≥ 8 sat · HDOP ≤ 1.8
              </div>
              <div className="bg-white rounded-lg px-2 py-1 border-l-4 border-amber-500">
                <span className="font-bold text-amber-700">MEDIA:</span> ≤ 12 m · promediar 5–10 s
              </div>
              <div className="bg-white rounded-lg px-2 py-1 border-l-4 border-red-600">
                <span className="font-bold text-red-700">BAJA:</span> &gt; 12 m · esperar mejor señal
              </div>
            </div>
          </div>

          {/* Educational Constellation Database */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#575756]">
              Guía de Constelaciones Satelitales
            </h3>
            {CONSTELLATION_GUIDE.map((c) => {
              const stat = grouped[c.code];
              return (
                <div key={c.code} className="bg-white rounded-xl p-3 border border-[#C7A07C]/35">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                      <span className="font-bold text-sm text-[#2B2D2A]">{c.name}</span>
                      <span className="text-[11px] text-[#575756]">({c.country})</span>
                    </div>
                    {stat && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#4D7F34]/12 text-[#4D7F34]">
                        {stat.used}/{stat.total} activos
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#575756] mt-1 leading-relaxed">{c.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

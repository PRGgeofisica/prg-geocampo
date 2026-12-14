import React, { useState } from 'react';
import { X, BookOpen, Search, ChevronDown, ChevronUp } from 'lucide-react';
import { APP_VERSION } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
}

interface Section {
  id: string;
  title: string;
  tag: string;
  bullets: string[];
  tip?: string;
}

const MANUAL_SECTIONS: Section[] = [
  {
    id: 'flujo',
    title: '1. Flujo de trabajo en 4 pasos',
    tag: 'Inicio',
    bullets: [
      'Paso 1 (Proyecto): la app siempre abre aquí. Para crear un proyecto nuevo es obligatorio escribir el Nombre del proyecto y el Responsable de GPS, y pulsar «Crear y guardar proyecto». También puedes abrir un proyecto existente desde la lista.',
      'Paso 2 (Captura): crea un Tendido (TEMFN, TRE, Sísmica o GPR), SEV u Observación; captura puntos y cierra el tendido con sus condiciones y fotos.',
      'Paso 3 (Mapa y Ajuste): visualiza el mapa (Satélite / Curvas / Relieve) junto con los controles de azimut, brújula, elevación Z y perfil topográfico.',
      'Paso 4 (Exportar): elige Completo (Excel + KMZ) o Ligero (Excel + KML) y pulsa Compartir, o transfiere el proyecto a otro teléfono por Bluetooth.',
    ],
  },
  {
    id: 'clave',
    title: '2. Clave oficial y Áreas de P&RG',
    tag: 'Proyecto',
    bullets: [
      'La clave del proyecto se genera automáticamente con el formato AAAAMM_PRG-AREA_Nombre (sin acentos, sin espacios y sin el símbolo &).',
      'Incluye las 13 áreas oficiales: EG, EM, EA (Exploración), IG, IM (Ing. de Suelos), IC, IP (Ing. Ambiental), GA, GO, GP (Gestión de Riesgos), CC (Consultoría), RG (Renta) y VG (Venta).',
      'Todos los tendidos, SEV y observaciones agregados durante uno o varios días quedan agrupados bajo el mismo proyecto.',
    ],
  },
  {
    id: 'modos',
    title: '3. Tendidos cortos, largos y quiebres',
    tag: 'Captura',
    bullets: [
      'Tendido corto (longitud ≤ 50 m): la dispersión natural del GPS (5–15 m) puede superar la apertura de 1–2 m. Se sugiere capturar 2 extremos (Inicio y Fin) o 1 punto Ancla + Azimut para generar todos los electrodos exactos.',
      'Tendido mediano / largo (> 50 m): captura punto por punto y aplica Regresión PCA ponderada por satélites y HDOP.',
      'Tendidos con desviación o quiebre: activa «Marcar quiebre» exactamente en el electrodo o geófono donde cambia el rumbo por topografía o cercas. La app corrige por tramos conservando el ángulo real para futuras perforaciones.',
      'Puedes reabrir cualquier tendido, SEV u observación cerrada para agregar más puntos o corregir coordenadas.',
    ],
    tip: 'Promediar 5 s o 10 s en los extremos del tendido reduce significativamente el error de anclaje.',
  },
  {
    id: 'temfn',
    title: '4. Convención TEMFN (AIDU ADMT 500AX-16D)',
    tag: 'TEMFN',
    bullets: [
      'Modalidad Arreglo de electrodos: E-n es el electrodo físico (E-1..E-N) y P-n (punto de atribución) se ubica sobre E-(n+1) (10E→8P, 14E→12P, 16E→14P; extremos llevan «—»).',
      'Modalidad Sensor magnético (sin clavar electrodos, p. ej. concreto/asfalto/roca): cada estación se lee de forma independiente y el punto de atribución coincide 1:1 con la estación (E-n = P-n, N estaciones → N puntos PA).',
      'Puedes elegir la modalidad al crear el tendido o cambiarla después en Mapa y Ajuste.',
      'Marca la casilla de electrodos humedecidos cuando se riegue el terreno seco (control de static shift), e indica en qué electrodo (ej. E-5 / P-4) existe interferencia EM.',
    ],
  },
  {
    id: 'equipos',
    title: '5. SEV, Sísmica PASI y Georradar GSSI',
    tag: 'Métodos',
    bullets: [
      'SEV (DDC-8 / CDX-3): registra centro M-N (promediado 10 s), arreglo (Schlumberger, Wenner, Dipolo-Dipolo), azimut de alas, AB/2 mín/máx, empalmes MN, condición de alas, pendiente y consideraciones de corrección. Distancia: NA.',
      'Sísmica (PASI 24 canales · Geófonos 4.5 Hz): selecciona Sísmica, define separación entre geófonos (ej. 2 o 3 m) y canales (24). Los sensores se etiquetan G-1..G-24 con cadenamiento 0+A.',
      'Georradar (GSSI UtilityScan DF · Dual 300/800 MHz): registra el Coeficiente de Permitividad dieléctrica (εr) según el material (asfalto, concreto seco/húmedo, suelo, roca) y calcula automáticamente la velocidad de onda (m/ns), además de calibrar la distancia con el odómetro.',
    ],
  },
  {
    id: 'gnss',
    title: '6. Calidad GNSS, satélites y receptor externo',
    tag: 'GPS',
    bullets: [
      'EXCELENTE: precisión ≤ 3.5 m, ≥ 12 satélites en uso y HDOP ≤ 1.1.',
      'BUENA: precisión ≤ 7.0 m, ≥ 8 satélites y HDOP ≤ 1.8.',
      'MEDIA: precisión ≤ 12 m (conviene promediar 5–10 s).',
      'BAJA: precisión > 12 m (espera unos segundos a cielo abierto o muévete fuera de obstáculos antes de fijar extremos).',
      'Receptor GNSS externo (RTK / submétrico): enlaza el receptor por Bluetooth usando la app puente del fabricante (Android: Ubicación simulada / Mock Location; iPhone: receptor certificado MFi). GeoCampo recibirá las coordenadas de alta precisión automáticamente.',
      'Toca la barra superior de GPS para abrir el Monitor Satelital y ver constelaciones activas (GPS, GLONASS, Galileo, BeiDou, QZSS).',
    ],
  },
  {
    id: 'mapas',
    title: '7. Mapas de relieve, corrección de elevación y capas',
    tag: 'Mapa / Z',
    bullets: [
      'Selector rápido de 4 estilos en Mapa: Satélite (Esri), Curvas y Relieve (OpenTopoMap con cotas), Relieve Sombreado (Esri Shaded Relief para barrancas, taludes y desniveles) y Calles (OSM).',
      'Antes de salir a campo (con Wi-Fi): encuadra el predio, toca Descargar, elige Satélite, Curvas o Relieve y guarda los mosaicos en el teléfono.',
      'Corrección de Elevación (Z) en Ajuste: elige entre Bruta GPS, Tendencia lineal, Suavizado local (3 pts) o Terreno plano, aplica un offset vertical ΔZ o calibra directo a la cota real de un Banco de Nivel (BN).',
      'Capas de gabinete: toca el botón de Capas para cargar polígonos de predio o líneas propuestas en formato .kml, .kmz, .geojson o .gpx.',
    ],
  },
  {
    id: 'proyectos',
    title: '8. Bluetooth y continuidad entre teléfonos (.prgproj)',
    tag: 'Equipo',
    bullets: [
      'Una vez creado el proyecto, el progreso de captura se guarda automáticamente en el teléfono tras cada lectura (si se apaga o cierra la app, al reabrir continúas donde te quedaste).',
      'Envío por Bluetooth: en Exportar toca «Enviar por Bluetooth» para transferir el archivo .prgproj.zip directamente al teléfono de otro compañero.',
      'En el teléfono receptor entra a Proyecto → «Unir Sesiones» para integrar tendidos, puntos faltantes, SEV y observaciones sin duplicar ni sobrescribir registros existentes.',
    ],
  },
  {
    id: 'exportar',
    title: '9. Exportación, fotografías y datos móviles',
    tag: 'Salida',
    bullets: [
      'Entrega para Gabinete: selecciona «Completo (Excel + KMZ con fotos)» cuando tengas Wi-Fi o buena señal, o «Ligero (Excel + KML)» con datos móviles limitados, y pulsa el botón Compartir.',
      'Fotografías: cada foto tomada desde la app conserva su original en resolución completa en la galería del teléfono; en el KMZ se incrusta una copia optimizada.',
      'Excel P&RG (.xlsx): incluye Resumen, Coordenadas Consolidadas, una hoja por tendido, SEV, Observaciones/Cruces y una sola hoja exclusiva «Datos_Brutos_GPS» sin alterar.',
      'Opciones avanzadas: si necesitas descargar únicamente un archivo individual (solo Excel, solo KMZ, solo KML o archivo bruto), abre el menú desplegable «Opciones avanzadas».',
    ],
  },
];

export const HelpManualModal: React.FC<Props> = ({ open, onClose }) => {
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string>('flujo');

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filtered = q
    ? MANUAL_SECTIONS.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.tag.toLowerCase().includes(q) ||
          s.bullets.some((b) => b.toLowerCase().includes(q)) ||
          (s.tip && s.tip.toLowerCase().includes(q))
      )
    : MANUAL_SECTIONS;

  return (
    <div className="fixed inset-0 z-[1300] bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-[#F6F4EF] w-full max-w-lg max-h-[90vh] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#4D7F34] text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-base leading-tight">Manual Rápido de Campo</h2>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-white/20 text-white">
                  {APP_VERSION}
                </span>
              </div>
              <p className="text-xs text-white/85">Guía de consulta integrada · P&amp;RG GeoCampo</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Instant Search */}
        <div className="p-3 bg-white border-b border-[#C7A07C]/40">
          <div className="relative">
            <Search className="w-4 h-4 text-[#575756] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar tema (ej. TEMFN, SEV, PASI, GSSI, quiebre, mapa)..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-300 bg-[#F6F4EF] text-xs font-medium"
            />
          </div>
        </div>

        {/* Accordion Sections */}
        <div className="overflow-y-auto p-3 space-y-2 flex-1">
          {filtered.length === 0 ? (
            <p className="text-xs text-center text-[#575756] py-6">
              No se encontraron coincidencias para «{query}».
            </p>
          ) : (
            filtered.map((sec) => {
              const expanded = Boolean(q) || openId === sec.id;
              return (
                <div key={sec.id} className="bg-white rounded-xl border border-[#C7A07C]/45 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenId(expanded && !q ? '' : sec.id)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#f7f1ea] text-[#914824] shrink-0">
                        {sec.tag}
                      </span>
                      <span className="font-bold text-xs sm:text-sm text-[#2B2D2A] truncate">{sec.title}</span>
                    </div>
                    {expanded ? (
                      <ChevronUp className="w-4 h-4 text-[#575756] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#575756] shrink-0" />
                    )}
                  </button>

                  {expanded && (
                    <div className="px-3.5 pb-3 pt-1 border-t border-stone-100 space-y-1.5">
                      <ul className="space-y-1.5 text-xs text-[#2B2D2A] leading-relaxed list-disc pl-4">
                        {sec.bullets.map((b, idx) => (
                          <li key={idx}>{b}</li>
                        ))}
                      </ul>
                      {sec.tip && (
                        <div className="mt-2 rounded-lg bg-[#f7f1ea] border-l-3 border-[#4D7F34] px-2.5 py-1.5 text-[11px] text-[#3b6327] font-semibold">
                          Recomendación: {sec.tip}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer with clear version */}
        <div className="px-4 py-2.5 bg-white border-t border-stone-200 flex items-center justify-between text-[11px] text-[#575756]">
          <span className="font-semibold">P&amp;RG · Peligros y Riesgos Geológicos</span>
          <span className="font-mono font-bold text-[#4D7F34]">Versión {APP_VERSION}</span>
        </div>
      </div>
    </div>
  );
};

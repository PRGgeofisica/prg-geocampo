export const APP_VERSION = 'v1.5.0';
export const APP_VERSION_CODE = 6;

export interface AreaDef {
  code: string;
  label: string;
  group: string;
  color: string;
}

export const AREAS_PRG: AreaDef[] = [
  { code: 'EG', label: 'EG · Exploración Geohidrológica', group: 'Exploración', color: '#2563eb' },
  { code: 'EM', label: 'EM · Exploración Minera', group: 'Exploración', color: '#914824' },
  { code: 'EA', label: 'EA · Exploración Arqueológica', group: 'Exploración', color: '#b45309' },
  { code: 'IG', label: 'IG · Ing. Suelos — Geofísica', group: 'Ingeniería de Suelos', color: '#d97706' },
  { code: 'IM', label: 'IM · Ing. Suelos — Geotecnia', group: 'Ingeniería de Suelos', color: '#0d9488' },
  { code: 'IC', label: 'IC · Ing. Ambiental — Contaminación', group: 'Ingeniería Ambiental', color: '#4D7F34' },
  { code: 'IP', label: 'IP · Ing. Ambiental — Paisaje', group: 'Ingeniería Ambiental', color: '#65a30d' },
  { code: 'GA', label: 'GA · Gestión Riesgos — Atlas', group: 'Gestión de Riesgos', color: '#7c3aed' },
  { code: 'GO', label: 'GO · Gestión Riesgos — Ordenamiento', group: 'Gestión de Riesgos', color: '#4f46e5' },
  { code: 'GP', label: 'GP · Gestión Riesgos — Planificación', group: 'Gestión de Riesgos', color: '#0284c7' },
  { code: 'CC', label: 'CC · Consultoría y Capacitación', group: 'Consultoría', color: '#0891b2' },
  { code: 'RG', label: 'RG/RS/RE/RM/RGPR · Renta de Equipo', group: 'Equipo', color: '#575756' },
  { code: 'VG', label: 'VG/VS/VE/VM · Venta de Equipo', group: 'Equipo', color: '#3f3f46' },
];

export const EQUIPMENT_LIST = [
  'AIDU ADMT 500AX-16D (TEMFN)',
  'Resistivímetro DDC-8 / Fuente CDX-3 (SEV / TRE)',
  'Sismógrafo PASI 24 canales · Geófonos 4.5 Hz (TRS / MASW)',
  'Georradar GSSI UtilityScan DF · Dual 300/800 MHz (GPR)',
  'Resistivímetro Syscal / Terrameter (TRE)',
  'Magnetómetro',
  'Otro',
];

export const SURFACE_OPTIONS: Record<string, string[]> = {
  Suelo: ['Seco', 'Húmedo', 'Saturado / Lodo', 'Limpio / Desnudo', 'Pastoso / Pasto alto', 'Vegetación densa', 'Arado / Suelto', 'Compactado'],
  Roca: ['Afloramiento sano', 'Fracturada / Intemperizada', 'Con cubierta delgada de suelo'],
  Pavimento: ['Concreto / Cemento', 'Asfalto', 'Adoquín / Empedrado', 'Relleno antrópico'],
};

export const EM_INTERFERENCE_TYPES = [
  'Ninguna',
  'Pozo con bomba operando',
  'Cerca metálica / malla',
  'Línea eléctrica / alta tensión',
  'Transformador',
  'Tubería metálica enterrada',
  'Estructura / concreto armado',
  'Tráfico / vehículos',
  'Ruido telúrico / parásitas',
];

export const SEV_ARRAYS = [
  'Schlumberger',
  'Wenner',
  'Dipolo-Dipolo',
  'Polo-Dipolo',
  'Polo-Polo',
] as const;

export const SEV_CORRECTIONS = [
  'Empalmes MN/2',
  'Efecto de borde / asimetría',
  'Corrección por pendiente',
  'Alta resistencia de contacto',
  'Posible anisotropía',
  'Calibración con pozo cercano',
];

export const LINE_COLORS = [
  '#eab308', // amarillo
  '#22c55e', // verde brillante
  '#f97316', // naranja
  '#06b6d4', // cian
  '#a855f7', // morado
  '#ec4899', // rosa
  '#3b82f6', // azul
];

export interface SatelliteInfo {
  svid: number;
  constellation: 'GPS' | 'GLONASS' | 'Galileo' | 'BeiDou' | 'QZSS' | 'SBAS' | 'Otro';
  cn0DbHz: number;
  elevationDeg: number;
  azimuthDeg: number;
  usedInFix: boolean;
}

export interface GnssSnapshot {
  usedCount: number;
  visibleCount: number;
  hdop: number | null;
  constellationSummary: string; // e.g. "GPS:6 GLO:3 GAL:3 BDS:2"
  satellites: SatelliteInfo[];
  source: 'android-native' | 'web-fallback';
}

export interface PhotoRecord {
  id: string;
  caption: string;
  timestamp: string;
  kmzDataUrl: string; // Optimized ~1280px JPEG for KMZ
  originalSavedToGallery: boolean;
  approxBytes: number;
}

export interface RawPoint {
  id: string;
  index: number; // 1-based sensor/vertex number
  label: string; // E-1, G-1, Vértice 1...
  timestamp: string;
  lat: number;
  lon: number;
  elevation: number;
  accuracy: number; // ±m
  utmE: number;
  utmN: number;
  utmZone: string;
  satellitesUsed: number | null;
  satellitesVisible: number | null;
  constellations: string;
  hdop: number | null;
  qualityLabel: 'EXCELENTE' | 'BUENA' | 'MEDIA' | 'BAJA';
  compassAzimuth: number | null;
  isBreakVertex: boolean; // True if line bends here
  note: string;
  capturedBy: string;
  deviceLabel: string;
  samplesAveraged: number;
}

export interface CorrectedPoint {
  index: number;
  elementId: string; // E-1, G-1, Inicio GPR...
  attributionId: string; // P-1 .. P-(N-2) for TEMFN, else "—"
  originalLabel: string;
  chainage: string; // 0+00, 0+02... or NA
  stepMeters: number;
  cumMeters: number;
  timestamp: string;
  lat: number;
  lon: number;
  dms: string;
  utmE: number;
  utmN: number;
  utmZone: string;
  mgrs: string;
  elevation: number;
  diffElevation: number;
  dE: number;
  dN: number;
  dDist: number;
  isBreakVertex: boolean;
  note: string;
  emTag: string;
}

export const GPR_PERMITTIVITY_PRESETS: { material: string; er: number; range: string }[] = [
  { material: 'Asfalto seco', er: 4.0, range: '3 – 5' },
  { material: 'Concreto seco', er: 5.5, range: '4 – 7' },
  { material: 'Concreto húmedo', er: 8.5, range: '7 – 10' },
  { material: 'Arena / grava seca', er: 4.5, range: '3 – 6' },
  { material: 'Suelo arcilloso seco', er: 6.0, range: '4 – 8' },
  { material: 'Suelo húmedo / limo', er: 12.0, range: '10 – 15' },
  { material: 'Suelo saturado / arcilla húmeda', er: 22.0, range: '18 – 30' },
  { material: 'Caliza / roca seca', er: 7.0, range: '5 – 9' },
  { material: 'Agua dulce', er: 80.0, range: '80' },
  { material: 'Aire', er: 1.0, range: '1' },
];

export type LineKind = 'temfn' | 'tre' | 'sismica' | 'gpr';
export type TemfnMode = 'electrodes' | 'sensor';
export type ElevationMode = 'raw' | 'linear' | 'moving_avg' | 'flat';
export type CaptureMode = 'points' | 'endpoints' | 'anchor_azimuth';
export type CorrectionMode = 'auto_short' | 'pca_weighted' | 'anchor_azimuth' | 'piecewise_bent' | 'gpr_track';

export interface SurveyLine {
  id: string;
  name: string;
  kind: LineKind;
  temfnMode?: TemfnMode; // 'electrodes' (P-n = E-(n+1)) | 'sensor' (P-n = E-n)
  prefix: string; // E, G, M
  color: string;
  spacing: number; // apertura a (m)
  plannedCount: number; // N sensores
  consoleDepth: string; // ej. "200 m" para TEMFN
  odometerLength?: number; // Para GPR
  gprPermittivity?: number; // Coeficiente de permitividad dieléctrica εr (GPR)
  gprMaterial?: string; // Material de referencia GPR
  gprAntennaFreq?: string; // Antena utilizada (ej. Dual 300/800 MHz)
  captureMode: CaptureMode;
  correctionMode: CorrectionMode;
  manualAzimuth: number;
  invertDirection: boolean;
  smoothElevation: boolean;
  elevationMode?: ElevationMode; // 'raw' | 'linear' | 'moving_avg' | 'flat'
  elevationOffset?: number; // Corrección vertical ΔZ (m) respecto a banco de nivel / geoide
  elevationRefNote?: string; // Ej. "Calibrado a BN-1 = 2145.3 m en E-1"
  weightBySatellites: boolean;
  status: 'en_curso' | 'completado';
  // Condiciones de terreno (ficha cierre)
  surfaceType: string;
  surfaceDetails: string[];
  wateredElectrodes: boolean; // Control static shift
  emInterferenceType: string;
  emInterferenceLocation: string; // ej. "E-5" o "0+10 m"
  generalNotes: string;
  photos: PhotoRecord[];
  rawPoints: RawPoint[];
  correctedPoints: CorrectedPoint[];
  rmsError: number;
  maxError: number;
  appliedAzimuthLabel: string;
  orientationCardinal: string; // NE → SW
  createdAt: string;
  updatedAt: string;
}

export interface SevRecord {
  id: string;
  name: string; // SEV-1
  locality: string;
  equipment: string; // DDC-8
  powerSource: string; // CDX-3
  arrayType: (typeof SEV_ARRAYS)[number];
  wingsAzimuth: number;
  ab2Min: number;
  ab2Max: number;
  mnOverlaps: string; // ej. "MN=1, 5, 10, 20 m (empalmes AB/2=20, 34, 60)"
  wingsCondition: 'Rectas' | 'Desviación en Ala A' | 'Desviación en Ala B' | 'Acortamiento por límite';
  wingsDetail: string;
  slope: 'Plano' | 'Suave (< 10°)' | 'Moderada (10–20°)' | 'Irregular / Talud';
  surfaceType: string;
  surfaceDetails: string[];
  wateredElectrodes: boolean;
  interference: string;
  interferenceLocation: string;
  correctionNotes: string[];
  generalNotes: string;
  linkedCross: string;
  point: RawPoint;
  photos: PhotoRecord[];
  status: 'en_curso' | 'completado';
  createdAt: string;
  updatedAt: string;
}

export interface PointObservation {
  id: string;
  category: 'Observación Geológica' | 'Pozo / Noria' | 'Interferencia EM' | 'Punto de Interés';
  name: string; // GEO-1, POZO-1
  locality: string;
  lithology: string;
  surfaceType: string;
  surfaceDetails: string[];
  interference: string;
  notes: string;
  point: RawPoint;
  photos: PhotoRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface ReferenceLayer {
  id: string;
  name: string;
  format: 'geojson' | 'kml' | 'gpx';
  geojson: GeoJSON.FeatureCollection;
  color: string;
  visible: boolean;
}

export interface LineIntersection {
  id: string;
  lineA: string;
  lineB: string;
  utmE: number;
  utmN: number;
  utmZone: string;
  lat: number;
  lon: number;
  betweenA: string;
  betweenB: string;
}

export interface GeoProject {
  id: string;
  appVersion: string;
  date: string; // YYYY-MM-DD
  areaCode: string;
  shortName: string; // Editable name
  projectKey: string; // AAAAMM_PRG-AREA_shortName
  gpsResponsible: string;
  equipmentOperator: string;
  equipmentType: string;
  deviceLabel: string;
  createdAt: string;
  updatedAt: string;
  lines: SurveyLine[];
  sevs: SevRecord[];
  observations: PointObservation[];
  referenceLayers: ReferenceLayer[];
  offlineTileBounds?: {
    north: number;
    south: number;
    east: number;
    west: number;
    minZoom: number;
    maxZoom: number;
    provider: 'esri' | 'opentopo' | 'relief' | 'osm';
    tileCount: number;
    sizeMB: number;
  };
}

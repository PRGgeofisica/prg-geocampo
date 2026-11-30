import proj4 from 'proj4';

const UTM_BANDS = 'CDEFGHJKLMNPQRSTUVWX';
const SET_ORIGIN_COL_LETTERS = ['A', 'J', 'S'];
const SET_ORIGIN_ROW_LETTERS = ['A', 'F'];
const COL_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const ROW_LETTERS = 'ABCDEFGHJKLMNPQRSTUV';

export function getUtmZoneNumber(lon: number, lat: number): number {
  let zone = Math.floor((lon + 180) / 6) + 1;
  if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) zone = 32;
  if (lat >= 72 && lat < 84) {
    if (lon >= 0 && lon < 9) zone = 31;
    else if (lon >= 9 && lon < 21) zone = 33;
    else if (lon >= 21 && lon < 33) zone = 35;
    else if (lon >= 33 && lon < 42) zone = 37;
  }
  return Math.max(1, Math.min(60, zone));
}

export function getUtmBandLetter(lat: number): string {
  if (lat < -80 || lat > 84) return 'Z';
  const idx = Math.min(UTM_BANDS.length - 1, Math.max(0, Math.floor((lat + 80) / 8)));
  return UTM_BANDS[idx];
}

function getUtmProjDef(zoneNum: number, isSouth: boolean): string {
  return `+proj=utm +zone=${zoneNum}${isSouth ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`;
}

export function latLonToUtm(lat: number, lon: number, forcedZone?: string): { utmE: number; utmN: number; utmZone: string } {
  let zoneNum: number;
  let band: string;
  let isSouth: boolean;
  if (forcedZone && /^\d{1,2}[A-Z]$/i.test(forcedZone)) {
    zoneNum = parseInt(forcedZone.slice(0, -1), 10);
    band = forcedZone.slice(-1).toUpperCase();
    isSouth = band < 'N';
  } else {
    zoneNum = getUtmZoneNumber(lon, lat);
    band = getUtmBandLetter(lat);
    isSouth = lat < 0;
  }
  const [utmE, utmN] = proj4('WGS84', getUtmProjDef(zoneNum, isSouth), [lon, lat]);
  return { utmE, utmN, utmZone: `${zoneNum}${band}` };
}

export function utmToLatLon(utmE: number, utmN: number, utmZone: string): { lat: number; lon: number } {
  const zoneNum = parseInt(utmZone.slice(0, -1), 10);
  const band = utmZone.slice(-1).toUpperCase();
  const isSouth = band < 'N';
  const [lon, lat] = proj4(getUtmProjDef(zoneNum, isSouth), 'WGS84', [utmE, utmN]);
  return { lat, lon };
}

export function formatDms(lat: number, lon: number): string {
  const conv = (val: number, pos: string, neg: string) => {
    const hemi = val >= 0 ? pos : neg;
    const abs = Math.abs(val);
    const d = Math.floor(abs);
    const mFloat = (abs - d) * 60;
    const m = Math.floor(mFloat);
    const s = (mFloat - m) * 60;
    return `${d}° ${String(m).padStart(2, '0')}' ${s.toFixed(2).padStart(5, '0')}'' ${hemi}`;
  };
  return `${conv(lat, 'N', 'S')} | ${conv(lon, 'E', 'W')}`;
}

export function utmToMgrs(utmE: number, utmN: number, utmZone: string): string {
  const zoneNum = parseInt(utmZone.slice(0, -1), 10);
  const setIdx = (zoneNum - 1) % 6;
  const colOrigin = COL_LETTERS.indexOf(SET_ORIGIN_COL_LETTERS[setIdx % 3]);
  const rowOrigin = ROW_LETTERS.indexOf(SET_ORIGIN_ROW_LETTERS[setIdx % 2]);
  const colIdx = Math.floor(utmE / 100000) - 1;
  const rowIdx = Math.floor(utmN / 100000) % 20;
  const colLetter = COL_LETTERS[(colOrigin + colIdx + 24) % 24];
  const rowLetter = ROW_LETTERS[(rowOrigin + rowIdx + 20) % 20];
  const e5 = String(Math.round(utmE) % 100000).padStart(5, '0');
  const n5 = String(Math.round(utmN) % 100000).padStart(5, '0');
  return `${utmZone}${colLetter}${rowLetter} ${e5} ${n5}`;
}

export function formatChainage(meters: number): string {
  const rounded = Math.round(meters * 100) / 100;
  const km = Math.floor(rounded / 1000);
  const rem = Math.round((rounded - km * 1000) * 100) / 100;
  const remStr = Number.isInteger(rem) ? String(rem).padStart(2, '0') : rem.toFixed(1).padStart(4, '0');
  return `${km}+${remStr}`;
}

export function azimuthToCardinal(az: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const norm = ((az % 360) + 360) % 360;
  const from = dirs[Math.round(((norm + 180) % 360) / 45) % 8];
  const to = dirs[Math.round(norm / 45) % 8];
  return `${from} → ${to}`;
}

export function evaluateQuality(accuracy: number, satsUsed: number | null, hdop: number | null): 'EXCELENTE' | 'BUENA' | 'MEDIA' | 'BAJA' {
  const s = satsUsed ?? 10;
  const h = hdop ?? (accuracy / 3.5);
  if (accuracy <= 3.5 && s >= 12 && h <= 1.1) return 'EXCELENTE';
  if (accuracy <= 7.0 && s >= 8 && h <= 1.8) return 'BUENA';
  if (accuracy <= 12.0 && s >= 6) return 'MEDIA';
  return 'BAJA';
}

export function buildProjectKey(dateStr: string, areaCode: string, shortName: string): string {
  const cleanDate = (dateStr || '').replace(/[^0-9]/g, '').slice(0, 6) || '000000';
  const cleanArea = (areaCode || 'EG').toUpperCase().replace(/[^A-Z]/g, '');
  const cleanName = (shortName || 'Sin_Nombre')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ñÑ]/g, 'n')
    .replace(/&/g, '')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Sin_Nombre';
  return `${cleanDate}_PRG-${cleanArea}_${cleanName}`;
}

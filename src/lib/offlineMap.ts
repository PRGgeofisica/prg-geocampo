import JSZip from 'jszip';
import { ReferenceLayer } from '../types';
import { saveTileBlob } from './storage';

export type MapProvider = 'esri' | 'opentopo' | 'relief' | 'osm';

export const MAP_PROVIDERS: Record<
  MapProvider,
  { name: string; shortLabel: string; subtitle: string; url: string; maxZoom: number; attribution: string }
> = {
  esri: {
    name: 'Satélite (Esri World Imagery)',
    shortLabel: 'Satélite',
    subtitle: 'Imagen satelital gratuita',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 18,
    attribution: 'Esri, Maxar, Earthstar Geographics',
  },
  opentopo: {
    name: 'Curvas y Relieve (OpenTopoMap)',
    shortLabel: 'Curvas',
    subtitle: 'Curvas de nivel con cotas y sombreado SRTM',
    url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
    maxZoom: 17,
    attribution: '© OpenTopoMap, SRTM',
  },
  relief: {
    name: 'Relieve Sombreado (Esri Shaded Relief)',
    shortLabel: 'Relieve',
    subtitle: 'Hillshade limpio para desniveles, taludes y barrancas',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 13,
    attribution: 'Esri World Shaded Relief',
  },
  osm: {
    name: 'Calles y Caminos (OpenStreetMap)',
    shortLabel: 'Calles',
    subtitle: 'Brechas, carreteras y localidades',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    maxZoom: 18,
    attribution: '© OpenStreetMap',
  },
};

export function tileUrlFor(provider: MapProvider, z: number, x: number, y: number): string {
  return MAP_PROVIDERS[provider].url
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
}

function lon2tile(lon: number, zoom: number): number {
  return Math.floor(((lon + 180) / 360) * Math.pow(2, zoom));
}

function lat2tile(lat: number, zoom: number): number {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, zoom));
}

export interface TileBox {
  north: number;
  south: number;
  east: number;
  west: number;
}

export function enumerateTiles(
  bounds: TileBox,
  minZoom: number,
  maxZoom: number
): { z: number; x: number; y: number }[] {
  const list: { z: number; x: number; y: number }[] = [];
  for (let z = minZoom; z <= maxZoom; z++) {
    const xMin = Math.max(0, lon2tile(bounds.west, z));
    const xMax = Math.max(xMin, lon2tile(bounds.east, z));
    const yMin = Math.max(0, lat2tile(bounds.north, z));
    const yMax = Math.max(yMin, lat2tile(bounds.south, z));
    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) {
        list.push({ z, x, y });
      }
    }
  }
  return list;
}

export function estimateDownloadMB(tileCount: number, provider: MapProvider): number {
  const avgKb = provider === 'esri' ? 28 : provider === 'relief' ? 14 : 24;
  return Math.round(((tileCount * avgKb) / 1024) * 10) / 10;
}

export async function downloadTilesForBounds(
  provider: MapProvider,
  bounds: TileBox,
  minZoom: number,
  maxZoom: number,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal
): Promise<{ saved: number; failed: number; bytes: number }> {
  const cappedMax = Math.min(maxZoom, MAP_PROVIDERS[provider].maxZoom);
  const cappedMin = Math.min(minZoom, cappedMax);
  const tiles = enumerateTiles(bounds, cappedMin, cappedMax);
  let saved = 0;
  let failed = 0;
  let bytes = 0;

  // Download with gentle concurrency (4 tiles at a time)
  const batchSize = 4;
  for (let i = 0; i < tiles.length; i += batchSize) {
    if (signal?.aborted) break;
    const chunk = tiles.slice(i, i + batchSize);
    await Promise.all(
      chunk.map(async (t) => {
        if (signal?.aborted) return;
        const url = tileUrlFor(provider, t.z, t.x, t.y);
        try {
          const res = await fetch(url, { mode: 'cors', signal });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const blob = await res.blob();
          await saveTileBlob(`${provider}/${t.z}/${t.x}/${t.y}`, blob);
          saved++;
          bytes += blob.size;
        } catch {
          failed++;
        }
      })
    );
    onProgress?.(Math.min(tiles.length, i + chunk.length), tiles.length);
  }
  return { saved, failed, bytes };
}

// Parse .geojson, .kml, .kmz, .gpx reference files uploaded from gabinete
function parseCoordinatesText(txt: string): [number, number][] {
  return txt
    .trim()
    .split(/\s+/)
    .map((pair) => {
      const parts = pair.split(',').map(Number);
      return [parts[0], parts[1]] as [number, number];
    })
    .filter(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat));
}

function parseKmlToGeoJson(xmlText: string): GeoJSON.FeatureCollection {
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  const features: GeoJSON.Feature[] = [];
  const placemarks = Array.from(doc.getElementsByTagName('Placemark'));

  placemarks.forEach((pm) => {
    const name = pm.getElementsByTagName('name')[0]?.textContent?.trim() || 'Elemento';

    const points = Array.from(pm.getElementsByTagName('Point'));
    points.forEach((pt) => {
      const coordsTxt = pt.getElementsByTagName('coordinates')[0]?.textContent || '';
      const coords = parseCoordinatesText(coordsTxt);
      if (coords.length > 0) {
        features.push({
          type: 'Feature',
          properties: { name },
          geometry: { type: 'Point', coordinates: coords[0] },
        });
      }
    });

    const lines = Array.from(pm.getElementsByTagName('LineString'));
    lines.forEach((ln) => {
      const coordsTxt = ln.getElementsByTagName('coordinates')[0]?.textContent || '';
      const coords = parseCoordinatesText(coordsTxt);
      if (coords.length >= 2) {
        features.push({
          type: 'Feature',
          properties: { name },
          geometry: { type: 'LineString', coordinates: coords },
        });
      }
    });

    const polys = Array.from(pm.getElementsByTagName('Polygon'));
    polys.forEach((pl) => {
      const outer = pl.getElementsByTagName('outerBoundaryIs')[0] || pl;
      const coordsTxt = outer.getElementsByTagName('coordinates')[0]?.textContent || '';
      const coords = parseCoordinatesText(coordsTxt);
      if (coords.length >= 3) {
        features.push({
          type: 'Feature',
          properties: { name },
          geometry: { type: 'Polygon', coordinates: [coords] },
        });
      }
    });
  });

  return { type: 'FeatureCollection', features };
}

function parseGpxToGeoJson(xmlText: string): GeoJSON.FeatureCollection {
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  const features: GeoJSON.Feature[] = [];

  Array.from(doc.getElementsByTagName('wpt')).forEach((w) => {
    const lat = Number(w.getAttribute('lat'));
    const lon = Number(w.getAttribute('lon'));
    const name = w.getElementsByTagName('name')[0]?.textContent?.trim() || 'Waypoint';
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      features.push({
        type: 'Feature',
        properties: { name },
        geometry: { type: 'Point', coordinates: [lon, lat] },
      });
    }
  });

  Array.from(doc.getElementsByTagName('trk')).forEach((trk) => {
    const name = trk.getElementsByTagName('name')[0]?.textContent?.trim() || 'Track GPX';
    const pts = Array.from(trk.getElementsByTagName('trkpt'))
      .map((p) => [Number(p.getAttribute('lon')), Number(p.getAttribute('lat'))] as [number, number])
      .filter(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat));
    if (pts.length >= 2) {
      features.push({
        type: 'Feature',
        properties: { name },
        geometry: { type: 'LineString', coordinates: pts },
      });
    }
  });

  return { type: 'FeatureCollection', features };
}

export async function importReferenceFile(file: File): Promise<ReferenceLayer> {
  const lower = file.name.toLowerCase();
  let geojson: GeoJSON.FeatureCollection;
  let format: ReferenceLayer['format'] = 'geojson';

  if (lower.endsWith('.geojson') || lower.endsWith('.json')) {
    const parsed = JSON.parse(await file.text());
    geojson = parsed.type === 'FeatureCollection' ? parsed : { type: 'FeatureCollection', features: [parsed] };
    format = 'geojson';
  } else if (lower.endsWith('.kml')) {
    geojson = parseKmlToGeoJson(await file.text());
    format = 'kml';
  } else if (lower.endsWith('.kmz')) {
    const zip = await JSZip.loadAsync(file);
    const kmlFile = Object.values(zip.files).find((f) => f.name.toLowerCase().endsWith('.kml'));
    if (!kmlFile) throw new Error('El archivo KMZ no contiene un archivo .kml interno.');
    geojson = parseKmlToGeoJson(await kmlFile.async('text'));
    format = 'kml';
  } else if (lower.endsWith('.gpx')) {
    geojson = parseGpxToGeoJson(await file.text());
    format = 'gpx';
  } else {
    throw new Error('Formato no compatible. Usa .kml, .kmz, .geojson o .gpx');
  }

  if (!geojson.features || geojson.features.length === 0) {
    throw new Error('No se encontraron geometrías válidas en el archivo.');
  }

  return {
    id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: file.name,
    format,
    geojson,
    color: '#0ea5e9',
    visible: true,
  };
}

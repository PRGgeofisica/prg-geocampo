import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Download,
  Layers,
  Eye,
  EyeOff,
  Maximize2,
  Navigation,
  FolderUp,
  Trash2,
  X,
  Grid,
  Globe,
  HardDrive,
} from 'lucide-react';
import { GeoProject } from '../types';
import { detectLineIntersections } from '../lib/geometry';
import { utmToLatLon } from '../lib/geodesy';
import { countCachedTiles, getTileBlob } from '../lib/storage';
import {
  downloadTilesForBounds,
  enumerateTiles,
  estimateDownloadMB,
  importReferenceFile,
  MAP_PROVIDERS,
  MapProvider,
  tileUrlFor,
} from '../lib/offlineMap';

interface Props {
  project: GeoProject;
  livePos: { lat: number; lon: number; accuracy: number } | null;
  onUpdateProject: (p: GeoProject) => void;
  compactHeight?: boolean;
}

type BasemapMode = 'online' | 'cached' | 'blank';

function createCachedTileLayer(provider: MapProvider): L.GridLayer {
  const CachedLayer = L.GridLayer.extend({
    createTile(coords: L.Coords, done: L.DoneCallback) {
      const img = document.createElement('img');
      img.alt = '';
      img.style.width = '256px';
      img.style.height = '256px';
      const key = `${provider}/${coords.z}/${coords.x}/${coords.y}`;
      getTileBlob(key)
        .then((blob) => {
          if (blob) {
            const url = URL.createObjectURL(blob);
            img.onload = () => {
              URL.revokeObjectURL(url);
              done(undefined, img);
            };
            img.onerror = () => {
              URL.revokeObjectURL(url);
              done(undefined, img);
            };
            img.src = url;
          } else {
            // Transparent tile so blank UTM grid shows cleanly where no tile was downloaded
            img.style.opacity = '0';
            done(undefined, img);
          }
        })
        .catch(() => {
          img.style.opacity = '0';
          done(undefined, img);
        });
      return img;
    },
  });
  return new (CachedLayer as unknown as new (opts?: L.GridLayerOptions) => L.GridLayer)({
    maxZoom: 21,
    maxNativeZoom: MAP_PROVIDERS[provider].maxZoom,
  });
}

export const MapPreview: React.FC<Props> = ({ project, livePos, onUpdateProject, compactHeight = false }) => {
  const mapElRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.Layer | null>(null);
  const dataGroupRef = useRef<L.LayerGroup | null>(null);
  const refGroupRef = useRef<L.LayerGroup | null>(null);
  const gpsMarkerRef = useRef<L.LayerGroup | null>(null);
  const refInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [basemapMode, setBasemapMode] = useState<BasemapMode>('online');
  const [provider, setProvider] = useState<MapProvider>('esri');
  const [showRaw, setShowRaw] = useState<boolean>(true);
  const [forceSensorLabels, setForceSensorLabels] = useState<boolean>(false);
  const [currentZoom, setCurrentZoom] = useState<number>(17);
  const [cachedCount, setCachedCount] = useState<number>(0);

  // Offline download & layers drawers
  const [showDownloadDrawer, setShowDownloadDrawer] = useState(false);
  const [showLayersDrawer, setShowLayersDrawer] = useState(false);
  const [dlMaxZoom, setDlMaxZoom] = useState<number>(17);
  const [dlProgress, setDlProgress] = useState<{ done: number; total: number } | null>(null);
  const [mapNotice, setMapNotice] = useState<string>('');

  // Refresh cached tiles count
  useEffect(() => {
    countCachedTiles().then(setCachedCount).catch(() => {});
  }, []);

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const initialCenter: [number, number] = livePos ? [livePos.lat, livePos.lon] : [19.4326, -99.1332];
    const map = L.map(mapElRef.current, {
      center: initialCenter,
      zoom: 17,
      maxZoom: 21,
      zoomControl: true,
    });
    dataGroupRef.current = L.layerGroup().addTo(map);
    refGroupRef.current = L.layerGroup().addTo(map);
    gpsMarkerRef.current = L.layerGroup().addTo(map);
    map.on('zoomend', () => setCurrentZoom(map.getZoom()));
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update basemap layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
      baseLayerRef.current = null;
    }

    const container = map.getContainer();
    if (basemapMode === 'blank') {
      container.classList.add('prg-utm-grid');
      return;
    }

    if (basemapMode === 'cached') {
      container.classList.add('prg-utm-grid');
      const layer = createCachedTileLayer(provider);
      layer.addTo(map);
      baseLayerRef.current = layer;
      return;
    }

    // Online mode
    container.classList.remove('prg-utm-grid');
    const cfg = MAP_PROVIDERS[provider];
    const layer = L.tileLayer(cfg.url, {
      maxZoom: 21,
      maxNativeZoom: cfg.maxZoom,
      attribution: cfg.attribution,
    });
    layer.addTo(map);
    baseLayerRef.current = layer;
  }, [basemapMode, provider]);

  // Update live GPS blue dot
  useEffect(() => {
    const grp = gpsMarkerRef.current;
    if (!grp) return;
    grp.clearLayers();
    if (!livePos) return;
    L.circle([livePos.lat, livePos.lon], {
      radius: Math.max(2, livePos.accuracy),
      color: '#2563eb',
      fillColor: '#3b82f6',
      fillOpacity: 0.14,
      weight: 1.5,
    }).addTo(grp);
    L.circleMarker([livePos.lat, livePos.lon], {
      radius: 6,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#2563eb',
      fillOpacity: 1,
    }).addTo(grp);
  }, [livePos]);

  // Render project data (corrected lines, progressive zoom sensor labels, raw points + vectors, SEVs, intersections, obs)
  useEffect(() => {
    const grp = dataGroupRef.current;
    if (!grp) return;
    grp.clearLayers();

    const showDetailedLabels = forceSensorLabels || currentZoom >= 18;

    project.lines.forEach((line) => {
      // Raw points + error vectors
      if (showRaw && line.rawPoints.length > 0) {
        line.rawPoints.forEach((rp) => {
          L.circleMarker([rp.lat, rp.lon], {
            radius: 3.5,
            color: '#dc2626',
            weight: 1.5,
            fillColor: '#ef4444',
            fillOpacity: 0.8,
          })
            .bindPopup(
              `<b>${line.name} · ${rp.label} (Bruto)</b><br/>±${rp.accuracy} m (${rp.qualityLabel})<br/>Sat: ${rp.satellitesUsed ?? '—'} · HDOP: ${rp.hdop ?? '—'}`
            )
            .addTo(grp);
        });
      }

      // Corrected polyline + points
      const pts = line.correctedPoints;
      if (pts.length > 0) {
        const latlngs = pts.map((p) => [p.lat, p.lon] as [number, number]);
        L.polyline(latlngs, {
          color: line.color,
          weight: 5,
          opacity: 0.95,
        }).addTo(grp);

        // Midpoint line label
        const mid = pts[Math.floor(pts.length / 2)];
        L.marker([mid.lat, mid.lon], {
          interactive: false,
          icon: L.divIcon({
            className: 'prg-tooltip-clean',
            html: `<div class="prg-map-line-label">${line.name}</div>`,
            iconSize: [0, 0],
            iconAnchor: [-6, 18],
          }),
        }).addTo(grp);

        pts.forEach((cp, idx) => {
          const isEndpoint = idx === 0 || idx === pts.length - 1;
          const marker = L.circleMarker([cp.lat, cp.lon], {
            radius: cp.isBreakVertex ? 6.5 : isEndpoint ? 5.5 : 4,
            color: cp.isBreakVertex ? '#914824' : '#ffffff',
            weight: cp.isBreakVertex ? 2.5 : 1.5,
            fillColor: line.color,
            fillOpacity: 1,
          }).addTo(grp);

          const lbl = cp.attributionId !== '—' ? `${cp.elementId} (${cp.attributionId})` : cp.elementId;
          marker.bindPopup(
            `<b>${line.name} · ${lbl}</b><br/>Dist: ${cp.chainage}<br/>UTM ${cp.utmZone}: ${cp.utmE.toFixed(2)}E, ${cp.utmN.toFixed(2)}N<br/>Z: ${cp.elevation} m · Δd: ${cp.dDist} m${cp.emTag ? '<br/>EM: ' + cp.emTag : ''}`
          );

          if (showDetailedLabels || isEndpoint || cp.isBreakVertex) {
            marker.bindTooltip(`<span class="prg-map-label">${lbl}</span>`, {
              permanent: true,
              direction: 'top',
              offset: [0, -6],
              className: 'prg-tooltip-clean',
            });
          }

          // Error vector between raw and corrected if matched
          if (showRaw) {
            const origClean = cp.originalLabel.replace(/^Invertido \((.*)\)$/, '$1');
            const rawMatch = line.rawPoints.find((r) => r.label === origClean);
            if (rawMatch && cp.dDist > 0.2) {
              L.polyline(
                [
                  [rawMatch.lat, rawMatch.lon],
                  [cp.lat, cp.lon],
                ],
                { color: '#f97316', weight: 1.5, dashArray: '3,4', opacity: 0.85 }
              ).addTo(grp);
            }
          }
        });
      }
    });

    // Automatic line intersections
    const intersections = detectLineIntersections(project.lines);
    intersections.forEach((c) => {
      L.circleMarker([c.lat, c.lon], {
        radius: 6,
        color: '#ffffff',
        weight: 2,
        fillColor: '#dc2626',
        fillOpacity: 1,
      })
        .bindPopup(`<b>Cruce ${c.lineA} × ${c.lineB}</b><br/>${c.betweenA}<br/>${c.betweenB}<br/>UTM ${c.utmZone}: ${c.utmE}E, ${c.utmN}N`)
        .addTo(grp);
    });

    // SEVs + orientation wings
    project.sevs.forEach((s) => {
      const ux = Math.sin((s.wingsAzimuth * Math.PI) / 180);
      const uy = Math.cos((s.wingsAzimuth * Math.PI) / 180);
      const wingLen = Math.min(300, Math.max(20, s.ab2Max || 100));
      const pA = utmToLatLon(s.point.utmE + wingLen * ux, s.point.utmN + wingLen * uy, s.point.utmZone);
      const pB = utmToLatLon(s.point.utmE - wingLen * ux, s.point.utmN - wingLen * uy, s.point.utmZone);

      L.polyline(
        [
          [pA.lat, pA.lon],
          [pB.lat, pB.lon],
        ],
        { color: '#914824', weight: 3, dashArray: '6,5' }
      ).addTo(grp);

      L.circleMarker([s.point.lat, s.point.lon], {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: '#914824',
        fillOpacity: 1,
      })
        .bindTooltip(`<span class="prg-map-label">${s.name} (${s.arrayType})</span>`, {
          permanent: true,
          direction: 'top',
          offset: [0, -8],
          className: 'prg-tooltip-clean',
        })
        .bindPopup(
          `<b>${s.name}</b> (${s.arrayType})<br/>AB/2: ${s.ab2Min}–${s.ab2Max} m · Az: ${s.wingsAzimuth}°<br/>${s.locality || ''}`
        )
        .addTo(grp);
    });

    // Observations
    project.observations.forEach((o) => {
      L.circleMarker([o.point.lat, o.point.lon], {
        radius: 6,
        color: '#ffffff',
        weight: 2,
        fillColor: '#0284c7',
        fillOpacity: 1,
      })
        .bindTooltip(`<span class="prg-map-label">${o.name}</span>`, {
          permanent: true,
          direction: 'top',
          offset: [0, -7],
          className: 'prg-tooltip-clean',
        })
        .bindPopup(`<b>${o.name}</b> (${o.category})<br/>${o.lithology || o.notes || ''}`)
        .addTo(grp);
    });
  }, [project, showRaw, forceSensorLabels, currentZoom]);

  // Render reference layers (KML/KMZ/GeoJSON/GPX)
  useEffect(() => {
    const grp = refGroupRef.current;
    if (!grp) return;
    grp.clearLayers();
    project.referenceLayers.forEach((layer) => {
      if (!layer.visible) return;
      L.geoJSON(layer.geojson, {
        style: { color: layer.color || '#0ea5e9', weight: 2.5, fillOpacity: 0.12 },
        pointToLayer: (_f, latlng) =>
          L.circleMarker(latlng, { radius: 5, color: layer.color || '#0ea5e9', fillOpacity: 0.8 }),
        onEachFeature: (feat, lyr) => {
          const n = feat.properties?.name || layer.name;
          lyr.bindPopup(`<b>Capa referencia:</b> ${n}`);
        },
      }).addTo(grp);
    });
  }, [project.referenceLayers]);

  const fitProjectBounds = () => {
    const map = mapRef.current;
    if (!map) return;
    const pts: [number, number][] = [];
    project.lines.forEach((l) => {
      l.correctedPoints.forEach((p) => pts.push([p.lat, p.lon]));
      l.rawPoints.forEach((p) => pts.push([p.lat, p.lon]));
    });
    project.sevs.forEach((s) => pts.push([s.point.lat, s.point.lon]));
    project.observations.forEach((o) => pts.push([o.point.lat, o.point.lon]));
    if (pts.length > 0) {
      map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 19 });
    } else if (livePos) {
      map.setView([livePos.lat, livePos.lon], 17);
    }
  };

  const centerOnGps = () => {
    if (mapRef.current && livePos) {
      mapRef.current.setView([livePos.lat, livePos.lon], Math.max(17, mapRef.current.getZoom()));
    } else {
      setMapNotice('Esperando señal GPS actual...');
    }
  };

  const handleImportReference = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const layer = await importReferenceFile(file);
      onUpdateProject({ ...project, referenceLayers: [...project.referenceLayers, layer] });
      setMapNotice(`Capa "${layer.name}" cargada (${layer.geojson.features.length} elementos).`);
    } catch (err) {
      setMapNotice(`Error al cargar capa: ${(err as Error).message}`);
    }
  };

  const getCurrentDownloadEstimate = () => {
    const map = mapRef.current;
    if (!map) return { count: 0, mb: 0, bounds: null, minZ: 13, maxZ: 13 };
    const b = map.getBounds();
    const box = { north: b.getNorth(), south: b.getSouth(), east: b.getEast(), west: b.getWest() };
    const maxZ = Math.min(dlMaxZoom, MAP_PROVIDERS[provider].maxZoom);
    const minZ = Math.min(maxZ, Math.max(11, Math.min(maxZ, Math.floor(map.getZoom()) - 1)));
    const tiles = enumerateTiles(box, minZ, maxZ);
    return { count: tiles.length, mb: estimateDownloadMB(tiles.length, provider), bounds: box, minZ, maxZ };
  };

  const handleStartDownload = async () => {
    const est = getCurrentDownloadEstimate();
    if (!est.bounds || est.count === 0) return;
    if (est.count > 1200) {
      setMapNotice('El área visible es muy amplia (>1,200 mosaicos). Acerca el zoom antes de descargar.');
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setDlProgress({ done: 0, total: est.count });
    setMapNotice('');
    try {
      const res = await downloadTilesForBounds(
        provider,
        est.bounds,
        est.minZ,
        est.maxZ,
        (done, total) => setDlProgress({ done, total }),
        ctrl.signal
      );
      const totalCached = await countCachedTiles();
      setCachedCount(totalCached);
      onUpdateProject({
        ...project,
        offlineTileBounds: {
          ...est.bounds,
          minZoom: est.minZ,
          maxZoom: est.maxZ,
          provider,
          tileCount: res.saved,
          sizeMB: Math.round((res.bytes / (1024 * 1024)) * 10) / 10,
        },
      });
      setMapNotice(`✓ ${MAP_PROVIDERS[provider].shortLabel} guardado (${res.saved} mosaicos, ${(res.bytes / (1024 * 1024)).toFixed(1)} MB). Cambia a "Guardado" en campo.`);
    } finally {
      setDlProgress(null);
      abortRef.current = null;
    }
  };

  // Expose tileUrlFor sanity check to avoid unused import lint
  void tileUrlFor;

  useEffect(() => {
    const t = setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 120);
    return () => clearTimeout(t);
  }, [compactHeight]);

  return (
    <div
      className={`relative w-full flex flex-col ${
        compactHeight ? 'h-[42vh] min-h-[250px] border-b-2 border-[#4D7F34]' : 'h-[calc(100vh-172px)]'
      }`}
    >
      {/* Top Floating Controls */}
      <div className="bg-white/95 backdrop-blur border-b border-[#C7A07C]/40 px-2.5 py-1.5 space-y-1.5 z-[400]">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          {/* 3 Basemap Modes */}
          <div className="flex bg-[#f7f1ea] p-0.5 rounded-xl border border-[#C7A07C]/50 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setBasemapMode('cached')}
              className={`px-2 py-1 rounded-lg flex items-center gap-1 ${
                basemapMode === 'cached' ? 'bg-[#4D7F34] text-white' : 'text-[#575756]'
              }`}
            >
              <HardDrive className="w-3 h-3" /> Guardado
            </button>
            <button
              type="button"
              onClick={() => setBasemapMode('blank')}
              className={`px-2 py-1 rounded-lg flex items-center gap-1 ${
                basemapMode === 'blank' ? 'bg-[#4D7F34] text-white' : 'text-[#575756]'
              }`}
            >
              <Grid className="w-3 h-3" /> Blanco
            </button>
            <button
              type="button"
              onClick={() => setBasemapMode('online')}
              className={`px-2 py-1 rounded-lg flex items-center gap-1 ${
                basemapMode === 'online' ? 'bg-[#4D7F34] text-white' : 'text-[#575756]'
              }`}
            >
              <Globe className="w-3 h-3" /> En línea
            </button>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setShowRaw((v) => !v)}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 ${
                showRaw ? 'bg-[#914824] text-white border-[#914824]' : 'bg-white text-[#575756] border-stone-300'
              }`}
            >
              {showRaw ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />} Brutos
            </button>
            <button
              type="button"
              onClick={() => setForceSensorLabels((v) => !v)}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold border ${
                forceSensorLabels || currentZoom >= 18
                  ? 'bg-[#4D7F34] text-white border-[#4D7F34]'
                  : 'bg-white text-[#575756] border-stone-300'
              }`}
              title="Mostrar etiquetas E-n / P-n en el mapa"
            >
              Etiquetas
            </button>
            <button
              type="button"
              onClick={() => {
                setShowDownloadDrawer((v) => !v);
                setShowLayersDrawer(false);
              }}
              className="px-2 py-1 rounded-lg bg-[#f7f1ea] border border-[#C7A07C] text-[#4D7F34] text-[11px] font-bold flex items-center gap-1"
              title="Descargar mapa de esta zona"
            >
              <Download className="w-3.5 h-3.5" /> Descargar
            </button>
            <button
              type="button"
              onClick={() => {
                setShowLayersDrawer((v) => !v);
                setShowDownloadDrawer(false);
              }}
              className="px-2 py-1 rounded-lg bg-[#f7f1ea] border border-[#C7A07C] text-[#914824] text-[11px] font-bold flex items-center gap-1"
              title="Cargar polígonos o líneas (KML/KMZ/GeoJSON/GPX)"
            >
              <Layers className="w-3.5 h-3.5" /> Capas KML
            </button>
          </div>
        </div>

        {/* 1-tap Basemap Style Switcher: Satélite | Curvas | Relieve | Calles */}
        {basemapMode !== 'blank' && (
          <div className="grid grid-cols-4 gap-1">
            {(Object.keys(MAP_PROVIDERS) as MapProvider[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setProvider(p)}
                className={`py-1 px-1.5 rounded-lg text-[11px] font-bold border transition truncate ${
                  provider === p
                    ? 'bg-[#914824] text-white border-[#914824] shadow-xs'
                    : 'bg-[#F6F4EF] text-[#575756] border-stone-200'
                }`}
              >
                {MAP_PROVIDERS[p].shortLabel}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Notice banner */}
      {mapNotice && (
        <div className="bg-[#4D7F34] text-white text-xs font-semibold px-3 py-1.5 flex items-center justify-between z-[450]">
          <span>{mapNotice}</span>
          <button type="button" onClick={() => setMapNotice('')}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Map Container */}
      <div className="relative flex-1">
        <div ref={mapElRef} className="w-full h-full z-[1]" />

        {/* Right Floating Map Action Buttons */}
        <div className="absolute right-3 bottom-5 z-[400] flex flex-col gap-2">
          <button
            type="button"
            onClick={centerOnGps}
            className="w-10 h-10 rounded-full bg-white shadow-lg border border-stone-200 flex items-center justify-center text-[#2563eb] active:scale-95"
            title="Centrar en mi ubicación"
          >
            <Navigation className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={fitProjectBounds}
            className="w-10 h-10 rounded-full bg-white shadow-lg border border-stone-200 flex items-center justify-center text-[#4D7F34] active:scale-95"
            title="Encuadrar proyecto"
          >
            <Maximize2 className="w-5 h-5" />
          </button>
        </div>

        {/* Zoom & Cache indicator */}
        <div className="absolute left-3 bottom-5 z-[400] bg-black/70 text-white text-[10px] font-mono px-2.5 py-1 rounded-full">
          Zoom {currentZoom} · {cachedCount} mosaicos guardados
        </div>

        {/* Download Offline Map Drawer */}
        {showDownloadDrawer && (
          <div className="absolute inset-x-3 top-3 z-[500] bg-white rounded-2xl shadow-2xl border border-[#C7A07C] p-3.5 space-y-2.5 max-w-md mx-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-xs uppercase text-[#4D7F34]">Descargar Mapa de la Zona Visible</h3>
              <button type="button" onClick={() => setShowDownloadDrawer(false)}>
                <X className="w-4 h-4 text-[#575756]" />
              </button>
            </div>

            <div className="space-y-1.5">
              {(Object.keys(MAP_PROVIDERS) as MapProvider[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setProvider(p)}
                  className={`w-full text-left px-3 py-2 rounded-xl border text-xs ${
                    provider === p ? 'bg-[#4D7F34]/10 border-[#4D7F34] font-bold' : 'bg-[#F6F4EF] border-stone-200'
                  }`}
                >
                  <div className="text-[#2B2D2A]">{MAP_PROVIDERS[p].name}</div>
                  <div className="text-[10px] text-[#575756] font-normal">{MAP_PROVIDERS[p].subtitle}</div>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#575756]">Nivel de detalle máximo:</span>
              <div className="flex gap-1">
                {[16, 17, 18].map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setDlMaxZoom(z)}
                    className={`px-2.5 py-1 rounded-lg font-bold border ${
                      dlMaxZoom === z ? 'bg-[#4D7F34] text-white border-[#4D7F34]' : 'bg-white border-stone-300'
                    }`}
                  >
                    Z{z}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const est = getCurrentDownloadEstimate();
              return (
                <div className="bg-[#f7f1ea] rounded-xl p-2 text-xs text-[#575756]">
                  Área en pantalla: <b>{est.count} mosaicos</b> (~<b>{est.mb} MB</b>). Acerca o aleja el mapa antes de pulsar Descargar.
                </div>
              );
            })()}

            {dlProgress ? (
              <div className="space-y-1.5">
                <div className="w-full h-2.5 bg-stone-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#4D7F34] transition-all"
                    style={{ width: `${Math.round((dlProgress.done / Math.max(1, dlProgress.total)) * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span>
                    Descargando {dlProgress.done} / {dlProgress.total}...
                  </span>
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="text-red-600 font-bold"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleStartDownload}
                className="w-full py-2.5 rounded-xl bg-[#4D7F34] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow"
              >
                <Download className="w-4 h-4" /> Guardar zona visible en el teléfono
              </button>
            )}
          </div>
        )}

        {/* Reference Layers Drawer */}
        {showLayersDrawer && (
          <div className="absolute inset-x-3 top-3 z-[500] bg-white rounded-2xl shadow-2xl border border-[#C7A07C] p-3.5 space-y-2.5 max-w-md mx-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-xs uppercase text-[#914824]">Capas de Referencia (Gabinete)</h3>
              <button type="button" onClick={() => setShowLayersDrawer(false)}>
                <X className="w-4 h-4 text-[#575756]" />
              </button>
            </div>
            <p className="text-[11px] text-[#575756]">
              Carga polígonos de predio, líneas propuestas o pozos en formato <b>.kml</b>, <b>.kmz</b>, <b>.geojson</b> o <b>.gpx</b>. Quedan guardados dentro del proyecto.
            </p>
            <button
              type="button"
              onClick={() => refInputRef.current?.click()}
              className="w-full py-2.5 rounded-xl bg-[#914824] text-white font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <FolderUp className="w-4 h-4" /> Cargar archivo .kml / .kmz / .geojson / .gpx
            </button>
            <input
              ref={refInputRef}
              type="file"
              accept=".kml,.kmz,.geojson,.json,.gpx"
              className="hidden"
              onChange={handleImportReference}
            />

            {project.referenceLayers.length > 0 && (
              <div className="divide-y divide-stone-100 max-h-40 overflow-y-auto">
                {project.referenceLayers.map((rl) => (
                  <div key={rl.id} className="py-1.5 flex items-center justify-between text-xs">
                    <label className="flex items-center gap-2 font-semibold truncate">
                      <input
                        type="checkbox"
                        checked={rl.visible}
                        onChange={() =>
                          onUpdateProject({
                            ...project,
                            referenceLayers: project.referenceLayers.map((x) =>
                              x.id === rl.id ? { ...x, visible: !x.visible } : x
                            ),
                          })
                        }
                        className="accent-[#4D7F34]"
                      />
                      <span className="truncate">{rl.name}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProject({
                          ...project,
                          referenceLayers: project.referenceLayers.filter((x) => x.id !== rl.id),
                        })
                      }
                      className="p-1 text-stone-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

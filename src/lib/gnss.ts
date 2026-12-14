import { Capacitor, registerPlugin } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { GnssSnapshot, PhotoRecord, SatelliteInfo } from '../types';

interface GnssTelemetryPlugin {
  startListening(): Promise<void>;
  stopListening(): Promise<void>;
  getStatus(): Promise<{
    usedCount: number;
    visibleCount: number;
    hdop: number;
    satellites: SatelliteInfo[];
  }>;
}

const GnssTelemetry = registerPlugin<GnssTelemetryPlugin>('GnssTelemetry');

export interface PositionSample {
  lat: number;
  lon: number;
  elevation: number;
  accuracy: number;
  timestamp: number;
}

export async function startNativeGnss(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Geolocation.requestPermissions();
      await GnssTelemetry.startListening();
    } catch {
      // Fallback handled gracefully
    }
  }
}

export async function getGnssSnapshot(): Promise<GnssSnapshot> {
  if (Capacitor.isNativePlatform()) {
    try {
      const st = await GnssTelemetry.getStatus();
      const counts: Record<string, number> = {};
      (st.satellites || []).forEach((s) => {
        if (s.usedInFix) {
          const short = s.constellation === 'GPS' ? 'GPS' : s.constellation === 'GLONASS' ? 'GLO' : s.constellation === 'Galileo' ? 'GAL' : s.constellation === 'BeiDou' ? 'BDS' : 'OTR';
          counts[short] = (counts[short] || 0) + 1;
        }
      });
      const summary = Object.entries(counts)
        .map(([k, v]) => `${k}:${v}`)
        .join(' ');
      return {
        usedCount: st.usedCount || 0,
        visibleCount: st.visibleCount || 0,
        hdop: st.hdop > 0 ? Math.round(st.hdop * 100) / 100 : null,
        constellationSummary: summary || 'Sin fix satelital',
        satellites: st.satellites || [],
        source: 'android-native',
      };
    } catch {
      // Fall through to fallback
    }
  }
  return {
    usedCount: 0,
    visibleCount: 0,
    hdop: null,
    constellationSummary: 'Modo Web / iOS',
    satellites: [],
    source: 'web-fallback',
  };
}

export async function captureSingleFix(): Promise<PositionSample> {
  if (Capacitor.isNativePlatform()) {
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 0,
    });
    return {
      lat: pos.coords.latitude,
      lon: pos.coords.longitude,
      elevation: pos.coords.altitude ?? 0,
      accuracy: pos.coords.accuracy ?? 10,
      timestamp: pos.timestamp,
    };
  }
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocalización no disponible en este navegador'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          elevation: pos.coords.altitude ?? 0,
          accuracy: pos.coords.accuracy ?? 10,
          timestamp: pos.timestamp,
        }),
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  });
}

function median(vals: number[]): number {
  if (vals.length === 0) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

export async function captureAveragedFix(
  seconds: number,
  onTick?: (remaining: number, count: number, latestAcc?: number) => void
): Promise<PositionSample & { samples: number; rejected: number }> {
  const samples: PositionSample[] = [];
  const durationMs = Math.max(1, seconds) * 1000;
  const start = Date.now();

  let nativeWatchId: string | null = null;
  let webWatchId: number | null = null;

  const pushSample = (lat: number, lon: number, elevation: number, accuracy: number, timestamp: number) => {
    // Avoid exact duplicate cached timestamps
    if (samples.length > 0 && samples[samples.length - 1].timestamp === timestamp) return;
    samples.push({ lat, lon, elevation, accuracy, timestamp });
  };

  // Start continuous high-accuracy stream (~1 Hz) to get true fresh fixes instead of stale caches
  if (Capacitor.isNativePlatform()) {
    try {
      nativeWatchId = await Geolocation.watchPosition(
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
        (pos) => {
          if (pos) {
            pushSample(
              pos.coords.latitude,
              pos.coords.longitude,
              pos.coords.altitude ?? 0,
              pos.coords.accuracy ?? 12,
              pos.timestamp
            );
          }
        }
      );
    } catch {
      // will poll single fix below
    }
  } else if (navigator.geolocation) {
    webWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        pushSample(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.altitude ?? 0,
          pos.coords.accuracy ?? 12,
          pos.timestamp
        );
      },
      () => {},
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  try {
    while (Date.now() - start < durationMs) {
      if (samples.length === 0) {
        try {
          const s = await captureSingleFix();
          pushSample(s.lat, s.lon, s.elevation, s.accuracy, s.timestamp);
        } catch {
          // wait for watch fix
        }
      }
      const elapsed = Date.now() - start;
      const rem = Math.max(0, Math.ceil((durationMs - elapsed) / 1000));
      const latestAcc = samples.length > 0 ? samples[samples.length - 1].accuracy : undefined;
      onTick?.(rem, samples.length, latestAcc);
      if (elapsed < durationMs) {
        await new Promise((r) => setTimeout(r, 450));
      }
    }
  } finally {
    if (nativeWatchId) Geolocation.clearWatch({ id: nativeWatchId }).catch(() => {});
    if (webWatchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(webWatchId);
  }

  if (samples.length === 0) {
    const fallback = await captureSingleFix();
    return { ...fallback, samples: 1, rejected: 0 };
  }

  // Step 1: Discard initial "cold" fix if we collected >= 3 fixes and first is noticeably noisier
  let working = [...samples];
  let rejected = 0;
  if (working.length >= 3) {
    const bestAcc = Math.min(...working.map((s) => s.accuracy));
    if (working[0].accuracy > bestAcc * 1.35) {
      working.shift();
      rejected++;
    }
  }

  // Step 2: Robust median + MAD outlier filter (prevents mid-range GPS jumps from distorting coordinates)
  if (working.length >= 4) {
    const medLat = median(working.map((s) => s.lat));
    const medLon = median(working.map((s) => s.lon));
    const cosLat = Math.cos((medLat * Math.PI) / 180);
    const dists = working.map((s) =>
      Math.hypot((s.lat - medLat) * 111132, (s.lon - medLon) * 111320 * cosLat)
    );
    const mad = Math.max(1.5, median(dists));
    const threshold = Math.max(4.5, mad * 2.4);
    const filtered = working.filter((_, i) => dists[i] <= threshold);
    if (filtered.length >= 2) {
      rejected += working.length - filtered.length;
      working = filtered;
    }
  }

  // Step 3: Inverse-variance weighted average (1 / accuracy^2)
  const ws = working.map((s) => 1 / Math.max(1, s.accuracy * s.accuracy));
  const sumW = ws.reduce((a, b) => a + b, 0);
  const lat = working.reduce((acc, s, i) => acc + s.lat * ws[i], 0) / sumW;
  const lon = working.reduce((acc, s, i) => acc + s.lon * ws[i], 0) / sumW;
  const elevation = median(working.map((s) => s.elevation));
  const bestAcc = Math.min(...working.map((s) => s.accuracy));
  const improvedAcc = Math.max(1.2, bestAcc / Math.sqrt(Math.min(working.length, 4)));

  return {
    lat,
    lon,
    elevation,
    accuracy: Math.round(improvedAcc * 10) / 10,
    timestamp: Date.now(),
    samples: working.length,
    rejected,
  };
}

/**
 * Reads phone compass azimuth (0–359° from Magnetic/True North) averaged over ~1.1 s.
 * Useful on mid-range phones so field azimuth isn't rotated by GPS scatter on short lines.
 */
export async function readCompassHeading(): Promise<number> {
  // iOS 13+ requires explicit permission gesture on DeviceOrientationEvent
  const DOE = window.DeviceOrientationEvent as unknown as {
    requestPermission?: () => Promise<'granted' | 'denied'>;
  };
  if (DOE && typeof DOE.requestPermission === 'function') {
    const res = await DOE.requestPermission();
    if (res !== 'granted') throw new Error('Permiso de brújula denegado en iOS.');
  }

  return new Promise<number>((resolve, reject) => {
    const headings: number[] = [];

    const onOrientation = (ev: DeviceOrientationEvent) => {
      const anyEv = ev as DeviceOrientationEvent & { webkitCompassHeading?: number };
      let deg: number | null = null;
      if (typeof anyEv.webkitCompassHeading === 'number' && Number.isFinite(anyEv.webkitCompassHeading)) {
        deg = anyEv.webkitCompassHeading;
      } else if (ev.alpha !== null && Number.isFinite(ev.alpha)) {
        deg = (360 - ev.alpha) % 360;
      }
      if (deg !== null) {
        headings.push(((deg % 360) + 360) % 360);
      }
    };

    window.addEventListener('deviceorientationabsolute', onOrientation as EventListener, true);
    window.addEventListener('deviceorientation', onOrientation, true);

    setTimeout(() => {
      window.removeEventListener('deviceorientationabsolute', onOrientation as EventListener, true);
      window.removeEventListener('deviceorientation', onOrientation, true);
      if (headings.length === 0) {
        reject(new Error('Este dispositivo no reportó señal de brújula. Ingresa el azimut manualmente.'));
        return;
      }
      // Circular mean of compass angles
      const sinSum = headings.reduce((s, d) => s + Math.sin((d * Math.PI) / 180), 0);
      const cosSum = headings.reduce((s, d) => s + Math.cos((d * Math.PI) / 180), 0);
      const meanDeg = ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
      resolve(Math.round(meanDeg * 10) / 10);
    }, 1100);
  });
}

// Optimize image copy for KMZ (~1280px JPEG) while original stays in full quality in device gallery
function compressImageDataUrl(dataUrl: string, maxDim = 1280, quality = 0.78): Promise<{ kmzDataUrl: string; bytes: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let w = img.width;
      let h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w > h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(img, 0, 0, w, h);
      const out = canvas.toDataURL('image/jpeg', quality);
      const bytes = Math.round((out.length * 3) / 4);
      resolve({ kmzDataUrl: out, bytes });
    };
    img.onerror = () => resolve({ kmzDataUrl: dataUrl, bytes: Math.round((dataUrl.length * 3) / 4) });
    img.src = dataUrl;
  });
}

export async function takeFieldPhoto(caption: string): Promise<PhotoRecord | null> {
  if (Capacitor.isNativePlatform()) {
    const photo = await Camera.getPhoto({
      quality: 92,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Prompt,
      saveToGallery: true, // Preserves full-resolution original in phone gallery!
      promptLabelHeader: 'Fotografía de Campo',
      promptLabelPhoto: 'Elegir de Galería',
      promptLabelPicture: 'Tomar Fotografía',
    });
    if (!photo.dataUrl) return null;
    const { kmzDataUrl, bytes } = await compressImageDataUrl(photo.dataUrl);
    return {
      id: `ph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      caption,
      timestamp: new Date().toLocaleTimeString('es-MX', { hour12: false }),
      kmzDataUrl,
      originalSavedToGallery: true,
      approxBytes: bytes,
    };
  }

  // Web/iOS file input fallback
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.capture = 'environment';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      const reader = new FileReader();
      reader.onloadend = async () => {
        const rawUrl = String(reader.result || '');
        const { kmzDataUrl, bytes } = await compressImageDataUrl(rawUrl);
        resolve({
          id: `ph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          caption,
          timestamp: new Date().toLocaleTimeString('es-MX', { hour12: false }),
          kmzDataUrl,
          originalSavedToGallery: true,
          approxBytes: bytes,
        });
      };
      reader.readAsDataURL(f);
    };
    input.click();
  });
}

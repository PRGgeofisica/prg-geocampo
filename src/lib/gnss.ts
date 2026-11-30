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

export async function captureAveragedFix(seconds: number, onTick?: (remaining: number, count: number) => void): Promise<PositionSample & { samples: number }> {
  const samples: PositionSample[] = [];
  const start = Date.now();
  const durationMs = Math.max(1, seconds) * 1000;

  while (Date.now() - start < durationMs) {
    try {
      const s = await captureSingleFix();
      samples.push(s);
    } catch {
      // ignore transient error
    }
    const elapsed = Date.now() - start;
    const rem = Math.max(0, Math.ceil((durationMs - elapsed) / 1000));
    onTick?.(rem, samples.length);
    if (elapsed < durationMs) {
      await new Promise((r) => setTimeout(r, 900));
    }
  }

  if (samples.length === 0) {
    const fallback = await captureSingleFix();
    return { ...fallback, samples: 1 };
  }

  // Inverse-variance weighted average of all samples
  const ws = samples.map((s) => 1 / Math.max(1, s.accuracy * s.accuracy));
  const sumW = ws.reduce((a, b) => a + b, 0);
  const lat = samples.reduce((acc, s, i) => acc + s.lat * ws[i], 0) / sumW;
  const lon = samples.reduce((acc, s, i) => acc + s.lon * ws[i], 0) / sumW;
  const elevation = samples.reduce((acc, s, i) => acc + s.elevation * ws[i], 0) / sumW;
  const bestAcc = Math.min(...samples.map((s) => s.accuracy));
  const improvedAcc = Math.max(1.2, bestAcc / Math.sqrt(Math.min(samples.length, 4)));

  return {
    lat,
    lon,
    elevation,
    accuracy: Math.round(improvedAcc * 10) / 10,
    timestamp: Date.now(),
    samples: samples.length,
  };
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

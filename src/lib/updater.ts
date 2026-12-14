import { APP_VERSION_CODE } from '../types';

export interface RemoteVersionInfo {
  version: string;
  versionCode: number;
  apkUrl: string;
  webUrl: string;
  notes?: string;
}

const REMOTE_VERSION_URL = 'https://prggeofisica.github.io/prg-geocampo/version.json';

/**
 * Checks for a newer release when internet is available.
 * Fails silently offline so field operation is never interrupted.
 */
export async function checkForAppUpdate(): Promise<RemoteVersionInfo | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${REMOTE_VERSION_URL}?t=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as RemoteVersionInfo;
    if (data && typeof data.versionCode === 'number' && data.versionCode > APP_VERSION_CODE) {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

export function isIosSafariNotInstalled(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;
  return isIos && !isStandalone;
}

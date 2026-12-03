import { openDB, IDBPDatabase } from 'idb';
import JSZip from 'jszip';
import { GeoProject, RawPoint, SurveyLine } from '../types';
import { recomputeLineCorrection } from './geometry';

const DB_NAME = 'prg_geocampo_db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('projects')) {
          db.createObjectStore('projects', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('tiles')) {
          db.createObjectStore('tiles'); // key: "provider/z/x/y" -> Blob
        }
      },
    });
  }
  return dbPromise;
}

export async function listProjects(): Promise<GeoProject[]> {
  const db = await getDb();
  const all = (await db.getAll('projects')) as GeoProject[];
  return all.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export async function getProject(id: string): Promise<GeoProject | undefined> {
  const db = await getDb();
  return db.get('projects', id);
}

export async function saveProject(project: GeoProject): Promise<void> {
  const db = await getDb();
  const updated: GeoProject = { ...project, updatedAt: new Date().toISOString() };
  await db.put('projects', updated);
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('projects', id);
}

// Offline map tiles cache
export async function saveTileBlob(key: string, blob: Blob): Promise<void> {
  const db = await getDb();
  await db.put('tiles', blob, key);
}

export async function getTileBlob(key: string): Promise<Blob | undefined> {
  const db = await getDb();
  return db.get('tiles', key);
}

export async function countCachedTiles(): Promise<number> {
  const db = await getDb();
  return db.count('tiles');
}

// Export project package (.prgproj — ZIP standard similar to QGIS .qgz)
export async function exportProjectPackage(
  project: GeoProject,
  includePhotos: boolean,
  bluetoothZip = false
): Promise<{ blob: Blob; filename: string }> {
  const zip = new JSZip();
  const cleanProject: GeoProject = includePhotos
    ? project
    : {
        ...project,
        lines: project.lines.map((l) => ({ ...l, photos: [] })),
        sevs: project.sevs.map((s) => ({ ...s, photos: [] })),
        observations: project.observations.map((o) => ({ ...o, photos: [] })),
      };

  zip.file('proyecto.json', JSON.stringify(cleanProject, null, 2));
  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        format: 'prgproj',
        version: '1.2',
        projectKey: project.projectKey,
        exportedAt: new Date().toISOString(),
        includePhotos,
      },
      null,
      2
    )
  );
  const rawBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const blob = new Blob([rawBlob], { type: 'application/zip' });
  const ext = bluetoothZip ? '.prgproj.zip' : '.prgproj';
  const suffix = includePhotos ? `_PROYECTO_COMPLETO${ext}` : `_SESION_LIGERA${ext}`;
  return { blob, filename: `${project.projectKey}${suffix}` };
}

export async function importProjectPackage(file: File): Promise<GeoProject> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.json')) {
    const txt = await file.text();
    return JSON.parse(txt) as GeoProject;
  }
  const zip = await JSZip.loadAsync(file);
  const projEntry = zip.file('proyecto.json');
  if (!projEntry) throw new Error('Archivo .prgproj inválido (falta proyecto.json)');
  const txt = await projEntry.async('text');
  return JSON.parse(txt) as GeoProject;
}

// Merge two sessions (e.g. Phone A ran out of battery at E-6 and Phone B continued E-7..E-16)
export function mergeProjects(base: GeoProject, incoming: GeoProject): { merged: GeoProject; summary: string } {
  const linesMap = new Map<string, SurveyLine>();
  base.lines.forEach((l) => linesMap.set(l.name.trim().toLowerCase(), { ...l, rawPoints: [...l.rawPoints], photos: [...l.photos] }));

  let addedLines = 0;
  let mergedPoints = 0;
  let skippedDupes = 0;

  for (const incLine of incoming.lines) {
    const key = incLine.name.trim().toLowerCase();
    const existing = linesMap.get(key);
    if (!existing) {
      linesMap.set(key, recomputeLineCorrection(incLine));
      addedLines++;
    } else {
      const existingIndices = new Set(existing.rawPoints.map((p) => p.index));
      const newPts: RawPoint[] = [];
      for (const pt of incLine.rawPoints) {
        if (!existingIndices.has(pt.index)) {
          newPts.push(pt);
          mergedPoints++;
        } else {
          skippedDupes++;
        }
      }
      const combinedPhotos = [...existing.photos];
      const photoIds = new Set(existing.photos.map((ph) => ph.id));
      for (const ph of incLine.photos) {
        if (!photoIds.has(ph.id)) combinedPhotos.push(ph);
      }
      const updatedLine = recomputeLineCorrection({
        ...existing,
        rawPoints: [...existing.rawPoints, ...newPts].sort((a, b) => a.index - b.index),
        photos: combinedPhotos,
        generalNotes: [existing.generalNotes, incLine.generalNotes].filter(Boolean).join(' | '),
      });
      linesMap.set(key, updatedLine);
    }
  }

  // Merge SEVs by name
  const sevNames = new Set(base.sevs.map((s) => s.name.trim().toLowerCase()));
  const mergedSevs = [...base.sevs];
  let addedSevs = 0;
  for (const s of incoming.sevs) {
    if (!sevNames.has(s.name.trim().toLowerCase())) {
      mergedSevs.push(s);
      addedSevs++;
    }
  }

  // Merge observations by id
  const obsIds = new Set(base.observations.map((o) => o.id));
  const mergedObs = [...base.observations];
  let addedObs = 0;
  for (const o of incoming.observations) {
    if (!obsIds.has(o.id)) {
      mergedObs.push(o);
      addedObs++;
    }
  }

  const merged: GeoProject = {
    ...base,
    updatedAt: new Date().toISOString(),
    lines: Array.from(linesMap.values()),
    sevs: mergedSevs,
    observations: mergedObs,
  };

  const summary = `Fusión completada: +${addedLines} tendido(s), +${mergedPoints} punto(s) integrados, +${addedSevs} SEV(s), +${addedObs} obs. (${skippedDupes} duplicados omitidos sin sobrescribir).`;
  return { merged, summary };
}

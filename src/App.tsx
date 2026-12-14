import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { FolderKanban, Crosshair, Map as MapIcon, Share2, Satellite, BookOpen, Download, X, Share } from 'lucide-react';
import { APP_VERSION, GeoProject, GnssSnapshot } from './types';
import { buildProjectKey } from './lib/geodesy';
import { deleteProject, listProjects, normalizeProject, reconcileProjectLists, saveProject } from './lib/storage';
import { getGnssSnapshot, startNativeGnss } from './lib/gnss';
import { checkForAppUpdate, isIosSafariNotInstalled, RemoteVersionInfo } from './lib/updater';
import { NewProjectDraft, ProjectSetup } from './components/ProjectSetup';
import { FieldCapture } from './components/FieldCapture';
import { MapAndGeometry } from './components/MapAndGeometry';
import { ExportPanel } from './components/ExportPanel';
import { SatelliteModal } from './components/SatelliteModal';
import { HelpManualModal } from './components/HelpManualModal';

type TabId = 'project' | 'capture' | 'map_adjust' | 'export';

function loadFallbackProjects(): GeoProject[] {
  try {
    const cached = localStorage.getItem('prg_geocampo_projects_fallback');
    if (cached) {
      const parsed = JSON.parse(cached) as GeoProject[];
      if (Array.isArray(parsed)) {
        return parsed.filter((p) => Boolean(p && p.id)).map((p) => normalizeProject(p));
      }
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export default function App() {
  const [projects, setProjects] = useState<GeoProject[]>(() => loadFallbackProjects());
  const [activeId, setActiveId] = useState<string | null>(() => projects[0]?.id || null);
  const [activeLineId, setActiveLineId] = useState<string | null>(null);
  // Always open on Step 1 (Proyecto) so the user explicitly confirms which project is active
  const [tab, setTab] = useState<TabId>('project');
  const [tabNotice, setTabNotice] = useState<string>('');
  const [satModalOpen, setSatModalOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<RemoteVersionInfo | null>(null);
  const [showIosInstallHint, setShowIosInstallHint] = useState<boolean>(() => {
    try {
      return isIosSafariNotInstalled() && !sessionStorage.getItem('prg_ios_hint_dismissed');
    } catch {
      return false;
    }
  });

  const [livePos, setLivePos] = useState<{ lat: number; lon: number; accuracy: number } | null>(null);
  const [gnss, setGnss] = useState<GnssSnapshot>({
    usedCount: 0,
    visibleCount: 0,
    hdop: null,
    constellationSummary: 'Iniciando GNSS...',
    satellites: [],
    source: Capacitor.isNativePlatform() ? 'android-native' : 'web-fallback',
  });

  // Hydrate and safely reconcile IndexedDB + localStorage fallback so zero projects are ever lost across updates
  useEffect(() => {
    listProjects()
      .then((idbList) => {
        const fbList = loadFallbackProjects();
        const unified = reconcileProjectLists(idbList, fbList);
        if (unified.length > 0) {
          setProjects(unified);
          setActiveId((prev) => (prev && unified.some((p) => p.id === prev) ? prev : unified[0].id));
          // Ensure any project that only existed in fallback is backed up into IndexedDB too
          const idbIds = new Set(idbList.map((p) => p.id));
          unified.forEach((p) => {
            if (!idbIds.has(p.id)) saveProject(p).catch(() => {});
          });
        }
      })
      .catch(() => {});
  }, []);

  // Automatic silent update check (when internet is available)
  useEffect(() => {
    const runCheck = () => {
      checkForAppUpdate().then((info) => {
        if (info) setAvailableUpdate(info);
      });
    };
    runCheck();
    const onVisible = () => {
      if (document.visibilityState === 'visible') runCheck();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // Start GNSS telemetry and live GPS watch
  useEffect(() => {
    startNativeGnss();

    const satTimer = setInterval(() => {
      getGnssSnapshot().then(setGnss).catch(() => {});
    }, 2500);
    getGnssSnapshot().then(setGnss).catch(() => {});

    let nativeWatchId: string | null = null;
    let webWatchId: number | null = null;

    if (Capacitor.isNativePlatform()) {
      Geolocation.watchPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 1000 }, (pos) => {
        if (pos) {
          setLivePos({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? 10,
          });
        }
      })
        .then((id) => {
          nativeWatchId = id;
        })
        .catch(() => {});
    } else if (navigator.geolocation) {
      webWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          setLivePos({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? 10,
          });
        },
        () => {},
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 2000 }
      );
    }

    return () => {
      clearInterval(satTimer);
      if (nativeWatchId) Geolocation.clearWatch({ id: nativeWatchId }).catch(() => {});
      if (webWatchId !== null) navigator.geolocation.clearWatch(webWatchId);
    };
  }, []);

  const activeProject = projects.find((p) => p.id === activeId) || projects[0] || null;

  const persistFallback = (list: GeoProject[]) => {
    try {
      const lite = list.map((p) => ({
        ...p,
        lines: p.lines.map((l) => ({ ...l, photos: [] })),
        sevs: p.sevs.map((s) => ({ ...s, photos: [] })),
        observations: p.observations.map((o) => ({ ...o, photos: [] })),
      }));
      localStorage.setItem('prg_geocampo_projects_fallback', JSON.stringify(lite));
    } catch {
      // ignore quota errors; IndexedDB holds full data + photos
    }
  };

  const handleUpdateProject = (updated: GeoProject) => {
    setProjects((prev) => {
      const next = prev.map((p) => (p.id === updated.id ? updated : p));
      persistFallback(next);
      return next;
    });
    saveProject(updated).catch(() => {});
  };

  const handleCreateConfirmedProject = (draft: NewProjectDraft) => {
    const now = new Date().toISOString();
    const fresh: GeoProject = {
      id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      appVersion: APP_VERSION,
      date: draft.date,
      areaCode: draft.areaCode,
      shortName: draft.shortName,
      projectKey: buildProjectKey(draft.date, draft.areaCode, draft.shortName),
      gpsResponsible: draft.gpsResponsible,
      equipmentOperator: draft.equipmentOperator,
      equipmentType: draft.equipmentType,
      deviceLabel: draft.deviceLabel || (Capacitor.isNativePlatform() ? 'Android Campo' : 'Móvil / Web'),
      createdAt: now,
      updatedAt: now,
      lines: [],
      sevs: [],
      observations: [],
      referenceLayers: [],
    };
    setProjects((prev) => {
      const next = [fresh, ...prev];
      persistFallback(next);
      return next;
    });
    setActiveId(fresh.id);
    setActiveLineId(null);
    setTabNotice('');
    saveProject(fresh).catch(() => {});
  };

  const handleDeleteProject = (id: string) => {
    const remaining = projects.filter((p) => p.id !== id);
    setProjects(remaining);
    persistFallback(remaining);
    deleteProject(id).catch(() => {});
    if (activeId === id) {
      setActiveId(remaining[0]?.id || null);
      setActiveLineId(null);
      if (remaining.length === 0) setTab('project');
    }
  };

  const handleImportProject = (imported: GeoProject) => {
    const exists = projects.some((p) => p.id === imported.id);
    const next = exists
      ? projects.map((p) => (p.id === imported.id ? imported : p))
      : [imported, ...projects];
    setProjects(next);
    persistFallback(next);
    setActiveId(imported.id);
    setActiveLineId(null);
    setTabNotice('');
    saveProject(imported).catch(() => {});
  };

  const navigateTab = (target: TabId) => {
    if (target !== 'project' && !activeProject) {
      setTabNotice('Primero crea y guarda un proyecto (o abre un archivo .prgproj) para iniciar la captura.');
      setTab('project');
      return;
    }
    setTabNotice('');
    setTab(target);
  };

  const navItems: { id: TabId; step: string; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'project', step: '1', label: 'Proyecto', icon: FolderKanban },
    { id: 'capture', step: '2', label: 'Captura', icon: Crosshair },
    { id: 'map_adjust', step: '3', label: 'Mapa/Ajuste', icon: MapIcon },
    { id: 'export', step: '4', label: 'Exportar', icon: Share2 },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F4EF]">
      {/* Official P&RG Top Header */}
      <header className="sticky top-0 z-[600] bg-white border-b border-[#C7A07C]/50 shadow-xs safe-top">
        <div className="max-w-3xl mx-auto px-3 pt-2 pb-1.5 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src="./logo-prg.png"
                alt="P&RG Peligros y Riesgos Geológicos"
                className="h-7 w-auto object-contain shrink-0"
              />
              <div className="flex flex-col items-start border-l border-stone-200 pl-2 leading-none gap-0.5">
                <span className="text-xs font-extrabold text-[#2B2D2A] tracking-tight">GeoCampo</span>
                <span className="text-[10px] font-mono font-extrabold px-1.5 py-0.5 rounded bg-[#4D7F34] text-white">
                  {APP_VERSION}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setManualOpen(true)}
                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#f7f1ea] border border-[#C7A07C]/60 text-[#914824] text-[11px] font-bold active:scale-95"
                title="Manual de Uso en Campo"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>Manual</span>
              </button>
              <button
                type="button"
                onClick={() => setSatModalOpen(true)}
                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#f7f1ea] border border-[#C7A07C]/60 text-[#4D7F34] text-[11px] font-bold active:scale-95"
                title="Monitor Satelital GNSS"
              >
                <Satellite className="w-3.5 h-3.5 shrink-0" />
                <span className="font-mono">
                  {livePos ? `±${livePos.accuracy.toFixed(0)}m` : 'GPS'}
                </span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-[10px] font-mono text-[#575756] bg-[#F6F4EF] rounded-md px-2 py-0.5">
            <span className="truncate font-semibold text-[#2B2D2A]">
              {activeProject ? activeProject.projectKey : 'Sin proyecto activo — crea o abre uno'}
            </span>
            {activeProject && (
              <span className="shrink-0 ml-2 text-[#4D7F34] font-bold">
                {activeProject.lines.length}T · {activeProject.sevs.length}S · {activeProject.observations.length}O
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Automatic Update Available Banner (never deletes saved projects) */}
      {availableUpdate && (
        <div className="bg-[#3b6327] text-white px-3 py-2 text-xs shadow-sm">
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Download className="w-4 h-4 shrink-0" />
              <span className="font-semibold truncate">
                Nueva versión {availableUpdate.version} disponible (tus proyectos se conservan)
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {Capacitor.isNativePlatform() ? (
                <a
                  href={availableUpdate.apkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 rounded-lg bg-white text-[#3b6327] font-extrabold text-[11px]"
                >
                  Actualizar
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="px-2.5 py-1 rounded-lg bg-white text-[#3b6327] font-extrabold text-[11px]"
                >
                  Actualizar
                </button>
              )}
              <button
                type="button"
                onClick={() => setAvailableUpdate(null)}
                className="p-1 rounded hover:bg-white/15"
                title="Cerrar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle iPhone Safari Install Hint (hidden once added to home screen) */}
      {showIosInstallHint && !Capacitor.isNativePlatform() && (
        <div className="bg-[#f7f1ea] border-b border-[#C7A07C]/60 px-3 py-1.5 text-[11px] text-[#2B2D2A]">
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Share className="w-3.5 h-3.5 text-[#914824] shrink-0" />
              <span>
                Para instalar en iPhone: toca <b>Compartir</b> y elige <b>«Agregar a pantalla de inicio»</b>.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowIosInstallHint(false);
                try {
                  sessionStorage.setItem('prg_ios_hint_dismissed', '1');
                } catch {}
              }}
              className="p-1 text-[#575756]"
              title="Ocultar"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Active Screen */}
      <main className="flex-1 overflow-y-auto">
        {tab === 'project' && (
          <ProjectSetup
            projects={projects}
            activeProject={activeProject}
            onSelectProject={(p) => {
              setActiveId(p.id);
              setActiveLineId(null);
              setTabNotice('');
            }}
            onUpdateProject={handleUpdateProject}
            onCreateConfirmedProject={handleCreateConfirmedProject}
            onDeleteProject={handleDeleteProject}
            onImportProject={handleImportProject}
            onContinueToCapture={() => navigateTab('capture')}
            notice={tabNotice}
          />
        )}

        {tab === 'capture' && activeProject && (
          <FieldCapture
            project={activeProject}
            activeLineId={activeLineId}
            onSelectLine={setActiveLineId}
            onUpdateProject={handleUpdateProject}
            gnss={gnss}
            liveAccuracy={livePos?.accuracy ?? null}
            onOpenSatModal={() => setSatModalOpen(true)}
            onGoToMapAdjust={() => navigateTab('map_adjust')}
          />
        )}

        {tab === 'map_adjust' && activeProject && (
          <MapAndGeometry
            project={activeProject}
            activeLineId={activeLineId}
            onSelectLine={setActiveLineId}
            onUpdateProject={handleUpdateProject}
            livePos={livePos}
            onGoToExport={() => navigateTab('export')}
            onGoToCapture={() => navigateTab('capture')}
          />
        )}

        {tab === 'export' && activeProject && (
          <ExportPanel
            project={activeProject}
            onJumpToProject={() => navigateTab('project')}
            onJumpToCapture={() => navigateTab('capture')}
          />
        )}
      </main>

      {/* 4-Step Bottom Navigation Bar */}
      <nav className="fixed bottom-0 inset-x-0 z-[600] bg-white border-t border-[#C7A07C]/50 shadow-lg safe-bottom">
        <div className="max-w-3xl mx-auto grid grid-cols-4">
          {navItems.map((it) => {
            const Icon = it.icon;
            const active = tab === it.id;
            const locked = it.id !== 'project' && !activeProject;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => navigateTab(it.id)}
                className={`py-2 flex flex-col items-center justify-center gap-0.5 transition ${
                  active
                    ? 'text-[#4D7F34] font-extrabold'
                    : locked
                      ? 'text-stone-300 font-medium'
                      : 'text-[#575756] font-medium'
                }`}
              >
                <div className={`px-3 py-1 rounded-full flex items-center gap-1 ${active ? 'bg-[#4D7F34]/15' : ''}`}>
                  <span
                    className={`w-4 h-4 rounded-full text-[9px] font-extrabold flex items-center justify-center ${
                      active ? 'bg-[#4D7F34] text-white' : 'bg-stone-200 text-[#575756]'
                    }`}
                  >
                    {it.step}
                  </span>
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-[10px] leading-none">{it.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Satellite Monitor & Guide Modal */}
      <SatelliteModal
        open={satModalOpen}
        onClose={() => setSatModalOpen(false)}
        gnss={gnss}
        liveAccuracy={livePos?.accuracy ?? null}
      />

      {/* Lightweight Integrated Field User Manual */}
      <HelpManualModal open={manualOpen} onClose={() => setManualOpen(false)} />
    </div>
  );
}
